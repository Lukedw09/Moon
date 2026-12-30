import { latLonToVec, type Vec3 } from './terminator';

const DEG = Math.PI / 180;

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
  facing: number;
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function norm(v: Vec3): Vec3 {
  const n = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / n, y: v.y / n, z: v.z / n };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

/**
 * Perspective projection of a selenographic point onto a camera looking at the
 * Moon's center from `camera`, matching the globe's unit-sphere frame:
 * x = cos(lat)cos(lon), y = cos(lat)sin(lon), z = sin(lat).
 */
export function projectSelenographic(
  lat: number,
  lon: number,
  camera: Vec3,
  width: number,
  height: number,
  fovDeg = 45,
): ScreenPoint {
  const point = latLonToVec(lat, lon);
  const facing = dot(point, norm(camera));
  const forward = norm({ x: -camera.x, y: -camera.y, z: -camera.z });
  const worldUp = Math.abs(forward.z) < 0.92 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const right = norm(cross(forward, worldUp));
  const up = cross(right, forward);
  const rel = sub(point, camera);
  const depth = dot(rel, forward);
  if (depth <= 1e-6 || facing <= 0.02) {
    return { x: 0, y: 0, visible: false, facing };
  }
  const fov = fovDeg * DEG;
  const aspect = width / Math.max(1, height);
  const ndcX = dot(rel, right) / (depth * Math.tan(fov / 2) * aspect);
  const ndcY = dot(rel, up) / (depth * Math.tan(fov / 2));
  const onScreen = Math.abs(ndcX) < 1.2 && Math.abs(ndcY) < 1.2;
  return {
    x: (ndcX * 0.5 + 0.5) * width,
    y: (-ndcY * 0.5 + 0.5) * height,
    visible: onScreen && facing > 0.02,
    facing,
  };
}

/** Camera sitting `altKm` above the surface at `lat`,`lon`, looking at the Moon center. */
export function cameraAbove(lat: number, lon: number, altKm: number, radiusKm = 1737.4): Vec3 {
  const radial = latLonToVec(lat, lon);
  const dist = 1 + altKm / radiusKm;
  return { x: radial.x * dist, y: radial.y * dist, z: radial.z * dist };
}
