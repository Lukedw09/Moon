/** Earth-view phase icon. phaseAngleDeg is 0 at full moon and 180 at new moon. */
export function paintPhase(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  phaseAngleDeg: number,
  waxing: boolean,
): void {
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const r = Math.min(w, h) / 2 - 0.35;
  const psi = (phaseAngleDeg * Math.PI) / 180;
  const sx = Math.sin(psi) * (waxing ? 1 : -1);
  const sz = Math.cos(psi);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x - cx) / r;
      const dy = (cy - y) / r;
      const i = (y * w + x) * 4;
      const rr = dx * dx + dy * dy;
      if (rr > 1) {
        data[i + 3] = 0;
        continue;
      }
      const nz = Math.sqrt(1 - rr);
      const light = dx * sx + nz * sz;
      const t = Math.min(1, Math.max(0, (light + 0.05) / 0.14));
      const edge = rr > 0.84 ? Math.min(1, (1 - rr) / 0.16) : 1;
      data[i] = 14 + t * (236 - 14);
      data[i + 1] = 18 + t * (228 - 18);
      data[i + 2] = 32 + t * (214 - 32);
      data[i + 3] = Math.round(255 * edge);
    }
  }
  ctx.putImageData(img, 0, 0);
}
