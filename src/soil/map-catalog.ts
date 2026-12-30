import type { GazetteerFeature } from './names';
import type { LandingSite } from './landings';

export type MapLabelKind = 'mare' | 'basin' | 'crater' | 'mountain' | 'rille' | 'landing' | 'albedo';
export type MapLabelTier = 1 | 2 | 3 | 4;

export interface ExtraFeature {
  name: string;
  kind: 'crater' | 'mountain' | 'rille' | 'albedo' | 'basin';
  iauType: string;
  lat: number;
  lon: number;
  diameter: number;
  west: number;
  east: number;
  south: number;
  north: number;
  source?: string;
}

export interface MapLabel {
  id: string;
  name: string;
  lat: number;
  lon: number;
  diameterKm: number;
  kind: MapLabelKind;
  tier: MapLabelTier;
  priority: number;
}

const TIER1 = new Set([
  'Oceanus Procellarum',
  'Mare Imbrium',
  'Mare Serenitatis',
  'Mare Tranquillitatis',
  'Mare Crisium',
  'Mare Nubium',
  'Mare Fecunditatis',
  'Mare Humorum',
  'Mare Nectaris',
  'Mare Frigoris',
  'Mare Orientale',
  'Mare Moscoviense',
  'Mare Australe',
  'Mare Insularum',
  'Mare Smythii',
  'Mare Marginis',
  'Mare Ingenii',
  'Mare Humboldtianum',
  'South Pole–Aitken Basin',
]);

const TIER2 = new Set([
  'Tycho',
  'Copernicus',
  'Kepler',
  'Plato',
  'Clavius',
  'Aristarchus',
  'Grimaldi',
  'Ptolemaeus',
  'Archimedes',
  'Gassendi',
  'Langrenus',
  'Petavius',
  'Posidonius',
  'Aristillus',
  'Schiller',
  'Bailly',
  'Tsiolkovskiy',
  'Hertzsprung',
  'Korolev',
  'Montes Apenninus',
  'Montes Alpes',
  'Montes Caucasus',
  'Montes Carpatus',
  'Sinus Iridum',
  'Sinus Medii',
  'Schickard',
  'Maginus',
  'Humboldt',
  'Janssen',
  'Endymion',
  'Gauss',
  'Riccioli',
  'Longomontanus',
  'Maurolycus',
  'Apollo',
  'Poincaré',
  'Mendeleev',
  'Gagarin',
  'Planck',
  'Schrödinger',
  'Montes Jura',
  'Montes Haemus',
  'Montes Cordillera',
  'Montes Rook',
  'Montes Taurus',
]);

const TIER3 = new Set([
  'Rupes Recta',
  'Vallis Alpes',
  'Vallis Schröteri',
  'Rima Hadley',
  'Mons Rümker',
  'Mons Pico',
  'Mons Hadley',
  'Mons Piton',
  'Mont Blanc',
  'Eratosthenes',
  'Alphonsus',
  'Arzachel',
  'Theophilus',
  'Cyrillus',
  'Catharina',
  'Piccolomini',
  'Moretus',
  'Maginus',
  'Stöfler',
  'Walther',
  'Albategnius',
  'Hipparchus',
  'Bullialdus',
  'Pitatus',
  'Fra Mauro',
  'Reinhold',
  'Marius',
  'Reiner Gamma',
  'Shackleton',
  'Cabeus',
  'Malapert',
  'Mons Malapert',
  'Rupes Altai',
  'Vallis Rheita',
  'Catena Davy',
  'Promontorium Laplace',
  'Promontorium Heraclides',
  'Promontorium Agarum',
  'Dorsa Smirnov',
]);

function regionKind(name: string): MapLabelKind {
  const head = name.split(/\s+/)[0]?.toLowerCase() ?? '';
  if (head === 'mons' || head === 'montes' || head === 'mont') return 'mountain';
  if (name === 'South Pole–Aitken Basin') return 'basin';
  return 'mare';
}

export function assignTier(name: string, kind: MapLabelKind, diameterKm: number, satellite = false): MapLabelTier {
  if (kind === 'landing') return 3;
  if (TIER1.has(name)) return 1;
  if (TIER2.has(name)) return 2;
  if (TIER3.has(name)) return 3;
  if (satellite) return 4;
  if (kind === 'basin') return 1;
  if (kind === 'mare') {
    const head = name.split(/\s+/)[0]?.toLowerCase() ?? '';
    if (head === 'lacus' || head === 'palus' || head === 'sinus' || head === 'planitia') {
      if (diameterKm >= 180) return 2;
      return 3;
    }
    if (diameterKm >= 400) return 1;
    if (diameterKm >= 180) return 2;
    return 3;
  }
  if (kind === 'mountain') {
    if (diameterKm >= 180) return 2;
    if (diameterKm >= 28) return 3;
    return 4;
  }
  if (kind === 'rille' || kind === 'albedo') {
    if (diameterKm >= 90) return 3;
    return 4;
  }
  if (diameterKm >= 95) return 2;
  if (diameterKm >= 32) return 3;
  return 4;
}

export function labelPriority(tier: MapLabelTier, diameterKm: number, kind: MapLabelKind): number {
  const landingBoost = kind === 'landing' ? 80 : 0;
  return (5 - tier) * 1_000_000 + diameterKm * 10 + landingBoost;
}

function fromGazetteer(feature: GazetteerFeature): MapLabel {
  const kind = feature.kind === 'crater' ? 'crater' : regionKind(feature.name);
  const tier = assignTier(feature.name, kind, feature.diameter);
  return {
    id: `g:${feature.name}`,
    name: feature.name,
    lat: feature.lat,
    lon: feature.lon,
    diameterKm: feature.diameter,
    kind,
    tier,
    priority: labelPriority(tier, feature.diameter, kind),
  };
}

function fromExtra(feature: ExtraFeature): MapLabel {
  const satellite = feature.iauType === 'Satellite Feature';
  const kind = feature.kind;
  const tier = assignTier(feature.name, kind, feature.diameter, satellite);
  return {
    id: `x:${feature.name}`,
    name: feature.name,
    lat: feature.lat,
    lon: feature.lon,
    diameterKm: feature.diameter,
    kind,
    tier,
    priority: labelPriority(tier, feature.diameter, kind),
  };
}

function fromLanding(site: LandingSite, rank: number): MapLabel {
  return {
    id: `l:${site.name}`,
    name: site.name,
    lat: site.lat,
    lon: site.lon,
    diameterKm: 12,
    kind: 'landing',
    tier: 3,
    priority: labelPriority(3, 12, 'landing') + rank,
  };
}

/** Builds the map-label catalog from the Soil Explorer gazetteer, extra IAU types, and landing sites. */
export function buildMapCatalog(
  names: GazetteerFeature[],
  extras: ExtraFeature[],
  landings: LandingSite[],
): MapLabel[] {
  const seen = new Set<string>();
  const out: MapLabel[] = [];
  const push = (label: MapLabel) => {
    if (seen.has(label.name)) return;
    seen.add(label.name);
    out.push(label);
  };
  for (const feature of names) push(fromGazetteer(feature));
  for (const feature of extras) push(fromExtra(feature));
  landings.forEach((site, index) => push(fromLanding(site, landings.length - index)));
  return out;
}
