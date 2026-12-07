import * as THREE from 'three';
import { MEAN_DIAMETER_ARCSEC, type GeoMoonState } from './ephemeris';
import { bodyVector, orientationQuaternion } from './orient';

const VERT = `
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vEast;
varying vec3 vNorth;
uniform sampler2D heightMap;
uniform float uMean;
uniform float uDisp;
void main() {
  vUv = uv;
  float h = texture2D(heightMap, uv).r;
  vec3 pos = position * (1.0 + (h - uMean) * uDisp);
  vec4 world = modelMatrix * vec4(pos, 1.0);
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

const FRAG = `
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vEast;
varying vec3 vNorth;
uniform sampler2D colorMap;
uniform sampler2D heightMap;
uniform vec3 uSun;
uniform vec3 uEarth;
uniform vec2 uTexel;
uniform float uBump;
uniform float uGain;
uniform float uEarthShine;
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
  vec3 lit = albedo * pow(max(mu, 0.0), 0.72) * vec3(1.08, 1.02, 0.94) * uGain;
  float earth = max(dot(N, normalize(uEarth)), 0.0);
  /* Barely-there navy. uEarthShine is how full Earth looks from the Moon. */
  vec3 night = albedo * earth * vec3(0.07, 0.085, 0.11) * uEarthShine;
  vec3 color = lit + night * (1.0 - day);
  gl_FragColor = vec4(color, 1.0);
}
`;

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

export interface MoonScene {
  update(geo: GeoMoonState): void;
  resize(): void;
  render(): void;
  project(lat: number, lon: number): Projected | null;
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
    uGain: { value: 1.35 },
    uEarthShine: { value: 1 },
    uMean: { value: 0.5 },
    uDisp: { value: 0.05 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
  });
  const moon = new THREE.Mesh(geometry, material);
  scene.add(moon);

  const sunTmp = new THREE.Vector3();
  const proj = new THREE.Vector3();
  const projOut = new THREE.Vector3();

  function fitCamera(): void {
    const fill = 0.9;
    const half = THREE.MathUtils.degToRad(camera.fov / 2) * fill;
    camera.position.set(0, 0, 1 / Math.tan(half));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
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

  function update(geo: GeoMoonState): void {
    orientationQuaternion(moon.quaternion, geo.subearth.lat, geo.subearth.lon, geo.positionAngleDeg);
    moon.scale.setScalar(geo.diameterArcsec / MEAN_DIAMETER_ARCSEC);
    bodyVector(geo.subsolar.lat, geo.subsolar.lon, sunTmp);
    sunTmp.applyQuaternion(moon.quaternion);
    uniforms.uSun.value.copy(sunTmp.normalize());
    uniforms.uEarth.value.set(0, 0, 1);
    uniforms.uEarthShine.value = Math.min(1, Math.max(0, 1 - geo.phaseFraction));
  }

  function project(lat: number, lon: number): Projected | null {
    bodyVector(lat, lon, proj);
    proj.applyQuaternion(moon.quaternion);
    const facing = proj.z;
    if (facing <= 0.02) return null;
    proj.multiplyScalar(moon.scale.x);
    camera.updateMatrixWorld();
    projOut.copy(proj).project(camera);
    return {
      x: (projOut.x * 0.5 + 0.5) * canvas.clientWidth,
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
    resize,
    render: () => renderer.render(scene, camera),
    project,
    pose: () => ({ quaternion: moon.quaternion, scale: moon.scale.x }),
    mesh: () => moon,
    onTexture,
  };
}
