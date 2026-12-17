import * as THREE from 'three';
import { latLonToVec, vecToLatLon, type Vec3 } from './terminator';
import type { LonLat } from '../ephemeris';
import { NIGHT_FILL_FAR, NIGHT_FILL_NEAR, nightZoom } from './night';
import { POLE_FADE_HI, POLE_FADE_LO, polarTileUrl, polarTilesForView, pixelToLatLon, type Pole } from './polar';
import { datelineBlend, datelineFade, DATELINE_FADE_PX, trekTileUrl, trekTilesForView } from './trek';
import { boostedAltitudeRatio, freshZoomStreak, nextZoomStreak, zoomBoost, type ZoomStreak } from './zoom';

const DEG = Math.PI / 180;
const RADIUS_KM = 1737.4;
const MAX_Z = 3;
const MIN_ALT_KM = 35;
const MAX_ALT_KM = 14000;
/** Keeps a defined east vector at the pole without stopping short of Shackleton. */
const LAT_LIMIT = 89.95;
const VERT = `
varying vec2 vUv;
varying vec3 vPos;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPos = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FRAG = `
uniform sampler2D uMap;
uniform sampler2D uOverlay;
uniform sampler2D uHeight;
uniform float uMix;
uniform float uBump;
uniform float uZoom;
uniform vec2 uTexel;
uniform vec3 uSun;
uniform float uPoleFade;
varying vec2 vUv;
varying vec3 vPos;
void main() {
  vec3 p = normalize(vPos);
  vec3 east = vec3(-p.y, p.x, 0.0);
  float el = length(east);
  east = el < 1e-4 ? vec3(1.0, 0.0, 0.0) : east / el;
  vec3 north = normalize(cross(p, east));
  float lat = asin(clamp(p.z, -1.0, 1.0));
  float lon = atan(p.y, p.x);
  vec2 geo = vec2(lon / 6.28318530718 + 0.5, lat / 3.14159265359 + 0.5);
  float hE = texture2D(uHeight, geo + vec2(uTexel.x, 0.0)).r;
  float hW = texture2D(uHeight, geo - vec2(uTexel.x, 0.0)).r;
  float hN = texture2D(uHeight, geo + vec2(0.0, uTexel.y)).r;
  float hS = texture2D(uHeight, geo - vec2(0.0, uTexel.y)).r;
  vec3 N = normalize(p - east * (hE - hW) * uBump - north * (hN - hS) * uBump);
  vec3 sun = normalize(uSun);
  float mu = dot(N, sun);
  vec3 raw = texture2D(uMap, vUv).rgb;
  float gray = dot(raw, vec3(0.299, 0.587, 0.114));
  vec3 albedo = vec3(gray);
  float zoom = clamp(uZoom, 0.0, 1.0);
  /* Night is the photo times a fill, so craters stay in the picture.
     One shader covers the 8k mosaic and the streamed tiles. */
  float fill = mix(${NIGHT_FILL_FAR.toFixed(3)}, ${NIGHT_FILL_NEAR.toFixed(2)}, zoom);
  float relief = mix(1.0, clamp(1.0 + mu * 0.35, 0.72, 1.22), zoom);
  float nightRaw = gray * fill * relief;
  /* Dark mare stays linear. Only the bright tail is compressed, so it cannot hit white. */
  float extra = max(nightRaw - 0.72, 0.0);
  float nightLum = min(nightRaw, 0.72) + 0.2 * (1.0 - exp(-extra / 0.35));
  /* Noon stays brighter than this night fill, including at close zoom. */
  float sunMul = mix(1.35, ${NIGHT_FILL_NEAR.toFixed(2)} * 1.55, zoom);
  vec3 lit = albedo * pow(max(mu, 0.0), 0.72) * sunMul * vec3(1.08, 1.02, 0.94);
  float sunLum = dot(lit, vec3(0.299, 0.587, 0.114));
  /* Smooth maximum. Sunlight replaces the fill only once it is brighter. */
  float w = smoothstep(nightLum - 0.04, nightLum + 0.05, sunLum);
  vec3 photo = mix(vec3(nightLum), lit, w);
  vec3 excess = max(photo - vec3(0.9), 0.0);
  photo = min(photo, vec3(0.9)) + vec3(0.09) * (vec3(1.0) - exp(-excess / 0.09));
  float day = w;
  vec3 over = texture2D(uOverlay, geo).rgb;
  /* Overlays keep their color on the night side, with the photo's brightness so craters still show. */
  float lift = mix(0.8, 1.0, day);
  vec3 tinted = over * (0.48 + gray * 1.15) * lift;
  vec4 texel = texture2D(uMap, vUv);
  /* Polar stereographic tiles fade in over the equirectangular ones. */
  float cap = smoothstep(${POLE_FADE_LO.toFixed(1)}, ${POLE_FADE_HI.toFixed(1)}, abs(lat) * 57.2957795);
  float fade = uPoleFade > 0.5 ? cap : 1.0;
  gl_FragColor = vec4(mix(photo, tinted, uMix), fade * texel.a);
}
`;

interface TileRec {
  key: string;
  z: number;
  x: number;
  y: number;
  kind: 'local' | 'eq' | 'pole';
  mesh: THREE.Mesh | null;
  ready: boolean;
  failed: boolean;
  lastUsed: number;
  abort?: () => void;
}

export interface Projected {
  x: number;
  y: number;
  visible: boolean;
}

export interface MoonGlobe {
  setOverlay(url: string | null): void;
  setSun(subsolar: LonLat): void;
  setRelief(elev: Int16Array, width: number, height: number, scale: number): void;
  project(lat: number, lon: number): Projected;
  resize(): void;
  render(): void;
  mode(): 'Globe' | 'Map';
  altitudeKm(): number;
  flyTo(nextLat: number, nextLon: number, nextAltKm: number): void;
  dispose(): void;
}

function toThree(v: Vec3): THREE.Vector3 {
  return new THREE.Vector3(v.x, v.y, v.z);
}

function bounds(z: number, x: number, y: number): { west: number; east: number; north: number; south: number } {
  const nx = 2 << z;
  const ny = 1 << z;
  // A fraction of a texel past each edge so neighboring tiles overlap instead of cracking.
  const bleed = 0.85 / 256;
  const lonBleed = (360 / nx) * bleed;
  const latBleed = (180 / ny) * bleed;
  return {
    west: -180 + (x / nx) * 360 - lonBleed,
    east: -180 + ((x + 1) / nx) * 360 + lonBleed,
    north: Math.min(90, 90 - (y / ny) * 180 + latBleed),
    south: Math.max(-90, 90 - ((y + 1) / ny) * 180 - latBleed),
  };
}

function patchGeometry(west: number, east: number, south: number, north: number, segX: number, segY: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let y = 0; y <= segY; y++) {
    const lat = north + ((south - north) * y) / segY;
    const latR = lat * DEG;
    const cos = Math.cos(latR);
    const sin = Math.sin(latR);
    for (let x = 0; x <= segX; x++) {
      const lon = west + ((east - west) * x) / segX;
      const lonR = lon * DEG;
      positions.push(cos * Math.cos(lonR), cos * Math.sin(lonR), sin);
      uvs.push(x / segX, 1 - y / segY);
    }
  }
  const stride = segX + 1;
  for (let y = 0; y < segY; y++) {
    for (let x = 0; x < segX; x++) {
      const a = y * stride + x;
      const b = a + stride;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function prepTexture(tex: THREE.Texture): THREE.Texture {
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function createGlobe(
  canvas: HTMLCanvasElement,
  opts: {
    root: string;
    onPick: (lat: number, lon: number, x: number, y: number) => void;
    onMiss: () => void;
    onMode: (mode: 'Globe' | 'Map') => void;
  },
): MoonGlobe {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.001, 20);
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const loader = new THREE.TextureLoader();
  const ground = new THREE.Sphere(new THREE.Vector3(), 1);

  const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  blank.colorSpace = THREE.NoColorSpace;
  blank.needsUpdate = true;
  const flatHeight = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  flatHeight.colorSpace = THREE.NoColorSpace;
  flatHeight.needsUpdate = true;
  const shared = {
    uOverlay: { value: blank as THREE.Texture },
    uHeight: { value: flatHeight as THREE.Texture },
    uMix: { value: 0 },
    uBump: { value: 0 },
    uZoom: { value: 0 },
    uTexel: { value: new THREE.Vector2(1, 1) },
    uSun: { value: new THREE.Vector3(1, 0, 0) },
  };

  function material(map: THREE.Texture, pole = false): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: map },
        uOverlay: { value: shared.uOverlay.value },
        uHeight: { value: shared.uHeight.value },
        uMix: { value: shared.uMix.value },
        uBump: { value: shared.uBump.value },
        uZoom: { value: shared.uZoom.value },
        uTexel: { value: shared.uTexel.value },
        uSun: { value: shared.uSun.value },
        uPoleFade: { value: pole ? 1 : 0 },
      },
      transparent: pole,
      depthWrite: !pole,
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    mat.uniforms.uOverlay = shared.uOverlay;
    mat.uniforms.uHeight = shared.uHeight;
    mat.uniforms.uMix = shared.uMix;
    mat.uniforms.uBump = shared.uBump;
    mat.uniforms.uZoom = shared.uZoom;
    mat.uniforms.uTexel = shared.uTexel;
    mat.uniforms.uSun = shared.uSun;
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = pole ? -4 : -1;
    mat.polygonOffsetUnits = pole ? -4 : -1;
    return mat;
  }

  const tiles = new Map<string, TileRec>();
  let frame = 0;
  let lat = 12;
  let lon = 18;
  let altKm = 7800;
  let tilt = 8;
  let dirty = true;
  let fly: {
    fromLat: number;
    fromLon: number;
    dLon: number;
    fromAlt: number;
    toLat: number;
    toAlt: number;
    start: number;
    ms: number;
  } | null = null;

  function wrap180(value: number): number {
    return ((value + 180) % 360 + 360) % 360 - 180;
  }

  function cancelFly(): void {
    fly = null;
  }

  function stepFly(): void {
    if (!fly) return;
    const t = Math.min(1, (performance.now() - fly.start) / fly.ms);
    const eased = t * t * (3 - 2 * t);
    lat = Math.max(-LAT_LIMIT, Math.min(LAT_LIMIT, fly.fromLat + (fly.toLat - fly.fromLat) * eased));
    lon = wrap180(fly.fromLon + fly.dLon * eased);
    altKm = fly.fromAlt + (fly.toAlt - fly.fromAlt) * eased;
    dirty = true;
    if (t >= 1) fly = null;
  }

  const url = (path: string) => new URL(path, opts.root).href;

  loader.load(url('tiles/preview.jpg'), (tex) => {
    prepTexture(tex);
    const mesh = new THREE.Mesh(patchGeometry(-180, 180, -90, 90, 64, 32), material(tex));
    scene.add(mesh);
    dirty = true;
  });

  function loadImage(href: string, signal: AbortSignal): Promise<HTMLImageElement> {
    return fetch(href, { signal, mode: 'cors' }).then((res) => {
      if (!res.ok) throw new Error('tile');
      return res.blob();
    }).then(
      (blob) =>
        new Promise((resolve, reject) => {
          const objectUrl = URL.createObjectURL(blob);
          const img = new Image();
          img.onload = () => {
            URL.revokeObjectURL(objectUrl);
            resolve(img);
          };
          img.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error('img'));
          };
          img.src = objectUrl;
        }),
    );
  }

  function crossfadeEdge(img: CanvasImageSource & { width: number; height: number }, neighbor: CanvasImageSource & { width: number; height: number }, edge: 'left' | 'right'): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const neighborCanvas = document.createElement('canvas');
    neighborCanvas.width = neighbor.width;
    neighborCanvas.height = neighbor.height;
    const nctx = neighborCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || !nctx) return canvas;
    ctx.drawImage(img, 0, 0);
    nctx.drawImage(neighbor, 0, 0);
    const own = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const other = nctx.getImageData(0, 0, neighborCanvas.width, neighborCanvas.height);
    const width = canvas.width;
    const height = Math.min(canvas.height, neighborCanvas.height);
    const fadePx = Math.min(DATELINE_FADE_PX, width);
    for (let y = 0; y < height; y += 1) {
      for (let i = 0; i < fadePx; i += 1) {
        const x = edge === 'left' ? i : width - 1 - i;
        const nx = edge === 'left' ? neighborCanvas.width - 1 - i : i;
        const fade = datelineFade(i, fadePx);
        const ia = (y * width + x) * 4;
        const ib = (y * neighborCanvas.width + nx) * 4;
        own.data[ia] = datelineBlend(own.data[ia], other.data[ib], fade);
        own.data[ia + 1] = datelineBlend(own.data[ia + 1], other.data[ib + 1], fade);
        own.data[ia + 2] = datelineBlend(own.data[ia + 2], other.data[ib + 2], fade);
      }
    }
    ctx.putImageData(own, 0, 0);
    return canvas;
  }

  function ensure(z: number, x: number, y: number, remote = false): TileRec {
    const nx = 2 << z;
    const xx = ((x % nx) + nx) % nx;
    const key = `${remote ? 'E' : 'L'}/${z}/${xx}/${y}`;
    const existing = tiles.get(key);
    if (existing) return existing;
    const rec: TileRec = {
      key,
      z,
      x: xx,
      y,
      kind: remote ? 'eq' : 'local',
      mesh: null,
      ready: false,
      failed: false,
      lastUsed: frame,
    };
    tiles.set(key, rec);
    const href = remote ? trekTileUrl(z, xx, y) : url(`tiles/wac/${z}/${xx}/${y}.jpg`);
    const adopt = (tex: THREE.Texture) => {
      if (tiles.get(key) !== rec) {
        tex.dispose();
        return;
      }
      prepTexture(tex);
      const b = bounds(z, xx, y);
      const nearPole = b.north > 80 || b.south < -80;
      const seg = nearPole ? 10 : remote ? (z >= 7 ? 2 : 4) : z >= 2 ? 6 : 12;
      const mesh = new THREE.Mesh(patchGeometry(b.west, b.east, b.south, b.north, seg, seg), material(tex));
      mesh.scale.setScalar(remote ? 1.004 : 1.0015);
      mesh.renderOrder = remote ? 1 : 0;
      mesh.visible = false;
      scene.add(mesh);
      rec.mesh = mesh;
      rec.ready = true;
      rec.abort = undefined;
      dirty = true;
    };
    if (!remote) {
      loader.load(href, adopt, undefined, () => {
        rec.failed = true;
      });
      return rec;
    }
    const ctrl = new AbortController();
    rec.abort = () => ctrl.abort();
    const edge = xx === 0 ? 'left' : xx === nx - 1 ? 'right' : null;
    const neighborHref = edge ? trekTileUrl(z, edge === 'left' ? nx - 1 : 0, y) : null;
    Promise.all([
      loadImage(href, ctrl.signal),
      neighborHref ? loadImage(neighborHref, ctrl.signal).catch(() => null) : Promise.resolve(null),
    ])
      .then(([img, neighbor]) => {
        const source = neighbor && edge ? crossfadeEdge(img, neighbor, edge) : img;
        adopt(new THREE.Texture(source));
      })
      .catch(() => {
        rec.failed = true;
      });
    return rec;
  }

  function polarGeometry(pole: Pole, z: number, x: number, y: number): THREE.BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const seg = 8;
    type Corner = { lat: number; lon: number; u: number; v: number; col: number; row: number };
    const at = (col: number, row: number): Corner => {
      const ll = pixelToLatLon(col, row, pole, z);
      return {
        lat: ll.lat,
        lon: ll.lon,
        u: (col - x * 256) / 256,
        v: 1 - (row - y * 256) / 256,
        col,
        row,
      };
    };
    const separation = (a: Corner, b: Corner): number => {
      const la1 = a.lat * DEG;
      const la2 = b.lat * DEG;
      const dlon = (b.lon - a.lon) * DEG;
      const h =
        Math.sin(la1) * Math.sin(la2) + Math.cos(la1) * Math.cos(la2) * Math.cos(dlon);
      return Math.acos(Math.max(-1, Math.min(1, h))) / DEG;
    };
    const mid = (a: Corner, b: Corner): Corner => at((a.col + b.col) / 2, (a.row + b.row) / 2);
    const push = (c: Corner): number => {
      const p = latLonToVec(c.lat, c.lon);
      const index = positions.length / 3;
      positions.push(p.x, p.y, p.z);
      uvs.push(c.u, c.v);
      return index;
    };
    const addTri = (a: Corner, b: Corner, c: Corner, depth: number): void => {
      // Keep every edge shorter than the closest view, or the chord cuts across the screen.
      if (depth < 8 && (separation(a, b) > 0.4 || separation(b, c) > 0.4 || separation(c, a) > 0.4)) {
        const ab = mid(a, b);
        const bc = mid(b, c);
        const ca = mid(c, a);
        addTri(a, ab, ca, depth + 1);
        addTri(ab, b, bc, depth + 1);
        addTri(ca, bc, c, depth + 1);
        addTri(ab, bc, ca, depth + 1);
        return;
      }
      indices.push(push(a), push(b), push(c));
    };
    for (let iy = 0; iy < seg; iy += 1) {
      for (let ix = 0; ix < seg; ix += 1) {
        const col0 = x * 256 + (ix / seg) * 256;
        const col1 = x * 256 + ((ix + 1) / seg) * 256;
        const row0 = y * 256 + (iy / seg) * 256;
        const row1 = y * 256 + ((iy + 1) / seg) * 256;
        const a = at(col0, row0);
        const b = at(col1, row0);
        const c = at(col0, row1);
        const d = at(col1, row1);
        addTri(a, c, b, 0);
        addTri(b, c, d, 0);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  function ensurePole(pole: Pole, z: number, x: number, y: number): TileRec {
    const key = `${pole}/${z}/${x}/${y}`;
    const existing = tiles.get(key);
    if (existing) return existing;
    const rec: TileRec = {
      key,
      z,
      x,
      y,
      kind: 'pole',
      mesh: null,
      ready: false,
      failed: false,
      lastUsed: frame,
    };
    tiles.set(key, rec);
    const ctrl = new AbortController();
    rec.abort = () => ctrl.abort();
    loadImage(polarTileUrl(pole, z, x, y), ctrl.signal)
      .then((img) => {
        if (tiles.get(key) !== rec) return;
        const tex = prepTexture(new THREE.Texture(img));
        const mesh = new THREE.Mesh(polarGeometry(pole, z, x, y), material(tex, true));
        mesh.scale.setScalar(1.004);
        mesh.renderOrder = 2;
        mesh.visible = false;
        scene.add(mesh);
        rec.mesh = mesh;
        rec.ready = true;
        rec.abort = undefined;
        dirty = true;
      })
      .catch(() => {
        rec.failed = true;
      });
    return rec;
  }

  function viewFootprint(): {
    south: number;
    north: number;
    lonSpan: number;
    samples: { lat: number; lon: number }[];
  } | null {
    let south = 90;
    let north = -90;
    let minD = 180;
    let maxD = -180;
    const samples: { lat: number; lon: number }[] = [];
    for (let sy = -1; sy <= 1.001; sy += 0.12) {
      for (let sx = -1; sx <= 1.001; sx += 0.12) {
        pointer.set(sx, sy);
        raycaster.setFromCamera(pointer, camera);
        const hit = raycaster.ray.intersectSphere(ground, new THREE.Vector3());
        if (!hit || hit.dot(camera.position) <= 0) continue;
        const ll = vecToLatLon({ x: hit.x, y: hit.y, z: hit.z });
        samples.push(ll);
        south = Math.min(south, ll.lat);
        north = Math.max(north, ll.lat);
        const d = wrap180(ll.lon - lon);
        minD = Math.min(minD, d);
        maxD = Math.max(maxD, d);
      }
    }
    if (!samples.length) return null;
    const latSpan = Math.max(0.5, north - south);
    const lonSpan = Math.max(0.5, maxD - minD);
    const latPad = Math.max(0.6, latSpan * 0.12);
    let lonPad = Math.max(0.6, lonSpan * 0.12);
    if (north > 80 || south < -80) lonPad += 8;
    if (north > 88) samples.push({ lat: 89.9, lon });
    if (south < -88) samples.push({ lat: -89.9, lon });
    return {
      south: Math.max(-90, south - latPad),
      north: Math.min(90, north + latPad),
      lonSpan: Math.min(360, lonSpan + lonPad * 2),
      samples,
    };
  }

  function tileCenter(z: number, x: number, y: number): THREE.Vector3 {
    const b = bounds(z, x, y);
    return toThree(latLonToVec((b.north + b.south) / 2, (b.west + b.east) / 2));
  }

  function visible(z: number, x: number, y: number): boolean {
    const b = bounds(z, x, y);
    const samples = [
      [(b.north + b.south) / 2, (b.west + b.east) / 2],
      [b.north, b.west],
      [b.north, b.east],
      [b.south, b.west],
      [b.south, b.east],
      [(b.north + b.south) / 2, b.west],
      [(b.north + b.south) / 2, b.east],
    ];
    return samples.some(([la, lo]) => {
      const p = latLonToVec(la, lo);
      return p.x * camera.position.x + p.y * camera.position.y + p.z * camera.position.z > 0.02;
    });
  }

  function tilePixels(z: number, x: number, y: number): number {
    const center = tileCenter(z, x, y);
    const dist = Math.max(0.05, camera.position.distanceTo(center));
    const angular = ((bounds(z, x, y).north - bounds(z, x, y).south) * Math.PI) / 180;
    const fov = camera.fov * DEG;
    return (angular / (2 * Math.tan(fov / 2)) / dist) * canvas.clientHeight;
  }

  function choose(z: number, x: number, y: number, wanted: Set<string>): void {
    const nx = 2 << z;
    const xx = ((x % nx) + nx) % nx;
    if (y < 0 || y >= 1 << z) return;
    if (!visible(z, xx, y)) return;
    const rec = ensure(z, xx, y);
    rec.lastUsed = frame;
    const refine = z < MAX_Z && rec.ready && tilePixels(z, xx, y) > 560;
    if (refine) {
      const kids = [
        [xx * 2, y * 2],
        [xx * 2 + 1, y * 2],
        [xx * 2, y * 2 + 1],
        [xx * 2 + 1, y * 2 + 1],
      ].map(([cx, cy]) => ensure(z + 1, cx, cy));
      if (kids.every((kid) => kid.ready)) {
        for (const kid of kids) choose(kid.z, kid.x, kid.y, wanted);
        return;
      }
    }
    if (rec.ready) wanted.add(rec.key);
  }

  function syncTiles(): void {
    const wanted = new Set<string>();
    choose(0, 0, 0, wanted);
    choose(0, 1, 0, wanted);
    const footprint = viewFootprint();
    const cover = footprint
      ? trekTilesForView(
          ((2 * altKm * Math.tan((camera.fov * DEG) / 2)) / Math.max(1, canvas.clientHeight)) * 1000,
          footprint.south,
          footprint.north,
          lon,
          footprint.lonSpan,
        )
      : null;
    const needed = new Set<string>();
    const mpp =
      ((2 * altKm * Math.tan((camera.fov * DEG) / 2)) / Math.max(1, canvas.clientHeight)) * 1000;
    if (cover) {
      for (const tile of cover.tiles) {
        const rec = ensure(cover.z, tile.x, tile.y, true);
        rec.lastUsed = frame;
        needed.add(rec.key);
        if (rec.ready) wanted.add(rec.key);
      }
    }
    if (footprint && mpp < 4000) {
      const poles: Pole[] = [];
      if (footprint.north > 75) poles.push('N');
      if (footprint.south < -75) poles.push('S');
      for (const pole of poles) {
        const cap = polarTilesForView(pole, footprint.samples, mpp);
        if (!cap) continue;
        for (const tile of cap.tiles) {
          const rec = ensurePole(pole, cap.z, tile.x, tile.y);
          rec.lastUsed = frame;
          needed.add(rec.key);
          if (rec.ready) wanted.add(rec.key);
        }
      }
    }
    for (const [key, rec] of [...tiles]) {
      if (rec.kind === 'local' || needed.has(key) || rec.ready || !rec.abort) continue;
      rec.abort();
      rec.abort = undefined;
      tiles.delete(key);
    }
    for (const rec of tiles.values()) {
      if (!rec.mesh) continue;
      rec.mesh.visible = wanted.has(rec.key);
    }
    if (tiles.size > 72) {
      for (const [key, rec] of tiles) {
        if (wanted.has(key) || frame - rec.lastUsed < 90) continue;
        if (!rec.mesh && !rec.failed) continue;
        if (rec.mesh) {
          scene.remove(rec.mesh);
          rec.mesh.geometry.dispose();
          const mat = rec.mesh.material as THREE.ShaderMaterial;
          (mat.uniforms.uMap.value as THREE.Texture).dispose();
          mat.dispose();
        }
        tiles.delete(key);
        if (tiles.size <= 48) break;
      }
    }
  }

  function basis(atLat: number, atLon: number): { radial: THREE.Vector3; north: THREE.Vector3; east: THREE.Vector3 } {
    const radial = toThree(latLonToVec(atLat, atLon)).normalize();
    const pole = new THREE.Vector3(0, 0, 1);
    const east = new THREE.Vector3().crossVectors(pole, radial);
    if (east.lengthSq() < 1e-8) east.set(0, 1, 0);
    east.normalize();
    const north = new THREE.Vector3().crossVectors(radial, east).normalize();
    return { radial, north, east };
  }

  function tiltFor(altitude: number): number {
    return 5 + smoothstep(220, 1500, altitude) * 58;
  }

  function updateCamera(): void {
    const far = smoothstep(700, 2000, altKm);
    const wantedTilt = far * 8 + (1 - far) * tiltFor(altKm);
    tilt += (wantedTilt - tilt) * 0.12;
    const { radial, north } = basis(lat, lon);
    const tiltRad = tilt * DEG;
    const offset = radial
      .clone()
      .multiplyScalar(Math.cos(tiltRad))
      .add(north.clone().multiplyScalar(-Math.sin(tiltRad)))
      .normalize()
      .multiplyScalar(altKm / RADIUS_KM);
    const camPos = radial.clone().add(offset);
    if (camPos.length() < 1.012) camPos.setLength(1.012);
    camera.position.copy(camPos);
    camera.up.copy(north);
    // Far away, look at the center so the whole disk sits in the frame.
    camera.lookAt(radial.clone().multiplyScalar(1 - far));
    camera.updateMatrixWorld();
    shared.uZoom.value = nightZoom(altKm, MIN_ALT_KM);
    const clearance = camPos.length() - 1;
    camera.near = Math.max(0.00035, clearance * 0.06);
    camera.far = camPos.length() + 4;
    camera.updateProjectionMatrix();
  }

  const pointers = new Map<number, { x: number; y: number }>();
  let dragX = 0;
  let dragY = 0;
  let moved = 0;
  let pinchDist = 0;
  let zoomStreak: ZoomStreak = freshZoomStreak();

  function applyZoomRatio(ratio: number, now: number): void {
    if (!(ratio > 0) || ratio === 1) return;
    const direction = ratio < 1 ? -1 : 1;
    zoomStreak = nextZoomStreak(zoomStreak, direction, now);
    const next = boostedAltitudeRatio(ratio, zoomBoost(zoomStreak, now));
    cancelFly();
    altKm = Math.min(MAX_ALT_KM, Math.max(MIN_ALT_KM, altKm * next));
    dirty = true;
  }

  function pointerSpan(): number {
    const pts = [...pointers.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  function pan(dx: number, dy: number): void {
    cancelFly();
    const kmPerPx = (2 * altKm * Math.tan((camera.fov * DEG) / 2)) / Math.max(1, canvas.clientHeight);
    const deg = Math.min(0.45, (kmPerPx / RADIUS_KM) * (180 / Math.PI));
    const cosLat = Math.max(0.01, Math.abs(Math.cos(lat * DEG)));
    lon = wrap180(lon - (dx * deg) / cosLat);
    let nextLat = lat + dy * deg;
    if (nextLat > 90 || nextLat < -90) {
      const over = nextLat > 90 ? nextLat - 90 : -90 - nextLat;
      nextLat = nextLat > 90 ? 90 - over : -90 + over;
      lon = wrap180(lon + 180);
    }
    lat = Math.max(-LAT_LIMIT, Math.min(LAT_LIMIT, nextLat));
    dirty = true;
  }

  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    dragX = event.clientX;
    dragY = event.clientY;
    moved = 0;
    pinchDist = pointerSpan();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size >= 2) {
      cancelFly();
      const dist = pointerSpan();
      if (pinchDist > 0 && dist > 0) applyZoomRatio(pinchDist / dist, performance.now());
      pinchDist = dist;
      moved = 20;
      dirty = true;
      return;
    }
    const dx = event.clientX - dragX;
    const dy = event.clientY - dragY;
    dragX = event.clientX;
    dragY = event.clientY;
    moved += Math.hypot(dx, dy);
    pan(dx, dy);
  });
  function endPointer(event: PointerEvent): void {
    pointers.delete(event.pointerId);
    pinchDist = pointerSpan();
    if (event.type === 'pointerup' && moved < 7 && pointers.size === 0) {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      pointer.x = (x / rect.width) * 2 - 1;
      pointer.y = -(y / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(), 1), new THREE.Vector3());
      if (hit) {
        const ll = vecToLatLon({ x: hit.x, y: hit.y, z: hit.z });
        opts.onPick(ll.lat, ll.lon, x, y);
      } else {
        opts.onMiss();
      }
    }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', (event) => {
    pointers.delete(event.pointerId);
    pinchDist = pointerSpan();
  });
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      applyZoomRatio(Math.exp(event.deltaY * 0.00115), performance.now());
    },
    { passive: false },
  );
  window.addEventListener('keydown', (event) => {
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') return;
    const step = event.shiftKey ? 48 : 24;
    if (event.key === 'ArrowLeft') pan(-step, 0);
    else if (event.key === 'ArrowRight') pan(step, 0);
    else if (event.key === 'ArrowUp') pan(0, -step);
    else if (event.key === 'ArrowDown') pan(0, step);
    else if (event.key === '+' || event.key === '=') applyZoomRatio(1 / 1.25, performance.now());
    else if (event.key === '-' || event.key === '_') applyZoomRatio(1.25, performance.now());
    else return;
    event.preventDefault();
  });

  const query = new URLSearchParams(location.search);
  const qLat = Number(query.get('lat'));
  const qLon = Number(query.get('lon'));
  const qAlt = Number(query.get('alt'));
  if (Number.isFinite(qLat)) lat = Math.max(-LAT_LIMIT, Math.min(LAT_LIMIT, qLat));
  if (Number.isFinite(qLon)) lon = ((qLon + 180) % 360 + 360) % 360 - 180;
  if (Number.isFinite(qAlt) && qAlt > 0) altKm = Math.min(MAX_ALT_KM, Math.max(MIN_ALT_KM, qAlt));

  function resize(): void {
    const mobile = window.matchMedia('(max-width: 800px)').matches;
    const ratio = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    camera.aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    camera.updateProjectionMatrix();
    dirty = true;
  }

  let lastMode: 'Globe' | 'Map' | null = null;

  function render(): void {
    frame += 1;
    stepFly();
    const moving = Math.abs(tilt - (smoothstep(700, 2000, altKm) * 8 + (1 - smoothstep(700, 2000, altKm)) * tiltFor(altKm))) > 0.15;
    if (!dirty && !moving) return;
    updateCamera();
    syncTiles();
    renderer.render(scene, camera);
    dirty = moving;
    const mode = altKm < 450 ? 'Map' : 'Globe';
    if (mode !== lastMode) {
      lastMode = mode;
      opts.onMode(mode);
    }
  }

  return {
    setOverlay(overlayUrl) {
      if (!overlayUrl) {
        shared.uMix.value = 0;
        dirty = true;
        return;
      }
      loader.load(url(overlayUrl), (tex) => {
        prepTexture(tex);
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
        shared.uOverlay.value = tex;
        shared.uMix.value = 1;
        dirty = true;
      });
    },
    setSun(next) {
      shared.uSun.value.copy(toThree(latLonToVec(next.lat, next.lon)));
      dirty = true;
    },
    setRelief(elev, width, height, scale) {
      const data = new Uint8Array(width * height * 4);
      for (let row = 0; row < height; row++) {
        const src = row * width;
        const dstRow = height - 1 - row;
        for (let col = 0; col < width; col++) {
          const meters = elev[src + col] * scale;
          const t = Math.max(0, Math.min(255, Math.round(((meters + 9000) / 20000) * 255)));
          const dst = (dstRow * width + col) * 4;
          data[dst] = t;
          data[dst + 1] = t;
          data[dst + 2] = t;
          data[dst + 3] = 255;
        }
      }
      const tex = new THREE.DataTexture(data, width, height);
      tex.colorSpace = THREE.NoColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.flipY = false;
      tex.needsUpdate = true;
      shared.uHeight.value = tex;
      shared.uTexel.value.set(1 / width, 1 / height);
      shared.uBump.value = 2.2;
      dirty = true;
    },
    project(atLat, atLon) {
      camera.updateMatrixWorld();
      const v = toThree(latLonToVec(atLat, atLon));
      const projected = v.clone().project(camera);
      const onScreen =
        projected.z < 1 && projected.z > -1 && Math.abs(projected.x) < 1.2 && Math.abs(projected.y) < 1.2;
      const dir = v.clone().sub(camera.position);
      const dist = dir.length() || 1;
      dir.multiplyScalar(1 / dist);
      const hit = new THREE.Ray(camera.position, dir).intersectSphere(ground, new THREE.Vector3());
      const onNearFace = !!hit && hit.distanceTo(v) < 0.02;
      return {
        x: (projected.x * 0.5 + 0.5) * canvas.clientWidth,
        y: (-projected.y * 0.5 + 0.5) * canvas.clientHeight,
        visible: onScreen && onNearFace,
      };
    },
    resize,
    render,
    mode: () => (altKm < 450 ? 'Map' : 'Globe'),
    altitudeKm: () => altKm,
    flyTo(nextLat, nextLon, nextAltKm) {
      const toLat = Math.max(-LAT_LIMIT, Math.min(LAT_LIMIT, nextLat));
      const toLon = wrap180(nextLon);
      const toAlt = Math.min(MAX_ALT_KM, Math.max(MIN_ALT_KM, nextAltKm));
      let dLon = toLon - lon;
      if (dLon > 180) dLon -= 360;
      if (dLon < -180) dLon += 360;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce) {
        lat = toLat;
        lon = toLon;
        altKm = toAlt;
        fly = null;
        dirty = true;
        return;
      }
      fly = {
        fromLat: lat,
        fromLon: lon,
        dLon,
        fromAlt: altKm,
        toLat,
        toAlt,
        start: performance.now(),
        ms: 700,
      };
      dirty = true;
    },
    dispose() {
      renderer.dispose();
    },
  };
}
