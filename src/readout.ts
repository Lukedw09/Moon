import type { GeoMoonState, LocalMoon, Place, QuarterEvent } from './ephemeris';
import { explanation } from './explain';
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
  const title = document.getElementById('explain-title') as HTMLElement;
  const body = document.getElementById('explain-body') as HTMLElement;
  root.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest('button');
    if (!target || !root.contains(target)) return;
    const id = target.dataset.id;
    if (!id) return;
    const text = explanation(id, placeLabel());
    title.textContent = text.title;
    body.textContent = text.body;
    dialog.showModal();
  });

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

  return {
    update(geo: GeoMoonState, local: LocalMoon, quarters: QuarterEvent[], place: Place) {
      altLabelEl.textContent = `Altitude · ${place.label}`;
      for (const row of ROWS) {
        const button = buttons.get(row.id);
        if (!button) continue;
        if (row.id === 'time') {
          showWhen(button, formatLocalClock(geo.date), formatUT(geo.date), row.label);
          continue;
        }
        const when =
          row.id === 'moonrise' ? local.moonrise : row.id === 'transit' ? local.transit : row.id === 'moonset' ? local.moonset : undefined;
        if (when !== undefined) {
          showWhen(button, when ? formatLocal(when) : row.text(geo, local, quarters), when ? formatUTShort(when) : null, row.label);
          continue;
        }
        const value = row.text(geo, local, quarters);
        button.textContent = value;
        button.setAttribute('aria-label', `${row.label}: ${value}. Explain`);
      }
      quarterBtn.replaceChildren();
      for (const quarter of quarters) {
        const block = document.createElement('span');
        block.className = 'when';
        const name = document.createElement('span');
        name.className = 'local';
        name.textContent = `${quarter.name}   ${formatLocal(quarter.time)}`;
        const ut = document.createElement('span');
        ut.className = 'ut';
        ut.textContent = formatUTShort(quarter.time);
        block.append(name, ut);
        quarterBtn.append(block);
      }
      quarterBtn.setAttribute(
        'aria-label',
        `Upcoming phases. ${quarters.map((q) => `${q.name} ${formatLocal(q.time)}, ${formatUTShort(q.time)}`).join('. ')}. Explain`,
      );
    },
  };
}
