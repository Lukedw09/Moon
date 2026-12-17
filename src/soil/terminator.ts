import { separationCos, type LonLat } from '../ephemeris';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

const DEG = Math.PI / 180;

export function latLonToVec(lat: number, lon: number): Vec3 {
  const latR = lat * DEG;
  const lonR = lon * DEG;
  const cos = Math.cos(latR);
  return {
    x: cos * Math.cos(lonR),
    y: cos * Math.sin(lonR),
    z: Math.sin(latR),
  };
}

export function vecToLatLon(v: Vec3): LonLat {
  const lat = Math.asin(Math.min(1, Math.max(-1, v.z))) / DEG;
  const lon = Math.atan2(v.y, v.x) / DEG;
  return { lat, lon };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function norm(v: Vec3): Vec3 {
  const n = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / n, y: v.y / n, z: v.z / n };
}

/** Points along the great circle 90° from the sub-solar point. That circle is the day/night line. */
export function terminatorPoints(subsolar: LonLat, count = 360): LonLat[] {
  const sun = latLonToVec(subsolar.lat, subsolar.lon);
  const ref = Math.abs(sun.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const east = norm(cross(ref, sun));
  const north = cross(sun, east);
  const points: LonLat[] = [];
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    points.push(
      vecToLatLon({
        x: east.x * c + north.x * s,
        y: east.y * c + north.y * s,
        z: east.z * c + north.z * s,
      }),
    );
  }
  return points;
}

/** Angular distance from the sub-solar point, in degrees. The terminator sits at 90. */
export function sunAngleDeg(lat: number, lon: number, subsolar: LonLat): number {
  const c = Math.min(1, Math.max(-1, separationCos(lat, lon, subsolar.lat, subsolar.lon)));
  return Math.acos(c) / DEG;
}
