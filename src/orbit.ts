import { wrap180, type GeoMoonState, type OrbitPath, type OrbitPoint } from './ephemeris';

function resize(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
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

function project(lon: number, lat: number, distKm: number, cx: number, cy: number, pxPerKm: number) {
  const lonR = (lon * Math.PI) / 180;
  const r = distKm * Math.cos((lat * Math.PI) / 180) * pxPerKm;
  return { x: cx + Math.cos(lonR) * r, y: cy - Math.sin(lonR) * r };
}

function nearest(samples: OrbitPoint[], lon: number): OrbitPoint {
  let best = samples[0];
  let bestD = 999;
  for (const s of samples) {
    const d = Math.abs(wrap180(s.lon - lon));
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

export function createOrbit(canvas: HTMLCanvasElement) {
  let path: OrbitPath | null = null;
  let geo: GeoMoonState | null = null;

  function draw(): void {
    if (!path || !geo) return;
    const box = resize(canvas);
    if (!box) return;
    const { ctx, w, h } = box;
    const cx = w / 2;
    const cy = h / 2 + 6;
    const pxPerKm = (Math.min(w, h) / 2 - 36) / 410000;

    ctx.strokeStyle = 'rgba(84, 108, 132, 0.55)';
    ctx.lineWidth = 1;
    const gridR = 384400 * pxPerKm;
    for (let i = 1; i <= 4; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, (i / 4) * gridR * 1.08, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let a = 0; a < 12; a++) {
      const ang = (a * Math.PI) / 6;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * gridR * 1.08, cy - Math.sin(ang) * gridR * 1.08);
      ctx.stroke();
    }

    ctx.font = '600 11px "Segoe UI", Helvetica, sans-serif';
    ctx.fillStyle = '#fcfcfc';
    ctx.textAlign = 'left';
    ctx.fillText('Ecliptic Plane', 8, 16);

    const aries = project(0, 0, 430000, cx, cy, pxPerKm);
    ctx.font = '15px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d7d7d7';
    ctx.fillText('♈', aries.x, aries.y);

    const strokeSamples = (width: number, color: string) => {
      ctx.beginPath();
      path!.samples.forEach((p, i) => {
        const s = project(p.lon, p.lat, p.distKm, cx, cy, pxPerKm);
        if (i === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      ctx.closePath();
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.lineJoin = 'round';
      ctx.stroke();
    };
    strokeSamples(18, '#305460');
    strokeSamples(11, '#549ca8');

    ctx.font = '600 12px "Segoe UI", Helvetica, sans-serif';
    ctx.fillStyle = '#8ec5cf';
    ctx.textAlign = 'center';
    ctx.fillText('Moon Orbit Plane', cx, cy - gridR * 0.62);

    const nodeLine = (lon: number) => {
      const s = project(lon, 0, 300000, cx, cy, pxPerKm);
      ctx.strokeStyle = 'rgba(120, 200, 248, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
    };
    nodeLine(path.ascendingLon);
    nodeLine(path.descendingLon);

    const placeLabel = (text: string, lon: number, dist: number, extra: number) => {
      const p = project(lon, 0, dist, cx, cy, pxPerKm);
      const dx = p.x - cx;
      const dy = p.y - cy;
      const len = Math.hypot(dx, dy) || 1;
      ctx.fillStyle = '#fcfcfc';
      ctx.font = '600 10px "Segoe UI", Helvetica, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = text.split('\n');
      lines.forEach((line, i) => {
        ctx.fillText(line, p.x + (dx / len) * extra, p.y + (dy / len) * extra + (i - (lines.length - 1) / 2) * 11);
      });
    };
    placeLabel('PERIGEE', path.perigee.lon, path.perigee.distKm, 22);
    placeLabel('APOGEE', path.apogee.lon, path.apogee.distKm, 22);
    const asc = nearest(path.samples, path.ascendingLon);
    const desc = nearest(path.samples, path.descendingLon);
    placeLabel('ASCENDING\nNODE', asc.lon, asc.distKm, 34);
    placeLabel('DESCENDING\nNODE', desc.lon, desc.distKm, 34);

    const sunAng = (path.sunLon * Math.PI) / 180;
    const sx = Math.cos(sunAng);
    const sy = -Math.sin(sunAng);
    ctx.strokeStyle = '#f8f090';
    ctx.fillStyle = '#f8f090';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + sx * 16, cy + sy * 16);
    ctx.lineTo(cx + sx * 48, cy + sy * 48);
    ctx.stroke();
    const ax = cx + sx * 48;
    const ay = cy + sy * 48;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax - sx * 7 - sy * 3.5, ay - sy * 7 + sx * 3.5);
    ctx.lineTo(ax - sx * 7 + sy * 3.5, ay - sy * 7 - sx * 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + sx * 30, cy + sy * 30, 4.2, 0, Math.PI * 2);
    ctx.fill();

    const earth = ctx.createRadialGradient(cx - 4, cy - 4, 1, cx, cy, 12);
    earth.addColorStop(0, '#c5e2ff');
    earth.addColorStop(0.42, '#60a0e0');
    earth.addColorStop(1, '#4070a0');
    ctx.fillStyle = earth;
    ctx.beginPath();
    ctx.arc(cx, cy, 11, 0, Math.PI * 2);
    ctx.fill();

    const moon = project(path.moon.lon, path.moon.lat, path.moon.distKm, cx, cy, pxPerKm);
    const mr = 7;
    ctx.save();
    ctx.beginPath();
    ctx.arc(moon.x, moon.y, mr, 0, Math.PI * 2);
    ctx.clip();
    const grd = ctx.createLinearGradient(moon.x - sx * mr, moon.y - sy * mr, moon.x + sx * mr, moon.y + sy * mr);
    grd.addColorStop(0, '#141820');
    grd.addColorStop(0.42, '#1a2030');
    grd.addColorStop(0.58, '#e6decc');
    grd.addColorStop(1, '#f4f0e4');
    ctx.fillStyle = grd;
    ctx.fillRect(moon.x - mr, moon.y - mr, mr * 2, mr * 2);
    ctx.restore();
    ctx.strokeStyle = '#9aa0a8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(moon.x, moon.y, mr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.textBaseline = 'alphabetic';
  }

  return {
    set(next: OrbitPath, state: GeoMoonState) {
      path = next;
      geo = state;
      draw();
    },
    redraw: draw,
  };
}
