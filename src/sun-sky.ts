import * as THREE from 'three';
import { SUN_APPROACH_DEG, type SolarEclipseState } from './eclipse';

const SUN_VERT = `
varying vec2 vLocal;
void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SUN_FRAG = `
varying vec2 vLocal;
uniform float uPhoto;
uniform float uTotality;
uniform float uCorona;
uniform float uDiamond;
uniform vec2 uContact;
void main() {
  float r = length(vLocal);
  float rho = r / max(uPhoto, 1e-4);
  float mu = sqrt(max(0.0, 1.0 - min(rho * rho, 1.0)));
  float limb = 0.42 + 0.58 * pow(mu, 0.5);
  float disk = 1.0 - smoothstep(0.985, 1.008, rho);
  vec3 photo = vec3(1.0, 0.965, 0.90) * limb * disk;
  float glow = exp(-max(rho - 0.92, 0.0) * 6.5) * (1.0 - uTotality * 0.92);
  vec3 glare = vec3(1.0, 0.94, 0.78) * glow * 0.45;
  float ang = atan(vLocal.y, vLocal.x);
  float stream = clamp(0.62 + 0.28 * cos(ang * 2.0 + 0.4) + 0.16 * cos(ang * 5.0 - 1.1), 0.4, 1.25);
  float fall = exp(-max(rho - 1.0, 0.0) * 1.05);
  float corona = fall * stream * smoothstep(1.0, 1.18, rho) * uCorona;
  float sheath = exp(-max(rho - 1.04, 0.0) * 7.5) * uCorona;
  vec3 coronaCol = vec3(0.9, 0.94, 1.0) * corona * 1.85 + vec3(1.0, 0.97, 0.93) * sheath * 0.55;
  float chrom = exp(-abs(rho - 1.02) * 70.0) * uTotality;
  vec3 chromCol = vec3(1.0, 0.34, 0.22) * chrom * 0.85;
  float cAng = atan(uContact.y, uContact.x);
  float dAng = atan(sin(ang - cAng), cos(ang - cAng));
  float bead = exp(-dAng * dAng * 22.0) * exp(-pow((rho - 1.0) * 16.0, 2.0));
  vec3 diamond = vec3(1.0, 0.97, 0.90) * bead * uDiamond * 1.35;
  vec3 color = photo + glare + coronaCol + chromCol + diamond;
  float alpha = clamp(disk + glow * 0.5 + corona * 0.8 + chrom + bead * uDiamond, 0.0, 1.0);
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(color, alpha);
}
`;

/** Photosphere radius is 1 / CORONA_EXTENT of the Sun mesh, matching the old stage shader. */
export const CORONA_EXTENT = 3.2;

export interface MoonDisk {
  /** Viewport CSS pixels. */
  cx: number;
  cy: number;
  radius: number;
}

export interface SunSkyPose {
  /** Viewport CSS pixels, origin top-left, y down. */
  x: number;
  y: number;
  photoRadius: number;
}

export interface SunSky {
  update(solar: SolarEclipseState | null, moon: MoonDisk | null): void;
  resize(): void;
  render(): void;
}

/** True while the Sun is close enough to the Moon to draw on the sky. */
export function sunSkyVisible(
  solar: Pick<SolarEclipseState, 'separationDeg' | 'radiusRatio' | 'moonRadiusRad'> | null,
): boolean {
  return !!solar && solar.separationDeg < SUN_APPROACH_DEG && solar.radiusRatio > 0 && solar.moonRadiusRad > 0;
}

/**
 * Place the Sun on the viewport from the Moon's screen disk.
 * `sunX` / `sunY` are Moon radii in the same celestial frame as the stage:
 * screen right is west, screen up is north.
 */
export function sunSkyPose(
  moon: MoonDisk,
  sunX: number,
  sunY: number,
  radiusRatio: number,
): SunSkyPose {
  return {
    x: moon.cx + sunX * moon.radius,
    y: moon.cy - sunY * moon.radius,
    photoRadius: Math.max(0, radiusRatio) * moon.radius,
  };
}

export function moonDiskFromCanvas(canvas: HTMLCanvasElement, radiusPx: number): MoonDisk | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2 || !(radiusPx > 0)) return null;
  const scale = rect.width / Math.max(canvas.clientWidth, 1);
  return {
    cx: rect.left + rect.width / 2,
    cy: rect.top + rect.height / 2,
    radius: radiusPx * scale,
  };
}

export function createSunSky(canvas: HTMLCanvasElement): SunSky {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -10, 10);
  camera.position.set(0, 0, 1);
  camera.lookAt(0, 0, 0);

  const sunUniforms = {
    uPhoto: { value: 1 / CORONA_EXTENT },
    uTotality: { value: 0 },
    uCorona: { value: 0 },
    uDiamond: { value: 0 },
    uContact: { value: new THREE.Vector2(1, 0) },
  };
  const sunMaterial = new THREE.ShaderMaterial({
    uniforms: sunUniforms,
    vertexShader: SUN_VERT,
    fragmentShader: SUN_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.FrontSide,
  });
  const sun = new THREE.Mesh(new THREE.CircleGeometry(1, 96), sunMaterial);
  sun.visible = false;
  scene.add(sun);

  let viewH = 1;

  function resize(): void {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w < 2 || h < 2) return;
    viewH = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.left = 0;
    camera.right = w;
    camera.top = h;
    camera.bottom = 0;
    camera.updateProjectionMatrix();
  }

  function update(solar: SolarEclipseState | null, moon: MoonDisk | null): void {
    const show = sunSkyVisible(solar) && !!moon && moon.radius > 0;
    sun.visible = show;
    if (!show || !solar || !moon) return;
    const pose = sunSkyPose(moon, solar.sunX, solar.sunY, solar.radiusRatio);
    sun.scale.setScalar(pose.photoRadius * CORONA_EXTENT);
    sun.position.set(pose.x, viewH - pose.y, 0);
    const reach = Math.hypot(solar.sunX, solar.sunY) || 1;
    sunUniforms.uContact.value.set(solar.sunX / reach, solar.sunY / reach);
    sunUniforms.uTotality.value = solar.totality;
    sunUniforms.uCorona.value = solar.corona;
    sunUniforms.uDiamond.value = solar.diamond;
  }

  resize();
  return {
    update,
    resize,
    render: () => renderer.render(scene, camera),
  };
}
