import * as THREE from 'three';
import { MEAN_DIAMETER_ARCSEC, type GeoMoonState } from './ephemeris';
import { UMBRAL_SHADE, type LunarEclipseState, type SolarEclipseState } from './eclipse';
import { bodyVector, orientationQuaternion } from './orient';

const VERT = `
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vEast;
varying vec3 vNorth;
varying vec2 vDisk;
uniform sampler2D heightMap;
uniform float uMean;
uniform float uDisp;
uniform float uScale;
void main() {
  vUv = uv;
  float h = texture2D(heightMap, uv).r;
  vec3 pos = position * (1.0 + (h - uMean) * uDisp);
  vec4 world = modelMatrix * vec4(pos, 1.0);
  vDisk = world.xy / max(uScale, 1e-4);
  vNormal = normalize(mat3(modelMatrix) * normal);
  vec3 p = normalize(position);
  vec3 east = vec3(-p.y, p.x, 0.0);
  float el = length(east);
  east = el < 1e-4 ? vec3(1.0, 0.0, 0.0) : east / el;
  vec3 north = normalize(cross(p, east));
  vEast = normalize(mat3(modelMatrix) * east);
  vNorth = normalize(mat3(modelMatrix) * north);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/** GLSL ES rejects integer literals in smoothstep and mix, so keep a decimal point. */
function glslFloat(n: number): string {
  return n.toFixed(4);
}

function glslVec3(c: readonly [number, number, number]): string {
  return `vec3(${glslFloat(c[0])}, ${glslFloat(c[1])}, ${glslFloat(c[2])})`;
}

const FRAG = `
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vEast;
varying vec3 vNorth;
varying vec2 vDisk;
uniform sampler2D colorMap;
uniform sampler2D heightMap;
uniform vec3 uSun;
uniform vec3 uEarth;
uniform vec2 uTexel;
uniform float uBump;
uniform float uGain;
uniform float uEarthShine;
uniform float uSunLight;
uniform float uEclipse;
uniform vec2 uShadow;
uniform float uUmbra;
uniform float uPenumbra;

void main() {
  vec3 albedo = texture2D(colorMap, vUv).rgb;
  float hE = texture2D(heightMap, vUv + vec2(uTexel.x, 0.0)).r;
  float hW = texture2D(heightMap, vUv - vec2(uTexel.x, 0.0)).r;
  float hN = texture2D(heightMap, vUv + vec2(0.0, uTexel.y)).r;
  float hS = texture2D(heightMap, vUv - vec2(0.0, uTexel.y)).r;
  vec3 N = normalize(vNormal - vEast * (hE - hW) * uBump - vNorth * (hN - hS) * uBump);
  vec3 sun = normalize(uSun);
  float mu = dot(N, sun);
  float day = smoothstep(0.0, 0.03, mu);
  vec3 sunColor = ${glslVec3(UMBRAL_SHADE.sunColor)};
  vec3 lit = albedo * pow(max(mu, 0.0), 0.72) * sunColor * uGain * uSunLight;
  float earth = max(dot(N, normalize(uEarth)), 0.0);
  /* Barely-there navy. uEarthShine is how full Earth looks from the Moon. */
  vec3 night = albedo * earth * vec3(0.07, 0.085, 0.11) * uEarthShine;
  vec3 color = lit + night * (1.0 - day);
  if (uEclipse > 0.5) {
    /* Same curve as umbralShade() in eclipse.ts. Keep the two together. */
    float d = length(vDisk - uShadow);
    float edge = d - uUmbra;
    float halfFeather = ${glslFloat(UMBRAL_SHADE.featherRadii)} * 0.5;
    float umbraW = 1.0 - smoothstep(-halfFeather, halfFeather, edge);
    float sunW = 1.0 - umbraW;
    float geoSpan = max(uPenumbra - uUmbra, ${glslFloat(UMBRAL_SHADE.minPenumbraSpan)});
    float geo = clamp(max(edge, 0.0) / geoSpan, 0.0, 1.0);
    float penT = clamp(edge / ${glslFloat(UMBRAL_SHADE.penumbraDuskRadii)}, 0.0, 1.0);
    float dusk = (1.0 - smoothstep(0.0, 1.0, penT)) * (1.0 - smoothstep(${glslFloat(UMBRAL_SHADE.geoFadeLo)}, ${glslFloat(UMBRAL_SHADE.geoFadeHi)}, geo));
    float sunScale = mix(1.0, ${glslFloat(UMBRAL_SHADE.duskFloor)}, dusk);
    vec3 sunTint = mix(sunColor, ${glslVec3(UMBRAL_SHADE.duskColor)}, dusk * ${glslFloat(UMBRAL_SHADE.duskTint)});
    vec3 sunLit = albedo * pow(max(mu, 0.0), 0.72) * sunTint * uGain * uSunLight * sunScale;
    float depth = clamp((uUmbra - d) / max(uUmbra, ${glslFloat(UMBRAL_SHADE.minUmbra)}), 0.0, 1.0);
    vec3 bloodCol = mix(${glslVec3(UMBRAL_SHADE.rimColor)}, ${glslVec3(UMBRAL_SHADE.coreColor)}, smoothstep(0.0, ${glslFloat(UMBRAL_SHADE.colorDepth)}, depth));
    float bloodAmp = mix(${glslFloat(UMBRAL_SHADE.rimAmp)}, ${glslFloat(UMBRAL_SHADE.coreAmp)}, smoothstep(0.0, ${glslFloat(UMBRAL_SHADE.ampDepth)}, depth));
    float relief = 0.7 + 0.3 * pow(max(mu, 0.0), 0.55);
    vec3 blood = albedo * bloodCol * bloodAmp * relief;
    float direct = mix(sunScale, ${glslFloat(UMBRAL_SHADE.umbraEarthshine)}, umbraW);
    color = sunLit * sunW + blood * umbraW + night * (1.0 - day) * direct;
  }
  gl_FragColor = vec4(color, 1.0);
}
`;

export const MOON_FRAGMENT_SHADER = FRAG;

function makeSphere(widthSeg: number, heightSeg: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let y = 0; y <= heightSeg; y++) {
    const lat = 90 - (y / heightSeg) * 180;
    const latRad = (lat * Math.PI) / 180;
    const cosLat = Math.cos(latRad);
    const sinLat = Math.sin(latRad);
    for (let x = 0; x <= widthSeg; x++) {
      const lon = -180 + (x / widthSeg) * 360;
      const lonRad = (lon * Math.PI) / 180;
      const px = cosLat * Math.cos(lonRad);
      const py = cosLat * Math.sin(lonRad);
      const pz = sinLat;
      positions.push(px, py, pz);
      normals.push(px, py, pz);
      uvs.push(x / widthSeg, 1 - y / heightSeg);
    }
  }
  for (let y = 0; y < heightSeg; y++) {
    for (let x = 0; x < widthSeg; x++) {
      const a = y * (widthSeg + 1) + x;
      const b = a + widthSeg + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function colorTexture(rgb: [number, number, number]): THREE.Texture {
  const tex = new THREE.DataTexture(new Uint8Array([rgb[0], rgb[1], rgb[2], 255]), 1, 1);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function prepColor(tex: THREE.Texture): void {
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
}

function prepHeight(tex: THREE.Texture): void {
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
}

export interface Projected {
  x: number;
  y: number;
  facing: number;
}

export interface EclipseVisual {
  lunar: LunarEclipseState;
  solar: SolarEclipseState;
}

export interface MoonScene {
  update(geo: GeoMoonState, eclipse?: EclipseVisual): void;
  /** Roll the camera so `upPaDeg` (north toward east) is screen-up. Mirror flips the canvas. */
  setView(upPaDeg: number, mirror: boolean): void;
  resize(): void;
  render(): void;
  project(lat: number, lon: number): Projected | null;
  /** Apparent Moon radius in CSS pixels of the Moon canvas. */
  diskRadius(): number;
  pose(): { quaternion: THREE.Quaternion; scale: number };
  mesh(): THREE.Mesh;
  onTexture: (level: string) => void;
}

export function createScene(canvas: HTMLCanvasElement, onTexture: (level: string) => void): MoonScene {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 30);
  const mobile = window.matchMedia('(max-width: 860px)').matches;
  const geometry = makeSphere(mobile ? 96 : 160, mobile ? 48 : 80);
  const uniforms = {
    colorMap: { value: colorTexture([186, 178, 168]) },
    heightMap: { value: colorTexture([128, 128, 128]) },
    uSun: { value: new THREE.Vector3(1, 0, 0) },
    uEarth: { value: new THREE.Vector3(0, 0, 1) },
    uTexel: { value: new THREE.Vector2(1, 1) },
    uBump: { value: 0 },
    uGain: { value: UMBRAL_SHADE.sunGain },
    uEarthShine: { value: 1 },
    uSunLight: { value: 1 },
    uEclipse: { value: 0 },
    uShadow: { value: new THREE.Vector2(0, 0) },
    uUmbra: { value: 1 },
    uPenumbra: { value: 2 },
    uMean: { value: 0.5 },
    uDisp: { value: 0.05 },
    uScale: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
  });
  const moon = new THREE.Mesh(geometry, material);
  moon.renderOrder = 0;
  scene.add(moon);

  const sunTmp = new THREE.Vector3();
  const proj = new THREE.Vector3();
  const projOut = new THREE.Vector3();
  let viewUpPaDeg = 0;
  let viewMirror = false;

  function applyCameraUp(): void {
    const rad = THREE.MathUtils.degToRad(viewUpPaDeg);
    // North-up: +Y is celestial north, −X is celestial east.
    camera.up.set(-Math.sin(rad), Math.cos(rad), 0);
  }

  function fitCamera(): void {
    const fill = 0.9;
    const half = THREE.MathUtils.degToRad(camera.fov / 2) * fill;
    camera.position.set(0, 0, 1 / Math.tan(half));
    applyCameraUp();
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }

  function setView(upPaDeg: number, mirror: boolean): void {
    viewUpPaDeg = upPaDeg;
    viewMirror = mirror;
    canvas.classList.toggle('mirror', mirror);
    fitCamera();
  }

  function diskRadius(): number {
    const w = canvas.clientWidth;
    if (w < 2) return 0;
    const camZ = camera.position.z;
    const Rm = moon.scale.x;
    const zSil = (Rm * Rm) / Math.max(camZ, 1e-4);
    const silR = Math.sqrt(Math.max(1e-6, Rm * Rm - zSil * zSil));
    proj.set(silR, 0, zSil);
    camera.updateMatrixWorld();
    projOut.copy(proj).project(camera);
    return Math.abs(projOut.x) * w * 0.5;
  }

  function resize(): void {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w < 2 || h < 2) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    fitCamera();
  }

  function update(geo: GeoMoonState, eclipse?: EclipseVisual): void {
    orientationQuaternion(moon.quaternion, geo.subearth.lat, geo.subearth.lon, geo.positionAngleDeg);
    moon.scale.setScalar(geo.diameterArcsec / MEAN_DIAMETER_ARCSEC);
    uniforms.uScale.value = moon.scale.x;
    bodyVector(geo.subsolar.lat, geo.subsolar.lon, sunTmp);
    sunTmp.applyQuaternion(moon.quaternion);
    uniforms.uSun.value.copy(sunTmp.normalize());
    uniforms.uEarth.value.set(0, 0, 1);
    const lunar = eclipse?.lunar;
    const solar = eclipse?.solar;
    const eclipsingSun = !!solar && solar.kind !== 'none';
    uniforms.uEarthShine.value = Math.min(1, Math.max(0, 1 - geo.phaseFraction)) * (eclipsingSun ? 0.7 : 1);
    uniforms.uSunLight.value = eclipsingSun ? 0.02 : 1;
    const inLunar = !!lunar && lunar.kind !== 'none';
    uniforms.uEclipse.value = inLunar ? 1 : 0;
    if (lunar) {
      uniforms.uShadow.value.set(lunar.shadowX, lunar.shadowY);
      uniforms.uUmbra.value = lunar.umbraRadii;
      uniforms.uPenumbra.value = lunar.penumbraRadii;
    }
    fitCamera();
  }

  function project(lat: number, lon: number): Projected | null {
    bodyVector(lat, lon, proj);
    proj.applyQuaternion(moon.quaternion);
    const facing = proj.z;
    if (facing <= 0.02) return null;
    proj.multiplyScalar(moon.scale.x);
    camera.updateMatrixWorld();
    projOut.copy(proj).project(camera);
    const width = canvas.clientWidth;
    let x = (projOut.x * 0.5 + 0.5) * width;
    if (viewMirror) x = width - x;
    return {
      x,
      y: (-projOut.y * 0.5 + 0.5) * canvas.clientHeight,
      facing,
    };
  }

  const base = import.meta.env.BASE_URL;
  const loader = new THREE.TextureLoader();
  const load = (url: string) =>
    new Promise<THREE.Texture>((resolve, reject) => {
      loader.load(url, resolve, undefined, reject);
    });

  void (async () => {
    try {
      const [color, height] = await Promise.all([
        load(`${base}textures/lroc-1k.jpg`),
        load(`${base}textures/ldem.png`),
      ]);
      prepColor(color);
      prepHeight(height);
      uniforms.colorMap.value = color;
      uniforms.heightMap.value = height;
      const img = height.image as HTMLImageElement;
      uniforms.uTexel.value.set(1 / img.width, 1 / img.height);
      uniforms.uBump.value = 3.6;
      onTexture('1k');
      const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
      const save = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
      if (save || mem <= 2) return;
      const big = await load(`${base}textures/lroc-2k.jpg`);
      prepColor(big);
      uniforms.colorMap.value = big;
      onTexture('2k');
    } catch (err) {
      console.error('Moon imagery failed to load', err);
      onTexture('fallback');
    }
  })();

  fitCamera();
  return {
    update,
    setView,
    resize,
    render: () => renderer.render(scene, camera),
    project,
    diskRadius,
    pose: () => ({ quaternion: moon.quaternion, scale: moon.scale.x }),
    mesh: () => moon,
    onTexture,
  };
}
