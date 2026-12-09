import { leaderLine, popupCopy, type Box } from './callout';
import type { GeoMoonState, LocalMoon, Place, QuarterEvent } from './ephemeris';
import {
  formatAge,
  formatAltitude,
  formatAzimuth,
  formatDec,
  formatLatLon,
  formatLocal,
  formatLocalClock,
  formatRA,
  formatUT,
  formatUTShort,
} from './format';

interface Row {
  id: string;
  label: string;
  text: (geo: GeoMoonState, local: LocalMoon, quarters: QuarterEvent[]) => string;
}

const ROWS: Row[] = [
  { id: 'time', label: 'Time', text: (g) => formatLocalClock(g.date) },
  { id: 'phase', label: 'Phase', text: (g) => g.phaseName },
  { id: 'illumination', label: 'Illumination', text: (g) => `${g.phasePercent.toFixed(1)}%` },
  { id: 'age', label: 'Age', text: (g) => formatAge(g.ageDays) },
  { id: 'altitude', label: 'Altitude', text: (_g, l) => formatAltitude(l.altitudeDeg) },
  { id: 'azimuth', label: 'Azimuth', text: (_g, l) => formatAzimuth(l.azimuthDeg, l.compass) },
  { id: 'moonrise', label: 'Moonrise', text: (_g, l) => (l.moonrise ? formatLocal(l.moonrise) : 'None in the next two weeks') },
  { id: 'transit', label: 'Transit', text: (_g, l) => (l.transit ? formatLocal(l.transit) : '—') },
  { id: 'moonset', label: 'Moonset', text: (_g, l) => (l.moonset ? formatLocal(l.moonset) : 'None in the next two weeks') },
  { id: 'diameter', label: 'Diameter', text: (g) => `${g.diameterArcsec.toFixed(1)} arcseconds` },
  {
    id: 'distance',
    label: 'Distance',
    text: (g) => `${Math.round(g.distanceKm)} km  (${g.distanceEarths.toFixed(2)} Earths)`,
  },
  { id: 'j2000', label: 'J2000 position', text: (g) => `${formatRA(g.raHours)},  ${formatDec(g.decDeg)}` },
  { id: 'subsolar', label: 'Sub-solar point', text: (g) => formatLatLon(g.subsolar.lat, g.subsolar.lon) },
  { id: 'subearth', label: 'Sub-Earth / libration', text: (g) => formatLatLon(g.subearth.lat, g.subearth.lon) },
  { id: 'pole', label: 'Pole position angle', text: (g) => `${(((g.positionAngleDeg % 360) + 360) % 360).toFixed(3)}°` },
];

export function readoutValue(id: string, geo: GeoMoonState, local: LocalMoon, quarters: QuarterEvent[]): string {
  if (id === 'next') return quarters.map((quarter) => quarter.name).join(' · ');
  const row = ROWS.find((item) => item.id === id);
  if (!row) return '';
  if (id === 'time') return formatLocalClock(geo.date);
  return row.text(geo, local, quarters);
}

function boxOf(el: Element): Box {
  const rect = el.getBoundingClientRect();
  return { x: rect.left, y: rect.top, w: rect.width, h: rect.height };
}

export function createReadout(root: HTMLElement, placeLabel: () => string) {
  const buttons = new Map<string, HTMLButtonElement>();
  for (const row of ROWS) {
    const wrap = document.createElement('div');
    wrap.className = 'row';
    const label = document.createElement('div');
    label.className = 'k';
    label.textContent = row.label;
    if (row.id === 'altitude') label.id = 'alt-label';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'v';
    button.dataset.id = row.id;
    wrap.append(label, button);
    root.append(wrap);
    buttons.set(row.id, button);
  }
  const quarterWrap = document.createElement('div');
  quarterWrap.className = 'row';
  const quarterK = document.createElement('div');
  quarterK.className = 'k';
  quarterK.textContent = 'Next phases';
  const quarterBtn = document.createElement('button');
  quarterBtn.type = 'button';
  quarterBtn.className = 'v quarters';
  quarterBtn.dataset.id = 'next';
  quarterWrap.append(quarterK, quarterBtn);
  root.append(quarterWrap);

  const dialog = document.getElementById('explain') as HTMLDialogElement;
  const kicker = document.getElementById('explain-kicker') as HTMLElement;
  const title = document.getElementById('explain-title') as HTMLElement;
  const body = document.getElementById('explain-body') as HTMLElement;
  const leader = document.querySelector('#explain-leader') as unknown as SVGSVGElement;
  let openId: string | null = null;
  let anchor: HTMLElement | null = null;
  const compactQuery = window.matchMedia('(max-width: 860px)');

  function paintLeader(): void {
    leader.replaceChildren();
    if (!dialog.open || !anchor) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    leader.setAttribute('viewBox', `0 0 ${width} ${height}`);
    leader.setAttribute('width', String(width));
    leader.setAttribute('height', String(height));
    const stage = document.getElementById('stage');
    const line = leaderLine(boxOf(anchor), boxOf(dialog), {
      compact: compactQuery.matches,
      blocked: stage ? boxOf(stage) : null,
    });
    if (!line) return;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    path.setAttribute('x1', String(line.x1));
    path.setAttribute('y1', String(line.y1));
    path.setAttribute('x2', String(line.x2));
    path.setAttribute('y2', String(line.y2));
    leader.append(path);
  }

  function showExplain(id: string, value: string, source: HTMLElement): void {
    openId = id;
    anchor = source;
    const copy = popupCopy(id, value, placeLabel());
    kicker.textContent = copy.subtitle;
    title.textContent = copy.title;
    body.textContent = copy.body;
    if (!dialog.open) dialog.showModal();
    paintLeader();
    requestAnimationFrame(() => paintLeader());
  }

  root.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest('button');
    if (!target || !root.contains(target)) return;
    const id = target.dataset.id;
    if (!id) return;
    const value = target.dataset.value ?? target.textContent ?? '';
    showExplain(id, value, target);
  });
  dialog.addEventListener('close', () => {
    openId = null;
    anchor = null;
    leader.replaceChildren();
  });
  window.addEventListener('resize', () => paintLeader());

  const altLabelEl = root.querySelector('#alt-label') as HTMLElement;

  function showWhen(button: HTMLButtonElement, localLine: string, utLine: string | null, label: string) {
    button.replaceChildren();
    const localEl = document.createElement('span');
    localEl.className = 'local';
    localEl.textContent = localLine;
    button.append(localEl);
    if (utLine) {
      const utEl = document.createElement('span');
      utEl.className = 'ut';
      utEl.textContent = utLine;
      button.append(utEl);
    }
    button.setAttribute('aria-label', `${label}: ${localLine}${utLine ? `, ${utLine}` : ''}. Explain`);
  }

  function remember(button: HTMLButtonElement, value: string): void {
    button.dataset.value = value;
  }

  return {
    update(geo: GeoMoonState, local: LocalMoon, quarters: QuarterEvent[], place: Place) {
      altLabelEl.textContent = `Altitude · ${place.label}`;
      for (const row of ROWS) {
        const button = buttons.get(row.id);
        if (!button) continue;
        if (row.id === 'time') {
          const value = formatLocalClock(geo.date);
          showWhen(button, value, formatUT(geo.date), row.label);
          remember(button, value);
          continue;
        }
        const when =
          row.id === 'moonrise' ? local.moonrise : row.id === 'transit' ? local.transit : row.id === 'moonset' ? local.moonset : undefined;
        if (when !== undefined) {
          const value = when ? formatLocal(when) : row.text(geo, local, quarters);
          showWhen(button, value, when ? formatUTShort(when) : null, row.label);
          remember(button, value);
          continue;
        }
        const value = row.text(geo, local, quarters);
        button.textContent = value;
        remember(button, value);
        button.setAttribute('aria-label', `${row.label}: ${value}. Explain`);
      }
      quarterBtn.replaceChildren();
      for (const quarter of quarters) {
        const block = document.createElement('span');
        block.className = 'when';
        const name = document.createElement('span');
        name.className = 'quarter-name';
        name.textContent = quarter.name;
        const when = document.createElement('span');
        when.className = 'quarter-when';
        when.textContent = formatLocal(quarter.time);
        const ut = document.createElement('span');
        ut.className = 'ut';
        ut.textContent = formatUTShort(quarter.time);
        block.append(name, when, ut);
        quarterBtn.append(block);
      }
      const nextValue = readoutValue('next', geo, local, quarters);
      remember(quarterBtn, nextValue);
      quarterBtn.setAttribute(
        'aria-label',
        `Upcoming phases. ${quarters.map((q) => `${q.name} ${formatLocal(q.time)}, ${formatUTShort(q.time)}`).join('. ')}. Explain`,
      );
      if (dialog.open && openId) {
        const value = openId === 'next' ? nextValue : (buttons.get(openId)?.dataset.value ?? quarterBtn.dataset.value ?? '');
        const copy = popupCopy(openId, value, placeLabel());
        kicker.textContent = copy.subtitle;
        title.textContent = copy.title;
        paintLeader();
      }
    },
  };
}
