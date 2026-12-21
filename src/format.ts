const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function sexagesimal(abs: number): { a: number; m: number; s: number } {
  let a = Math.floor(abs);
  let mf = (abs - a) * 60;
  let m = Math.floor(mf);
  let s = Math.round((mf - m) * 60);
  if (s === 60) {
    s = 0;
    m += 1;
  }
  if (m === 60) {
    m = 0;
    a += 1;
  }
  return { a, m, s };
}

export function timeZoneAbbrev(date: Date): string {
  return (
    new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' })
      .formatToParts(date)
      .find((part) => part.type === 'timeZoneName')?.value ?? ''
  );
}

export function formatLocalClock(date: Date): string {
  const d = date.getDate();
  const mon = MONTHS[date.getMonth()];
  const y = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  const zone = timeZoneAbbrev(date);
  return `${d} ${mon} ${y} ${hh}:${mm}:${ss}${zone ? ` ${zone}` : ''}`;
}

export function formatUT(date: Date, withSeconds = true): string {
  const d = date.getUTCDate();
  const mon = MONTHS[date.getUTCMonth()];
  const y = date.getUTCFullYear();
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  if (!withSeconds) return `${d} ${mon} ${y} ${hh}:${mm} UT`;
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${d} ${mon} ${y} ${hh}:${mm}:${ss} UT`;
}

export function formatUTShort(date: Date): string {
  const d = date.getUTCDate();
  const mon = MONTHS[date.getUTCMonth()];
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  return `${d} ${mon}  ${hh}:${mm} UT`;
}

/** Eclipse local time. The year is always present: `26 Jan 2028 09:15 EST`. */
export function formatEclipseLocal(date: Date): string {
  const d = date.getDate();
  const mon = MONTHS[date.getMonth()];
  const y = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const zone = timeZoneAbbrev(date);
  return `${d} ${mon} ${y} ${hh}:${mm}${zone ? ` ${zone}` : ''}`;
}

/** Eclipse Universal Time. The year is always present: `26 Jan 2028 14:15 UT`. */
export function formatEclipseUT(date: Date): string {
  const d = date.getUTCDate();
  const mon = MONTHS[date.getUTCMonth()];
  const y = date.getUTCFullYear();
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  return `${d} ${mon} ${y} ${hh}:${mm} UT`;
}

export function formatLocal(date: Date): string {
  const d = date.getDate();
  const mon = MONTHS[date.getMonth()];
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const zone = timeZoneAbbrev(date);
  return `${d} ${mon}  ${hh}:${mm}${zone ? ` ${zone}` : ''}`;
}

export function formatRA(hours: number): string {
  let h = ((hours % 24) + 24) % 24;
  const p = sexagesimal(h);
  if (p.a === 24) p.a = 0;
  return `${p.a}h ${String(p.m).padStart(2, '0')}m ${String(p.s).padStart(2, '0')}s`;
}

export function formatDec(deg: number): string {
  const sign = deg >= 0 ? 'N' : 'S';
  const p = sexagesimal(Math.abs(deg));
  return `${p.a}° ${String(p.m).padStart(2, '0')}' ${String(p.s).padStart(2, '0')}"${sign}`;
}

export function formatLatLon(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(3)}°${ns}  ${Math.abs(lon).toFixed(3)}°${ew}`;
}

export function formatAge(days: number): string {
  const total = Math.round(Math.abs(days) * 1440);
  const d = Math.floor(total / 1440);
  const h = Math.floor((total % 1440) / 60);
  const m = total % 60;
  return `${d}d ${h}h ${String(m).padStart(2, '0')}m`;
}

export function formatAltitude(deg: number): string {
  const abs = Math.abs(deg).toFixed(1);
  return deg >= 0 ? `+${abs}°  up` : `−${abs}°  below horizon`;
}

export function formatAzimuth(deg: number, compassName: string): string {
  const a = ((deg % 360) + 360) % 360;
  return `${a.toFixed(0)}°  ${compassName}`;
}

export function formatOffset(ms: number): string {
  const sign = ms >= 0 ? '+' : '−';
  const hours = Math.round(Math.abs(ms) / 3600000);
  if (hours === 0) return 'now';
  const d = Math.floor(hours / 24);
  const h = hours % 24;
  if (d === 0) return `${sign}${h}h`;
  return `${sign}${d}d ${h}h`;
}
