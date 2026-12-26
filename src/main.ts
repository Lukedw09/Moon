import './style.css';
import { mountNav } from './nav';
import { createDial } from './dial';
import {
  eclipseListing,
  lunarEclipseAt,
  nextLunarEclipse,
  nextSolarEclipse,
  solarEclipseAt,
  solarEclipseUnderway,
  type EclipseListing,
  type LunarEclipseState,
  type SolarEclipseState,
  type UpcomingLunarEclipse,
  type UpcomingSolarEclipse,
} from './eclipse';
import {
  LOS_ANGELES,
  geocentricMoon,
  localCircumstances,
  orbitPath,
  upcomingQuarters,
  type GeoMoonState,
  type LocalMoon,
  type OrbitPath,
  type Place,
  type QuarterEvent,
} from './ephemeris';
import { createFavicon, type FaviconEclipse } from './favicon';
import { formatLocalClock, formatOffset } from './format';
import { mountLocationPicker } from './location-picker';
import { readStoredPlace, writeStoredPlace } from './place';
import { advanceSimTime, playbackLabel, DEFAULT_PLAYBACK_RATE } from './playback';
import { createLabels } from './labels';
import { createOrbit, orbitTrackStale } from './orbit';
import { paintPhase } from './phase-disk';
import { createReadout } from './readout';
import { createScene } from './scene';
import { createSunSky, moonDiskFromCanvas } from './sun-sky';
import {
  observerParallacticAngleDeg,
  orientScreenOffset,
  readStoredView,
  viewOrientation,
  writeStoredView,
  type ViewPreset,
} from './view';
import { mountViewMenu } from './view-menu';

mountNav({ page: 'phase', root: './' });

const canvas = document.querySelector('#moon') as HTMLCanvasElement;
const skyCanvas = document.querySelector('#sky') as HTMLCanvasElement;
const labelLayer = document.querySelector('#labels') as HTMLElement;
const orbitCanvas = document.querySelector('#orbit-canvas') as HTMLCanvasElement;
const dialGl = document.querySelector('#dial-gl') as HTMLCanvasElement;
const dial2d = document.querySelector('#dial-2d') as HTMLCanvasElement;
const readoutEl = document.querySelector('#readout') as HTMLElement;
const slider = document.querySelector('#scrub') as HTMLInputElement;
const liveFlag = document.querySelector('#live-flag') as HTMLElement;
const offsetLabel = document.querySelector('#offset-label') as HTMLElement;
const locLabel = document.querySelector('#loc-label') as HTMLElement;
const locNote = document.querySelector('#loc-note') as HTMLElement;
const locChange = document.querySelector('#loc-change') as HTMLButtonElement;
const locPicker = document.querySelector('#loc-picker') as HTMLElement;
const viewBtn = document.querySelector('#view-btn') as HTMLButtonElement;
const viewValue = document.querySelector('#view-value') as HTMLElement;
const viewMenu = document.querySelector('#view-menu') as HTMLElement;
const statusEl = document.querySelector('#status') as HTMLElement;
const eclipseBadge = document.querySelector('#eclipse-badge') as HTMLElement;
const distMoon = document.querySelector('#dist-moon') as HTMLCanvasElement;
const distRoot = document.querySelector('#distance') as HTMLElement;
const ticks = document.querySelector('#dist-ticks') as HTMLElement;

const MAX_EARTHS = 34;
for (const ed of [28, 30, 32]) {
  const tick = document.createElement('div');
  tick.className = 'tick';
  tick.style.left = `${(ed / MAX_EARTHS) * 100}%`;
  const span = document.createElement('span');
  span.textContent = String(ed);
  tick.append(span);
  ticks.append(tick);
}
const distCtx = distMoon.getContext('2d')!;

const playBtn = document.querySelector('#play') as HTMLButtonElement;
const reverseBtn = document.querySelector('#reverse') as HTMLButtonElement;
const speedButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-rate]')];

let place: Place = LOS_ANGELES;
let viewPreset: ViewPreset = readStoredView(localStorage);
let live = true;
let pinned: Date | null = null;
let playing = false;
let reverse = false;
let playbackRate = DEFAULT_PLAYBACK_RATE;
let simMs = Date.now();
let lastTick = 0;
const TEXT_MS = 100;

function currentDate(): Date {
  return live || !pinned ? new Date() : pinned;
}

function setPinned(date: Date): void {
  live = false;
  pinned = date;
  simMs = date.getTime();
}

function stopPlayback(): void {
  playing = false;
  playBtn.textContent = 'Play';
  playBtn.setAttribute('aria-pressed', 'false');
  playBtn.setAttribute('aria-label', 'Play time lapse');
}

function goLive(): void {
  stopPlayback();
  reverse = false;
  reverseBtn.setAttribute('aria-pressed', 'false');
  live = true;
  pinned = null;
  slider.value = '0';
}

function renderStatus(date: Date): void {
  liveFlag.classList.toggle('on', live && !playing);
  liveFlag.classList.toggle('ff', playing);
  if (playing) {
    liveFlag.textContent = playbackLabel(playbackRate, reverse);
    offsetLabel.textContent = formatLocalClock(date);
    return;
  }
  liveFlag.textContent = live ? 'Live' : 'Paused';
  offsetLabel.textContent = formatOffset(date.getTime() - Date.now());
}

function syncSlider(): void {
  const hours = (currentDate().getTime() - Date.now()) / 3600000;
  const lim = Math.max(8784, Math.ceil(Math.abs(hours)) + 24);
  slider.min = String(-lim);
  slider.max = String(lim);
  if (document.activeElement !== slider) slider.value = String(Math.round(hours));
}

const queryTime = new URLSearchParams(location.search).get('t');
if (queryTime) {
  const parsed = new Date(queryTime);
  if (!Number.isNaN(parsed.getTime())) setPinned(parsed);
}

let dirty = true;
let lastSolar: SolarEclipseState | null = null;
const scene = createScene(canvas, (level) => {
  document.body.dataset.texture = level;
  statusEl.hidden = true;
  dirty = true;
});
const sky = createSunSky(skyCanvas);
const labels = createLabels(labelLayer, (lat, lon) => scene.project(lat, lon));
const orbit = createOrbit(orbitCanvas);
const dial = createDial(dialGl, dial2d, scene.mesh());
const readout = createReadout(readoutEl, () => place.label, jumpTo);

function faviconEclipse(lunar: LunarEclipseState, solar: SolarEclipseState): FaviconEclipse {
  if (solar.kind !== 'none') {
    return {
      mode: 'solar',
      depth: solar.obscuration,
      sunX: solar.sunX,
      sunY: solar.sunY,
      ratio: solar.radiusRatio,
    };
  }
  if (lunar.kind === 'total') return { mode: 'lunar', depth: 1 };
  if (lunar.kind === 'partial') return { mode: 'lunar', depth: Math.min(1, 0.35 + 0.65 * Math.max(0, lunar.umbralMagnitude)) };
  if (lunar.kind === 'penumbral') return { mode: 'lunar', depth: Math.min(0.28, 0.22 * Math.max(0, lunar.penumbralMagnitude)) };
  return { mode: 'none', depth: 0 };
}

const favicon = createFavicon({
  live: () => live && !playing,
  phase: () => {
    const date = currentDate();
    const geo = geocentricMoon(date);
    let eclipse: FaviconEclipse = { mode: 'none', depth: 0 };
    try {
      eclipse = faviconEclipse(lunarEclipseAt(date, place), solarEclipseAt(date, place));
    } catch (err) {
      console.error(err);
    }
    return { phaseAngleDeg: geo.phaseAngleDeg, waxing: geo.waxing, eclipse };
  },
});

let orbitData: OrbitPath | null = null;
let slowAt = 0;
let slowKey = '';
let local: LocalMoon | null = null;
let quarters: QuarterEvent[] = [];
let nextLunar: UpcomingLunarEclipse | null = null;
let nextSolar: UpcomingSolarEclipse | null = null;
let viewUpPaDeg = 0;
let viewMirror = false;

function applyView(date: Date): void {
  let parallactic = 0;
  try {
    parallactic = observerParallacticAngleDeg(date, place);
  } catch (err) {
    console.error(err);
  }
  const orientation = viewOrientation(viewPreset, parallactic);
  viewUpPaDeg = orientation.upPaDeg;
  viewMirror = orientation.mirror;
  scene.setView(viewUpPaDeg, viewMirror);
}

function orientedSolar(solar: SolarEclipseState | null): SolarEclipseState | null {
  if (!solar) return null;
  const offset = orientScreenOffset(solar.sunX, solar.sunY, viewUpPaDeg, viewMirror);
  return { ...solar, sunX: offset.x, sunY: offset.y };
}

function refresh(now = performance.now(), forceText = false): void {
  const date = currentDate();
  let geo: GeoMoonState;
  try {
    geo = geocentricMoon(date);
  } catch (err) {
    console.error(err);
    return;
  }
  let lunar: LunarEclipseState | null = null;
  let solar: SolarEclipseState | null = null;
  try {
    lunar = lunarEclipseAt(date, place);
    solar = solarEclipseAt(date, place);
  } catch (err) {
    console.error(err);
  }
  favicon.sync(geo.phaseAngleDeg, geo.waxing, lunar && solar ? faviconEclipse(lunar, solar) : { mode: 'none', depth: 0 });
  applyView(date);
  scene.update(geo, lunar && solar ? { lunar, solar } : undefined);
  lastSolar = solar;
  sky.update(orientedSolar(lastSolar), moonDiskFromCanvas(canvas, scene.diskRadius()));
  const wantText = forceText || !playing || now - lastTick >= TEXT_MS;
  if (wantText) {
    const key = `${place.label}:${place.latitude.toFixed(3)}:${place.longitude.toFixed(3)}:${Math.round(date.getTime() / 60000)}`;
    if (!local || key !== slowKey || now - slowAt > TEXT_MS) {
      try {
        local = localCircumstances(date, place);
        quarters = upcomingQuarters(date);
        nextLunar = nextLunarEclipse(date, place);
        nextSolar = nextSolarEclipse(date, place);
      } catch (err) {
        console.error(err);
        local = {
          altitudeDeg: 0,
          azimuthDeg: 0,
          compass: '—',
          moonrise: null,
          moonset: null,
          transit: null,
        };
      }
      slowKey = key;
      slowAt = now;
    }
    lastTick = now;
  }
  if (orbitTrackStale(orbitData ? orbitData.centerMs : null, date.getTime())) {
    orbitData = orbitPath(date);
  } else if (orbitData) {
    orbitData.moon = { lon: geo.eclipticLonDeg, lat: geo.eclipticLatDeg, distKm: geo.distanceKm };
    orbitData.sunLon = geo.sunEclipticLonDeg;
  }
  if (!orbitData) return;
  orbit.set(orbitData, geo, place);
  dial.sync(geo);
  labels.update(geo, { conceal: solar ? solarEclipseUnderway(solar.kind) : false });
  const t = Math.min(1, Math.max(0, geo.distanceEarths / MAX_EARTHS));
  distMoon.style.left = `${t * 100}%`;
  paintPhase(distCtx, distMoon.width, distMoon.height, geo.phaseAngleDeg, geo.waxing);
  if (wantText && local) {
    const listing: EclipseListing | null =
      lunar && solar && nextLunar && nextSolar ? eclipseListing(lunar, solar, nextLunar, nextSolar, place) : null;
    readout.update(geo, local, quarters, place, listing);
    if (listing?.live) {
      eclipseBadge.hidden = false;
      eclipseBadge.textContent = listing.live;
      eclipseBadge.classList.toggle('solar', listing.liveKind === 'solar');
      eclipseBadge.classList.toggle('lunar', listing.liveKind === 'lunar');
    } else {
      eclipseBadge.hidden = true;
      eclipseBadge.textContent = '';
    }
    canvas.setAttribute(
      'aria-label',
      listing?.live ? listing.live : 'The Moon as it looks from Earth right now',
    );
    renderStatus(date);
    locLabel.textContent = place.label;
    syncSlider();
    distRoot.setAttribute(
      'aria-label',
      `Earth to Moon distance ${Math.round(geo.distanceKm)} kilometers, ${geo.distanceEarths.toFixed(2)} Earth diameters`,
    );
  }
  document.body.dataset.ready = '1';
  dirty = true;
}

function adoptPlace(next: Place, note: string): void {
  place = {
    latitude: next.latitude,
    longitude: next.longitude,
    heightMeters: next.heightMeters,
    label: next.label,
  };
  writeStoredPlace(localStorage, place);
  locLabel.textContent = place.label;
  locNote.textContent = note;
  slowKey = '';
  refresh(performance.now(), true);
}

function requestLocation(announce: boolean): void {
  if (!navigator.geolocation) {
    if (announce) locNote.textContent = 'Location is unavailable, so this place stays on the device.';
    else {
      place = LOS_ANGELES;
      locLabel.textContent = place.label;
      locNote.textContent = 'Location stays on this device.';
    }
    refresh(performance.now(), true);
    return;
  }
  if (announce) locNote.textContent = 'Asking for location…';
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const height = Number.isFinite(pos.coords.altitude ?? NaN) ? (pos.coords.altitude as number) : 0;
      adoptPlace(
        {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          heightMeters: Math.max(-500, Math.min(9000, height)),
          label: 'Your location',
        },
        'Using your location. It stays on this device.',
      );
    },
    () => {
      if (!announce) {
        place = LOS_ANGELES;
        locLabel.textContent = place.label;
        locNote.textContent = 'Location stays on this device.';
      } else {
        locNote.textContent = 'Location was denied, so this place stays on the device.';
      }
      refresh(performance.now(), true);
    },
    { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 },
  );
}

function jumpTo(date: Date): void {
  stopPlayback();
  setPinned(date);
  refresh(performance.now(), true);
}

function step(deltaMs: number): void {
  const base = currentDate().getTime();
  stopPlayback();
  setPinned(new Date(base + deltaMs));
  refresh(performance.now(), true);
}

function startPlayback(): void {
  simMs = currentDate().getTime();
  live = false;
  pinned = new Date(simMs);
  playing = true;
  lastTick = 0;
  playBtn.textContent = 'Pause';
  playBtn.setAttribute('aria-pressed', 'true');
  playBtn.setAttribute('aria-label', 'Pause time lapse');
}

document.querySelector('#now')!.addEventListener('click', () => {
  goLive();
  refresh(performance.now(), true);
});
document.querySelector('#hour-back')!.addEventListener('click', () => step(-3600000));
document.querySelector('#hour-fwd')!.addEventListener('click', () => step(3600000));
document.querySelector('#day-back')!.addEventListener('click', () => step(-86400000));
document.querySelector('#day-fwd')!.addEventListener('click', () => step(86400000));
slider.addEventListener('input', () => {
  stopPlayback();
  setPinned(new Date(Date.now() + Number(slider.value) * 3600000));
  refresh(performance.now(), true);
});
playBtn.addEventListener('click', () => {
  if (playing) stopPlayback();
  else startPlayback();
  refresh(performance.now(), true);
});
reverseBtn.addEventListener('click', () => {
  reverse = !reverse;
  reverseBtn.setAttribute('aria-pressed', String(reverse));
  if (playing) renderStatus(new Date(simMs));
});
for (const btn of speedButtons) {
  btn.addEventListener('click', () => {
    const next = Number(btn.dataset.rate);
    if (!Number.isFinite(next) || next <= 0) return;
    playbackRate = next;
    for (const other of speedButtons) other.setAttribute('aria-pressed', String(other === btn));
    if (playing) renderStatus(new Date(simMs));
  });
}
document.querySelector('#loc-btn')!.addEventListener('click', () => requestLocation(true));
mountLocationPicker({
  picker: locPicker,
  toggle: locChange,
  current: () => place,
  onPlace: (next) => adoptPlace(next, 'Saved on this device.'),
});
const viewUi = mountViewMenu({
  button: viewBtn,
  value: viewValue,
  menu: viewMenu,
  current: () => viewPreset,
  onPick: (preset) => {
    viewPreset = preset;
    writeStoredView(localStorage, viewPreset);
    labels.reset();
    viewUi.sync();
    refresh(performance.now(), true);
  },
});
viewUi.sync();

const tabs = document.querySelectorAll<HTMLButtonElement>('#tabs button');
tabs.forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.tab;
    if (id) document.body.dataset.panel = id;
    document.querySelectorAll('.panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === id);
    });
    tabs.forEach((other) => other.setAttribute('aria-selected', String(other === btn)));
    requestAnimationFrame(() => {
      scene.resize();
      sky.resize();
      dial.resize();
      orbit.redraw();
      labels.layout();
      dockControls();
      dirty = true;
    });
  });
});

const dialog = document.querySelector('#explain') as HTMLDialogElement;
dialog.addEventListener('click', (event) => {
  if (event.target === dialog) dialog.close();
});

const controlsEl = document.querySelector('#controls') as HTMLElement;
const locRow = document.querySelector('.loc-row') as HTMLElement;
const phoneDockQuery = window.matchMedia('(max-width: 860px)');
const narrowBarQuery = window.matchMedia('(max-width: 429px)');

function placeViewButton(): void {
  if (phoneDockQuery.matches) {
    if (viewBtn.parentElement !== controlsEl) controlsEl.prepend(viewBtn);
    return;
  }
  if (viewBtn.parentElement !== locRow) locRow.append(viewBtn);
}

function dockControls(): void {
  placeViewButton();
  const sideColumn = phoneDockQuery.matches && !(narrowBarQuery.matches && document.body.dataset.panel !== 'readout');
  if (!sideColumn) {
    controlsEl.classList.remove('dock');
    return;
  }
  const panel = document.querySelector('.panel.active') as HTMLElement | null;
  const margin = 8;
  const anchor = panel ? panel.getBoundingClientRect().top : margin;
  controlsEl.classList.add('dock');
  controlsEl.style.setProperty('--dock-top', `${Math.max(margin, Math.round(anchor))}px`);
}

window.addEventListener(
  'scroll',
  () => {
    dockControls();
    dirty = true;
  },
  { passive: true },
);
window.addEventListener('resize', () => {
  dockControls();
  sky.resize();
  dirty = true;
});
phoneDockQuery.addEventListener('change', dockControls);
narrowBarQuery.addEventListener('change', dockControls);

const ro = new ResizeObserver(() => {
  scene.resize();
  sky.resize();
  dial.resize();
  orbit.redraw();
  labels.layout();
  dockControls();
  dirty = true;
});
ro.observe(document.querySelector('#stage')!);
ro.observe(document.querySelector('#orbit')!);
ro.observe(document.querySelector('#dial')!);

scene.resize();
sky.resize();
dial.resize();
dockControls();
const remembered = readStoredPlace(localStorage);
if (remembered) {
  place = remembered;
  locLabel.textContent = place.label;
  locNote.textContent =
    place.label === 'Your location' ? 'Using your location. It stays on this device.' : 'Saved on this device.';
} else {
  requestLocation(false);
}
refresh(performance.now(), true);

let lastLive = 0;
let lastRaf = performance.now();
function frame(now: number): void {
  requestAnimationFrame(frame);
  if (playing) {
    const dt = (now - lastRaf) / 1000;
    simMs = advanceSimTime(simMs, dt, playbackRate, reverse);
    pinned = new Date(simMs);
    live = false;
    refresh(now, false);
  } else if (live && now - lastLive > 1000) {
    lastLive = now;
    refresh(now, true);
  }
  lastRaf = now;
  if (!dirty) return;
  scene.render();
  sky.update(orientedSolar(lastSolar), moonDiskFromCanvas(canvas, scene.diskRadius()));
  sky.render();
  if (dial.visible()) dial.render();
  dirty = false;
}
requestAnimationFrame(frame);
