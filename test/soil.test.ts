import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { geocentricMoon } from '../src/ephemeris';
import { LANDINGS } from '../src/soil/landings';
import { placeName, type GazetteerFeature } from '../src/soil/names';
import { PROGRAMS, pageHref } from '../src/programs';
import {
  elevationFact,
  gridIndex,
  iceFact,
  ironFact,
  sample,
  slopeDegrees,
  titaniumFact,
  type GridSpec,
} from '../src/soil/sample';
import { sunAngleDeg, terminatorPoints } from '../src/soil/terminator';

function readGrid(file: string, bytes: 1 | 2): Uint8Array | Uint16Array | Int16Array {
  const buf = readFileSync(file);
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  if (bytes === 1) return copy;
  return file.endsWith('.i16') ? new Int16Array(copy.buffer) : new Uint16Array(copy.buffer);
}

describe('program links', () => {
  it('keeps the phase page at the site root and nests the new pages', () => {
    expect(pageHref('./', 'phase')).toBe('./');
    expect(pageHref('./', 'home')).toBe('./home/');
    expect(pageHref('./', 'soil')).toBe('./soil/');
    expect(pageHref('../', 'soil')).toBe('../soil/');
    expect(PROGRAMS.map((program) => program.id)).toEqual(['phase', 'soil']);
  });

  it('does not rewrite /soil onto index.html', () => {
    const rules = readFileSync('public/_redirects', 'utf8')
      .split('\n')
      .filter((line) => line.trim() && !line.trim().startsWith('#'));
    const text = rules.join('\n');
    expect(text).not.toMatch(/soil/);
    expect(text).toMatch(/\/home\s+\/\s+302/);
    expect(text).toMatch(/\/home\/\s+\/\s+302/);
    const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as {
      shortcuts: { url: string }[];
    };
    expect(manifest.shortcuts.map((item) => item.url)).toContain('./soil/');
  });

  it('does not pull the soil explorer into the phase page module', () => {
    const source = readFileSync('src/main.ts', 'utf8');
    expect(source).not.toContain('createGlobe');
    expect(source).not.toContain('soil/main');
  });
});

describe('landing sites', () => {
  it('keeps Chang’e 4 on the far side in Von Kármán, not next to Apollo 17', () => {
    const site = LANDINGS.find((item) => item.name === "Chang'e 4");
    expect(site).toBeTruthy();
    expect(site?.lat).toBeLessThan(-40);
    expect(site?.lon).toBeGreaterThan(170);
    const apollo17 = LANDINGS.find((item) => item.name === 'Apollo 17');
    expect(apollo17?.lat).toBeGreaterThan(19);
    expect(apollo17?.lat).toBeLessThan(21);
    expect(apollo17?.lon).toBeGreaterThan(30);
    expect(apollo17?.lon).toBeLessThan(32);
  });
});

describe('terminator', () => {
  it('sits 90° from the sub-solar point', () => {
    const subsolar = geocentricMoon(new Date('2026-12-17T12:00:00Z')).subsolar;
    const points = terminatorPoints(subsolar, 48);
    expect(points.length).toBe(48);
    for (const point of points) {
      expect(Math.abs(sunAngleDeg(point.lat, point.lon, subsolar) - 90)).toBeLessThan(0.02);
      expect(point.lat).toBeGreaterThanOrEqual(-90);
      expect(point.lat).toBeLessThanOrEqual(90);
    }
  });
});

describe('grid sampling', () => {
  const edge: GridSpec = {
    width: 4,
    height: 2,
    registration: 'edge',
    dlat: 90,
    dlon: 90,
    nodata: 255,
  };

  it('reads the north-west corner from the first cell', () => {
    const data = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(gridIndex(edge, 89, -179)).toEqual({ row: 0, col: 0 });
    expect(sample(data, edge, 89, -179)).toBe(1);
    expect(sample(data, edge, -89, 179)).toBe(8);
  });

  it('computes slope from a north-south ramp', () => {
    const spec: GridSpec = {
      width: 3,
      height: 3,
      registration: 'center',
      lat0: 0.25,
      lon0: -0.25,
      dlat: -0.25,
      dlon: 0.25,
      scale: 1,
    };
    // Row 0 (north) is 1000 m higher than row 2 across 0.5°.
    const data = [1000, 1000, 1000, 500, 500, 500, 0, 0, 0];
    const slope = slopeDegrees(data, spec, 0, 0);
    expect(slope).not.toBeNull();
    const meters = 0.25 * (Math.PI / 180) * 1_737_400;
    const expected = (Math.atan(1000 / (2 * meters)) * 180) / Math.PI;
    expect(slope!).toBeCloseTo(expected, 4);
  });
});

describe('plain language', () => {
  it('calls iron low, in between, or high from the measured percent', () => {
    expect(ironFact(4).plain).toBe('Low');
    expect(ironFact(11).plain).toBe('In between');
    expect(ironFact(16).plain).toBe('High');
    expect(titaniumFact(0.2).plain).toBe('Very low');
    expect(elevationFact(-5000).plain).toBe('Deep basin');
    expect(elevationFact(-2000, 'mare').sentence).toContain('Lava');
    expect(elevationFact(-2000, 'crater').sentence).not.toContain('Lava');
    expect(elevationFact(-2000, 'highland').sentence).not.toContain('Lava');
  });

  it('says ice is unlikely away from the poles', () => {
    const fact = iceFact(0.7, 40, 56, 98, 70);
    expect(fact.plain).toBe('Unlikely');
    expect(iceFact(85, 150, 56, 98, 70).plain).toBe('Higher than usual');
    expect(iceFact(-80, 60, 56, 98, 70).plain).toBe('Low');
  });
});

describe('published soil grids', () => {
  const meta = JSON.parse(readFileSync('public/soil/data/meta.json', 'utf8'));
  const elevation = readGrid('public/soil/data/elevation.i16', 2) as Int16Array;
  const feo = readGrid('public/soil/data/feo.u16', 2) as Uint16Array;
  const rock = readGrid('public/soil/data/rock.u8', 1);

  it('puts Apollo 11 on mare basalt, lower than average, with more iron than Tycho', () => {
    const elev = sample(elevation, meta.elevation, 0.674, 23.473);
    const iron = sample(feo, meta.feo, 0.674, 23.473);
    const tychoIron = sample(feo, meta.feo, -43.3, -11.22);
    const unitId = sample(rock, meta.rock, 0.674, 23.473);
    const unit = meta.units.find((item: { id: number }) => item.id === unitId);
    expect(elev).not.toBeNull();
    expect(elev!).toBeLessThan(-1000);
    expect(elev!).toBeGreaterThan(-4000);
    expect(iron!).toBeGreaterThan(10);
    expect(tychoIron!).toBeLessThan(iron!);
    expect(unit.kind).toBe('mare');
    expect(unit.symbol).toBe('Im2');
  });

  it('marks Tycho as crater rubble and the South Pole–Aitken floor as a deep basin', () => {
    const unitId = sample(rock, meta.rock, -43.3, -11.22);
    const unit = meta.units.find((item: { id: number }) => item.id === unitId);
    expect(unit.kind).toBe('crater');
    expect(unit.symbol).toBe('Cc');
    const spa = sample(elevation, meta.elevation, -53, -169);
    expect(spa!).toBeLessThan(-4000);
  });
});

describe('names and landings', () => {
  const names = JSON.parse(readFileSync('public/soil/data/names.json', 'utf8')) as GazetteerFeature[];

  it('names Tycho from its gazetteer center', () => {
    const tycho = names.find((feature) => feature.name === 'Tycho');
    expect(tycho).toBeTruthy();
    expect(placeName(tycho!.lat, tycho!.lon, names).title).toBe('Tycho');
  });

  it('keeps every landing site on the Moon and Apollo 11 on Statio Tranquillitatis', () => {
    const seen = new Set<string>();
    for (const site of LANDINGS) {
      expect(seen.has(site.name)).toBe(false);
      seen.add(site.name);
      expect(site.lat).toBeGreaterThanOrEqual(-90);
      expect(site.lat).toBeLessThanOrEqual(90);
      expect(site.lon).toBeGreaterThanOrEqual(-180);
      expect(site.lon).toBeLessThanOrEqual(180);
      expect(site.note.length).toBeGreaterThan(20);
      expect(site.source.length).toBeGreaterThan(8);
    }
    const apollo11 = LANDINGS.find((site) => site.name === 'Apollo 11');
    expect(apollo11?.lat).toBeCloseTo(0.6741, 4);
    expect(apollo11?.lon).toBeCloseTo(23.4732, 4);
    expect(LANDINGS.some((site) => site.name === 'Apollo 13')).toBe(false);
    expect(LANDINGS.some((site) => site.name === "Chang'e 6")).toBe(true);
  });
});
