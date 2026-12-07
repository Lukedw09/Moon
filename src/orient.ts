import * as THREE from 'three';

const Q_LON = new THREE.Quaternion();
const Q_LAT = new THREE.Quaternion();
const Q_HOME = new THREE.Quaternion();
const Q_PA = new THREE.Quaternion();
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

// IAU body axes in the view: +X (lon 0) toward the camera, +Y (east) to screen right, +Z (north) up.
const HOME = new THREE.Matrix4().makeBasis(
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(0, 1, 0),
);
Q_HOME.setFromRotationMatrix(HOME);

/**
 * Orient the Moon so the sub-Earth point faces the camera and lunar north
 * sits at the given celestial position angle.
 * Position angle grows from celestial north toward celestial east.
 * In this north-up view, celestial east is screen left, so positive angle
 * spins the pole counterclockwise. 343° therefore tips the pole a little to the right.
 */
export function orientationQuaternion(
  target: THREE.Quaternion,
  subLatDeg: number,
  subLonDeg: number,
  positionAngleDeg: number,
): THREE.Quaternion {
  Q_LON.setFromAxisAngle(AXIS_Z, -THREE.MathUtils.degToRad(subLonDeg));
  Q_LAT.setFromAxisAngle(AXIS_Y, THREE.MathUtils.degToRad(subLatDeg));
  Q_PA.setFromAxisAngle(AXIS_Z, THREE.MathUtils.degToRad(positionAngleDeg));
  return target.copy(Q_PA).multiply(Q_HOME).multiply(Q_LAT).multiply(Q_LON);
}

/** Unit vector in the IAU body frame: +X lon 0, +Y east, +Z north. */
export function bodyVector(latDeg: number, lonDeg: number, target?: THREE.Vector3): THREE.Vector3 {
  const lat = THREE.MathUtils.degToRad(latDeg);
  const lon = THREE.MathUtils.degToRad(lonDeg);
  const cl = Math.cos(lat);
  const out = target ?? new THREE.Vector3();
  return out.set(cl * Math.cos(lon), cl * Math.sin(lon), Math.sin(lat));
}
