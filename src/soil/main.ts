import { mountNav } from '../nav';
import { geocentricMoon } from '../ephemeris';
import { createFavicon } from '../favicon';
import { createGlobe } from './globe';
import { LANDINGS, type LandingSite } from './landings';
import { buildMapCatalog, type ExtraFeature } from './map-catalog';
import { createMapLabels } from './map-labels';
import { placeName, type GazetteerFeature } from './names';
import { altitudeForDiameterKm, featureType, mountSearch, type SearchItem } from './search';
import {
  elevationFact,
  formatCoord,
  iceFact,
  ironFact,
  sample,
  slopeDegrees,
  slopeFact,
  titaniumFact,
  type Fact,
  type GridSpec,
} from './sample';
import './style.css';

mountNav({ page: 'soil', root: '../' });

const favicon = createFavicon({
  live: () => new URLSearchParams(location.search).get('t') == null,
  phase: () => {
    const geo = geocentricMoon(new Date());
    return { phaseAngleDeg: geo.phaseAngleDeg, waxing: geo.waxing };
  },
});

const root = document.baseURI;
const canvas = document.querySelector('#globe') as HTMLCanvasElement;
const pins = document.querySelector('#pins') as HTMLElement;
const mapLabelsEl = document.querySelector('#map-labels') as HTMLElement;
const modeEl = document.querySelector('#mode') as HTMLElement;
const hintEl = document.querySelector('#hint') as HTMLElement;
const termEl = document.querySelector('#term') as HTMLElement;
const layersEl = document.querySelector('#layers') as HTMLElement;
const panel = document.querySelector('#panel') as HTMLElement;
const fallback = document.querySelector('#fallback') as HTMLElement;

interface UnitInfo {
  id: number;
  symbol: string;
  name: string;
  age: string;
  kind: string;
  plain: string;
  sentence: string;
  color: string;
}

interface Meta {
  elevation: GridSpec;
  feo: GridSpec;
  tio2: GridSpec;
  rock: GridSpec;
  hydrogen: GridSpec & { ordinaryPpm: number; highPpm: number; poleLatitude: number };
  ramps: Record<string, { min: number; max: number; label: string; stops: string[] }>;
  units: UnitInfo[];
}

interface Grids {
  elevation: Int16Array;
  feo: Uint16Array;
  tio2: Uint16Array;
  rock: Uint8Array;
  hydrogen: Uint16Array;
}

let meta: Meta | null = null;
let grids: Grids | null = null;
let names: GazetteerFeature[] = [];
let extras: ExtraFeature[] = [];
const mapLabels = createMapLabels(mapLabelsEl);
const LABELS_KEY = 'moonwatch.soil.labels';
let labelsOn = localStorage.getItem(LABELS_KEY) !== 'off';
mapLabels.setEnabled(labelsOn);
document.body.dataset.labels = labelsOn ? 'on' : 'off';
let catalog: SearchItem[] = LANDINGS.map((site) => ({
  name: site.name,
  type: featureType(site.name, 'landing'),
  lat: site.lat,
  lon: site.lon,
  diameterKm: null,
  landing: true,
}));
let picked: { lat: number; lon: number } | null = null;

mountSearch({
  getItems: () => catalog,
  onPick(item) {
    globe.flyTo(item.lat, item.lon, altitudeForDiameterKm(item.diameterKm));
    const site = item.landing ? LANDINGS.find((landing) => landing.name === item.name) : undefined;
    if (site) showLanding(site);
    else showSpot(item.lat, item.lon);
  },
});

const globe = createGlobe(canvas, {
  root,
  onPick: (lat, lon) => showSpot(lat, lon),
  onMiss: () => closePanel(),
  onMode: (mode) => {
    modeEl.textContent = mode;
    document.body.dataset.mode = mode === 'Map' ? 'map' : 'globe';
    hintEl.textContent =
      mode === 'Map'
        ? 'The ground is nearly flat. Drag to slide. Click for the rock.'
        : 'Drag to spin. Scroll or pinch to zoom.';
  },
});

function asset(path: string): string {
  return new URL(path, root).href;
}

async function loadBinary(file: string, kind: 'int16' | 'uint16' | 'uint8'): Promise<Int16Array | Uint16Array | Uint8Array> {
  const buf = await fetch(asset(`data/${file}`)).then((res) => {
    if (!res.ok) throw new Error(file);
    return res.arrayBuffer();
  });
  if (kind === 'int16') return new Int16Array(buf);
  if (kind === 'uint16') return new Uint16Array(buf);
  return new Uint8Array(buf);
}

function unitAt(lat: number, lon: number): UnitInfo | null {
  if (!meta || !grids) return null;
  const id = sample(grids.rock, meta.rock, lat, lon);
  return meta.units.find((item) => item.id === id) ?? null;
}

function rockFact(unit: UnitInfo | null): Fact {
  if (!unit) {
    return {
      label: 'Rock',
      plain: 'Unmapped',
      sentence: 'The geologic map has no unit in this cell.',
      numbers: 'USGS Unified Geologic Map of the Moon, Fortezzo, Spudis, and Harrel, 2020.',
    };
  }
  return {
    label: 'Rock',
    plain: unit.plain,
    sentence: unit.sentence,
    numbers: `${unit.symbol}, ${unit.name}, ${unit.age}. USGS Unified Geologic Map of the Moon (Fortezzo, Spudis, and Harrel, 2020), drawn at about 8 km per cell.`,
  };
}

function factsAt(lat: number, lon: number): Fact[] {
  if (!meta || !grids) {
    return [
      {
        label: 'Measurements',
        plain: 'Still loading',
        sentence: 'The maps are still downloading. The globe can spin while they arrive.',
        numbers: '',
      },
    ];
  }
  const feo = sample(grids.feo, meta.feo, lat, lon);
  const tio = sample(grids.tio2, meta.tio2, lat, lon);
  const elev = sample(grids.elevation, meta.elevation, lat, lon);
  const slope = slopeDegrees(grids.elevation, meta.elevation, lat, lon);
  const hydrogen = sample(grids.hydrogen, meta.hydrogen, lat, lon);
  const unit = unitAt(lat, lon);
  return [
    rockFact(unit),
    ironFact(feo),
    titaniumFact(tio),
    elevationFact(elev, unit?.kind ?? null),
    slopeFact(slope),
    iceFact(lat, hydrogen, meta.hydrogen.ordinaryPpm, meta.hydrogen.highPpm, meta.hydrogen.poleLatitude),
  ];
}

function clear(node: HTMLElement): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function addFact(list: HTMLElement, fact: Fact): void {
  const item = document.createElement('li');
  const plain = document.createElement('p');
  plain.className = 'plain';
  const label = document.createElement('b');
  label.textContent = `${fact.label}. `;
  plain.append(label, document.createTextNode(`${fact.plain}. ${fact.sentence}`));
  item.append(plain);
  if (fact.numbers) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Numbers';
    const more = document.createElement('p');
    more.textContent = fact.numbers;
    details.append(summary, more);
    item.append(details);
  }
  list.append(item);
}

function openPanel(): void {
  panel.hidden = false;
  document.body.dataset.sheet = 'open';
}

function showSpot(lat: number, lon: number): void {
  picked = { lat, lon };
  clear(panel);
  const kicker = document.createElement('p');
  kicker.className = 'kicker';
  kicker.textContent = 'This spot';
  const named = names.length ? placeName(lat, lon, names) : { title: 'Loading names…', region: null, kind: 'none' as const };
  const title = document.createElement('h2');
  title.textContent = named.title;
  panel.append(kicker, title);
  if (named.region) {
    const region = document.createElement('p');
    region.className = 'region';
    region.textContent = named.kind === 'crater' ? `Inside ${named.region}` : named.region;
    panel.append(region);
  } else if (named.kind === 'none' && names.length) {
    const region = document.createElement('p');
    region.className = 'region';
    region.textContent = 'No named crater or region from the gazetteer covers this exact spot.';
    panel.append(region);
  }
  const coord = document.createElement('p');
  coord.className = 'coord';
  coord.textContent = formatCoord(lat, lon);
  const list = document.createElement('ul');
  list.className = 'facts';
  for (const fact of factsAt(lat, lon)) addFact(list, fact);
  panel.append(coord, list, closeButton());
  openPanel();
}

function showLanding(site: LandingSite): void {
  picked = { lat: site.lat, lon: site.lon };
  clear(panel);
  const kicker = document.createElement('p');
  kicker.className = 'kicker';
  kicker.textContent = 'Landing site';
  const title = document.createElement('h2');
  title.textContent = site.name;
  const note = document.createElement('p');
  note.className = 'plain';
  note.textContent = site.note;
  const coord = document.createElement('p');
  coord.className = 'coord';
  coord.textContent = formatCoord(site.lat, site.lon);
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'Numbers';
  const source = document.createElement('p');
  source.textContent = site.source;
  details.append(summary, source);
  const ground = document.createElement('button');
  ground.type = 'button';
  ground.className = 'text-btn';
  ground.textContent = 'Read the ground here';
  ground.addEventListener('click', () => showSpot(site.lat, site.lon));
  panel.append(kicker, title, note, coord, details, ground, closeButton());
  openPanel();
}

function showSources(): void {
  picked = null;
  clear(panel);
  const kicker = document.createElement('p');
  kicker.className = 'kicker';
  kicker.textContent = 'Sources';
  const title = document.createElement('h2');
  title.textContent = 'Where the numbers come from';
  const blocks: { h: string; p: string }[] = [
    {
      h: 'Pictures',
      p: 'Close views stream the LRO Wide Angle Camera global mosaic, about 100 m per pixel, from NASA/JPL Moon Trek (layer LRO_WAC_Mosaic_Global_303ppd_v02). The globe, and any place those tiles do not load, uses the NASA SVS CGI Moon Kit 2019 LROC WAC mosaic with the poles filled from LOLA albedo (lroc_color_poles_8k), about 1.3 km per pixel. Public domain. Shown in neutral gray, with crater relief from the LOLA elevation grid. https://trek.nasa.gov/moon/ https://svs.gsfc.nasa.gov/4720/',
    },
    {
      h: 'Elevation and slope',
      p: 'LOLA Gridded Data Record LDEM_4, 4 pixels per degree, PDS LRO-L-LOLA-4-GDR-V1.0. Heights are meters above a 1,737.4 km sphere. Slope is the gradient of that grid, so it is smoothed across about 8 km.',
    },
    {
      h: 'Iron and titanium',
      p: 'Lunar Prospector Gamma Ray Spectrometer, 5° equal-area abundances of FeO and TiO2, Prettyman et al., Journal of Geophysical Research, 2006. PDS LP-L-GRS-5-ELEM-ABUNDANCE-V1.0. A pixel is about 150 km across.',
    },
    {
      h: 'Rock type',
      p: 'USGS Unified Geologic Map of the Moon, 1:5,000,000, Fortezzo, Spudis, and Harrel, 2020. CC0. The plain words group the map’s own unit names: mare, highland, basin debris, crater rubble, plains, and dark ash.',
    },
    {
      h: 'Water ice',
      p: 'Lunar Prospector Neutron Spectrometer hydrogen, half-degree bins, Feldman et al., Journal of Geophysical Research, 2001. This is hydrogen in the soil, not a photo of ice. Inside 70° of either pole, “higher than usual” means at or above the 95th percentile of hydrogen between 50°S and 50°N on this map. Farther from the poles the page says unlikely. A crater-by-crater permanent-shadow map is not included.',
    },
    {
      h: 'Names',
      p: 'IAU Gazetteer of Planetary Nomenclature, USGS, public domain. Craters use the official center and diameter. Regions use the official bounding box, so a corner of a large box can carry that region’s name. Map labels use those same centers, plus IAU rilles, valleys, scarps, ridges, and peaks. South Pole–Aitken Basin is not an IAU name; its label sits at 53°S, 169°W.',
    },
    {
      h: 'Day–night line',
      p: 'Sunlight comes from the sub-solar point, from the same astronomy-engine ephemeris as the phase page, using the clock in this device. The night side is that lighting.',
    },
    {
      h: 'Landing sites',
      p: 'IAU Statio positions from the gazetteer where a name exists. Chang’e 6 uses the LROC NAC average 41.6383°S, 153.9856°W (Yue et al., 2024). Other sites use the coordinates already labeled on the MoonWatch phase map. Apollo 13 did not land.',
    },
  ];
  panel.append(kicker, title);
  for (const block of blocks) {
    const h = document.createElement('h3');
    h.textContent = block.h;
    const p = document.createElement('p');
    p.textContent = block.p;
    panel.append(h, p);
  }
  panel.append(closeButton());
  openPanel();
}

function closePanel(): void {
  panel.hidden = true;
  document.body.dataset.sheet = 'closed';
  picked = null;
}

function closeButton(): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-btn';
  button.textContent = 'Close';
  button.addEventListener('click', closePanel);
  return button;
}

const OVERLAYS: { id: string; label: string; file: string | null }[] = [
  { id: 'none', label: 'Photo', file: null },
  { id: 'rock', label: 'Rock', file: 'data/overlay-rock.png' },
  { id: 'feo', label: 'Iron', file: 'data/overlay-feo.png' },
  { id: 'tio2', label: 'Titanium', file: 'data/overlay-tio2.png' },
  { id: 'elevation', label: 'Elevation', file: 'data/overlay-elevation.png' },
];

function selectOverlay(id: string): void {
  const chosen = OVERLAYS.find((item) => item.id === id) ?? OVERLAYS[0];
  globe.setOverlay(chosen.file);
  for (const button of layersEl.querySelectorAll<HTMLButtonElement>('button[data-overlay]')) {
    button.setAttribute('aria-pressed', String(button.dataset.overlay === id));
  }
  const legend = document.querySelector('#legend');
  if (legend) legend.remove();
  if (!meta || id === 'none' || id === 'rock') {
    if (id === 'rock' && meta) {
      const box = document.createElement('div');
      box.id = 'legend';
      const seen = new Set<string>();
      for (const unit of meta.units) {
        if (seen.has(unit.kind)) continue;
        seen.add(unit.kind);
        const swatch = document.createElement('span');
        const chip = document.createElement('i');
        chip.style.background = unit.color;
        swatch.append(chip, document.createTextNode(unit.plain));
        box.append(swatch);
      }
      layersEl.after(box);
    }
    return;
  }
  const ramp = meta.ramps[id];
  if (!ramp) return;
  const box = document.createElement('div');
  box.id = 'legend';
  const bar = document.createElement('div');
  bar.className = 'bar';
  bar.style.background = `linear-gradient(90deg, ${ramp.stops.join(', ')})`;
  const caption = document.createElement('p');
  caption.textContent = `${ramp.label}: ${ramp.min} to ${ramp.max}`;
  box.append(bar, caption);
  layersEl.after(box);
}

for (const item of OVERLAYS) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.overlay = item.id;
  button.textContent = item.label;
  button.setAttribute('aria-pressed', String(item.id === 'none'));
  button.addEventListener('click', () => selectOverlay(item.id));
  layersEl.append(button);
}
const sourcesBtn = document.createElement('button');
sourcesBtn.type = 'button';
sourcesBtn.textContent = 'Sources';
sourcesBtn.addEventListener('click', showSources);
layersEl.append(sourcesBtn);
const labelsBtn = document.createElement('button');
labelsBtn.type = 'button';
labelsBtn.textContent = 'Labels';
labelsBtn.setAttribute('aria-pressed', String(labelsOn));
labelsBtn.addEventListener('click', () => {
  labelsOn = !labelsOn;
  mapLabels.setEnabled(labelsOn);
  labelsBtn.setAttribute('aria-pressed', String(labelsOn));
  document.body.dataset.labels = labelsOn ? 'on' : 'off';
  localStorage.setItem(LABELS_KEY, labelsOn ? 'on' : 'off');
});
layersEl.append(labelsBtn);

for (const site of LANDINGS) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pin';
  button.dataset.name = site.name;
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'pin-label';
  label.textContent = site.name;
  button.append(dot, label);
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    showLanding(site);
  });
  pins.append(button);
}
const pickPin = document.createElement('div');
pickPin.className = 'pick';
pickPin.hidden = true;
pins.append(pickPin);

function placePins(): void {
  const showLandingDots = !labelsOn || globe.altitudeKm() > 1900;
  for (const button of pins.querySelectorAll<HTMLButtonElement>('.pin')) {
    const site = LANDINGS.find((item) => item.name === button.dataset.name);
    if (!site) continue;
    const pos = globe.project(site.lat, site.lon);
    button.hidden = !pos.visible;
    button.style.left = `${pos.x}px`;
    button.style.top = `${pos.y}px`;
    button.style.opacity = showLandingDots ? '1' : '0';
    button.style.pointerEvents = pos.visible ? 'auto' : 'none';
  }
  if (!picked || panel.hidden) {
    pickPin.hidden = true;
    return;
  }
  const pos = globe.project(picked.lat, picked.lon);
  pickPin.hidden = !pos.visible;
  pickPin.style.left = `${pos.x}px`;
  pickPin.style.top = `${pos.y}px`;
}

function syncSun(date = new Date()): void {
  try {
    const geo = geocentricMoon(date);
    globe.setSun(geo.subsolar);
    favicon.sync(geo.phaseAngleDeg, geo.waxing);
    termEl.textContent = `Sunlight for ${date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.`;
  } catch (err) {
    console.error(err);
    termEl.textContent = 'The sunlight direction could not be computed.';
  }
}

syncSun();
window.setInterval(() => syncSun(), 60_000);

const query = new URLSearchParams(location.search);
const queryTime = query.get('t');
if (queryTime) {
  const parsed = new Date(queryTime);
  if (!Number.isNaN(parsed.getTime())) syncSun(parsed);
}

globe.resize();
window.addEventListener('resize', () => globe.resize());

function frame(): void {
  requestAnimationFrame(frame);
  globe.render();
  placePins();
  mapLabels.layout(globe.altitudeKm(), (lat, lon) => globe.project(lat, lon));
}
requestAnimationFrame(frame);

async function boot(): Promise<void> {
  const response = await fetch(asset('data/meta.json'));
  if (!response.ok) throw new Error('meta');
  meta = (await response.json()) as Meta;
  const fileOf = (spec: GridSpec): string => {
    if (!spec.file) throw new Error('grid');
    return spec.file;
  };
  const [elevation, feo, tio2, rock, hydrogen, nameFile, extraFile] = await Promise.all([
    loadBinary(fileOf(meta.elevation), 'int16'),
    loadBinary(fileOf(meta.feo), 'uint16'),
    loadBinary(fileOf(meta.tio2), 'uint16'),
    loadBinary(fileOf(meta.rock), 'uint8'),
    loadBinary(fileOf(meta.hydrogen), 'uint16'),
    fetch(asset('data/names.json')).then((res) => res.json() as Promise<GazetteerFeature[]>),
    fetch(asset('data/labels-extra.json')).then((res) => res.json() as Promise<ExtraFeature[]>),
  ]);
  grids = {
    elevation: elevation as Int16Array,
    feo: feo as Uint16Array,
    tio2: tio2 as Uint16Array,
    rock: rock as Uint8Array,
    hydrogen: hydrogen as Uint16Array,
  };
  names = nameFile;
  extras = extraFile;
  mapLabels.setCatalog(buildMapCatalog(names, extras, LANDINGS));
  catalog = [
    ...names.map((feature) => ({
      name: feature.name,
      type: featureType(feature.name, feature.kind),
      lat: feature.lat,
      lon: feature.lon,
      diameterKm: feature.diameter,
      landing: false,
    })),
    ...extras
      .filter((feature) => !names.some((named) => named.name === feature.name))
      .map((feature) => ({
        name: feature.name,
        type: featureType(feature.name, feature.kind),
        lat: feature.lat,
        lon: feature.lon,
        diameterKm: feature.diameter,
        landing: false,
      })),
    ...LANDINGS.map((site) => ({
      name: site.name,
      type: featureType(site.name, 'landing'),
      lat: site.lat,
      lon: site.lon,
      diameterKm: null,
      landing: true,
    })),
  ];
  globe.setRelief(grids.elevation, meta.elevation.width, meta.elevation.height, meta.elevation.scale ?? 1);
  const wanted = query.get('overlay');
  if (wanted && OVERLAYS.some((item) => item.id === wanted)) selectOverlay(wanted);
  if (query.get('pick') === '1') {
    const lat = Number(query.get('lat') ?? '0');
    const lon = Number(query.get('lon') ?? '0');
    if (Number.isFinite(lat) && Number.isFinite(lon)) showSpot(lat, lon);
  }
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(asset('sw.js')).catch(() => undefined);
  }
}

boot().catch(() => {
  fallback.hidden = false;
  fallback.textContent = 'The lunar measurements did not load. The globe can still spin if WebGL is available.';
});
