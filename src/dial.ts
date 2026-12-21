import * as THREE from 'three';
import type { GeoMoonState } from './ephemeris';
import { bodyVector } from './orient';

function fitOverlay(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w < 2 || h < 2) return null;
  const W = Math.round(w * dpr);
  const H = Math.round(h * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

export function createDial(glCanvas: HTMLCanvasElement, overlay: HTMLCanvasElement, source: THREE.Mesh) {
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 30);
  // Same material as the main Moon, including the feathered umbral shader.
  const moon = source.clone();
  scene.add(moon);
  const tmp = new THREE.Vector3();
  let state: GeoMoonState | null = null;

  function resize(): void {
    const w = glCanvas.clientWidth;
    const h = glCanvas.clientHeight;
    if (w < 2 || h < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const half = THREE.MathUtils.degToRad(camera.fov / 2) * 0.58;
    camera.position.set(0, 0, 1 / Math.tan(half));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }

  function screenOf(v: THREE.Vector3, w: number, h: number): { x: number; y: number } {
    tmp.copy(v).project(camera);
    return { x: (tmp.x * 0.5 + 0.5) * w, y: (-tmp.y * 0.5 + 0.5) * h };
  }

  function drawOverlay(): void {
    if (!state) return;
    const geo = state;
    const box = fitOverlay(overlay);
    if (!box) return;
    const { ctx, w, h } = box;
    camera.updateMatrixWorld();
    const center = screenOf(new THREE.Vector3(0, 0, 0), w, h);
    const rim = screenOf(new THREE.Vector3(moon.scale.x, 0, 0), w, h);
    const moonR = Math.hypot(rim.x - center.x, rim.y - center.y);
    const cx = center.x;
    const cy = center.y;
    const ring = moonR + 16;

    ctx.fillStyle = '#0c1830';
    ctx.beginPath();
    ctx.arc(cx, cy, moonR + 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1, moonR - 0.5), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    ctx.strokeStyle = '#546c84';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, ring, 0, Math.PI * 2);
    ctx.stroke();

    for (let d = 0; d < 360; d += 10) {
      const a = (d * Math.PI) / 180;
      const inner = d % 30 === 0 ? ring - 7 : ring - 3;
      const outer = ring + 6;
      ctx.strokeStyle = d % 30 === 0 ? '#d5dde6' : '#8ea0b0';
      ctx.lineWidth = d % 30 === 0 ? 1.4 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(a) * inner, cy - Math.cos(a) * inner);
      ctx.lineTo(cx + Math.sin(a) * outer, cy - Math.cos(a) * outer);
      ctx.stroke();
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, moonR, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(120, 200, 248, 0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - moonR, cy);
    ctx.lineTo(cx + moonR, cy);
    ctx.moveTo(cx, cy - moonR);
    ctx.lineTo(cx, cy + moonR);
    ctx.stroke();

    const trace = (lats: number[], lons: number[]) => {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < lats.length; i++) {
        const v = bodyVector(lats[i], lons[i]);
        v.applyQuaternion(moon.quaternion);
        if (v.z <= 0.03) {
          started = false;
          continue;
        }
        v.multiplyScalar(moon.scale.x);
        const p = screenOf(v, w, h);
        if (!started) {
          ctx.moveTo(p.x, p.y);
          started = true;
        } else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    };
    ctx.strokeStyle = 'rgba(120, 200, 248, 0.7)';
    const eqLat: number[] = [];
    const eqLon: number[] = [];
    for (let lon = -180; lon <= 180; lon += 4) {
      eqLat.push(0);
      eqLon.push(lon);
    }
    trace(eqLat, eqLon);
    const merLat: number[] = [];
    const merLon: number[] = [];
    for (let lat = -80; lat <= 80; lat += 4) {
      merLat.push(lat);
      merLon.push(geo.subearth.lon);
    }
    trace(merLat, merLon);
    ctx.restore();

    const pa = (geo.positionAngleDeg * Math.PI) / 180;
    ctx.strokeStyle = '#a070f8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - Math.sin(pa) * (moonR + 1), cy - Math.cos(pa) * (moonR + 1));
    ctx.lineTo(cx - Math.sin(pa) * (ring + 8), cy - Math.cos(pa) * (ring + 8));
    ctx.stroke();

    ctx.fillStyle = '#78c8f8';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();

    const sun = bodyVector(geo.subsolar.lat, geo.subsolar.lon);
    sun.applyQuaternion(moon.quaternion);
    let sx: number;
    let sy: number;
    if (sun.z > 0.04) {
      sun.multiplyScalar(moon.scale.x);
      const p = screenOf(sun, w, h);
      sx = p.x;
      sy = p.y;
    } else {
      const hlen = Math.hypot(sun.x, sun.y) || 1;
      sx = cx + (sun.x / hlen) * (moonR - 3);
      sy = cy - (sun.y / hlen) * (moonR - 3);
    }
    ctx.fillStyle = '#f8f090';
    ctx.beginPath();
    ctx.arc(sx, sy, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }

  function render(): void {
    if (glCanvas.clientWidth < 2) return;
    renderer.render(scene, camera);
    drawOverlay();
  }

  resize();
  return {
    resize,
    render,
    sync(geo: GeoMoonState) {
      state = geo;
      moon.quaternion.copy(source.quaternion);
      moon.scale.copy(source.scale);
    },
    visible: () => glCanvas.clientWidth > 2 && glCanvas.clientHeight > 2,
  };
}
