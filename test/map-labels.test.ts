import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANDINGS } from '../src/soil/landings';
import { assignTier, buildMapCatalog, type ExtraFeature } from '../src/soil/map-catalog';
import {
  boxesOverlap,
  cullLabels,
  estimateBox,
  finestTier,
  labelOpacity,
  layoutLabels,
  type Box,
} from '../src/soil/map-labels';
import { cameraAbove, projectSelenographic } from '../src/soil/map-project';
import type { GazetteerFeature } from '../src/soil/names';
import { latLonToVec, vecToLatLon } from '../src/soil/terminator';

const names = JSON.parse(readFileSync('public/soil/data/names.json', 'utf8')) as GazetteerFeature[];
const extras = JSON.parse(readFileSync('public/soil/data/labels-extra.json', 'utf8')) as ExtraFeature[];
const catalog = buildMapCatalog(names, extras, LANDINGS);

function named(name: string) {
  const hit = catalog.find((item) => item.name === name);
  expect(hit, name).toBeTruthy();
  return hit!;
}

describe('map catalog', () => {
  it('places landmark maria, craters, rilles, and landings on IAU centers', () => {
    const imbrium = names.find((item) => item.name === 'Mare Imbrium')!;
    const tycho = names.find((item) => item.name === 'Tycho')!;
    const hadley = extras.find((item) => item.name === 'Rima Hadley')!;
    expect(named('Mare Imbrium').lat).toBeCloseTo(imbrium.lat, 4);
    expect(named('Mare Imbrium').lon).toBeCloseTo(imbrium.lon, 4);
    expect(named('Tycho').lat).toBeCloseTo(tycho.lat, 4);
    expect(named('Tycho').lon).toBeCloseTo(tycho.lon, 4);
    expect(named('Rima Hadley').lat).toBeCloseTo(hadley.lat, 4);
    expect(named('Rima Hadley').lon).toBeCloseTo(hadley.lon, 4);
    expect(named('Rupes Recta').lat).toBeCloseTo(-21.6748, 3);
    expect(named('Vallis Alpes').lon).toBeCloseTo(3.6314, 3);
    expect(named('Mons Pico').lat).toBeCloseTo(45.82, 3);
    expect(named('Reiner Gamma').lon).toBeCloseTo(-58.9583, 3);
    expect(named('Apollo 11').lat).toBeCloseTo(0.6741, 4);
    expect(named('Chang\'e 4').lon).toBeGreaterThan(170);
  });

  it('sorts the requested landmarks into zoom tiers', () => {
    expect(assignTier('Oceanus Procellarum', 'mare', 2592)).toBe(1);
    expect(assignTier('Mare Orientale', 'mare', 294)).toBe(1);
    expect(assignTier('South Pole–Aitken Basin', 'basin', 2500)).toBe(1);
    expect(assignTier('Tycho', 'crater', 85)).toBe(2);
    expect(assignTier('Kepler', 'crater', 29)).toBe(2);
    expect(assignTier('Montes Apenninus', 'mountain', 600)).toBe(2);
    expect(assignTier('Sinus Iridum', 'mare', 249)).toBe(2);
    expect(assignTier('Rima Hadley', 'rille', 116)).toBe(3);
    expect(assignTier('Apollo 11', 'landing', 12)).toBe(3);
    expect(assignTier('Clavius D', 'crater', 25, true)).toBe(4);
    expect(named('Tycho').tier).toBe(2);
    expect(named('Walther').tier).toBe(3);
    expect(named('Shackleton').tier).toBe(3);
  });
});

describe('zoom tiers', () => {
  it('keeps the globe overview on large regions and reveals finer tiers as altitude drops', () => {
    expect(labelOpacity(7800, 1, 1100)).toBeGreaterThan(0.9);
    expect(labelOpacity(7800, 2, 90)).toBe(0);
    expect(labelOpacity(7800, 3, 40)).toBe(0);
    expect(labelOpacity(2400, 2, 90)).toBeGreaterThan(0.85);
    expect(labelOpacity(2400, 4, 20)).toBe(0);
    expect(labelOpacity(400, 3, 50)).toBeGreaterThan(0.9);
    expect(labelOpacity(160, 4, 22)).toBeGreaterThan(0.8);
  });

  it('never hides a finer tier after zooming in unlocks it', () => {
    const altitudes = [12000, 7800, 5000, 3200, 2400, 1600, 900, 500, 280, 140, 60];
    let finest = 1;
    for (const alt of altitudes) {
      const next = finestTier(alt);
      expect(next).toBeGreaterThanOrEqual(finest);
      finest = next;
    }
    expect(finestTier(7800)).toBe(1);
    expect(finestTier(2400)).toBeGreaterThanOrEqual(2);
    expect(finestTier(400)).toBeGreaterThanOrEqual(3);
    expect(finestTier(140)).toBe(4);
  });
});

describe('projection mapping', () => {
  it('round-trips selenographic coordinates through the unit sphere', () => {
    const point = latLonToVec(-43.2958, -11.2153);
    const back = vecToLatLon(point);
    expect(back.lat).toBeCloseTo(-43.2958, 5);
    expect(back.lon).toBeCloseTo(-11.2153, 5);
  });

  it('puts Tycho south of the disk center and Mare Imbrium north of it', () => {
    const camera = cameraAbove(0, 0, 7800);
    const tycho = named('Tycho');
    const imbrium = named('Mare Imbrium');
    const t = projectSelenographic(tycho.lat, tycho.lon, camera, 800, 800);
    const m = projectSelenographic(imbrium.lat, imbrium.lon, camera, 800, 800);
    const center = projectSelenographic(0, 0, camera, 800, 800);
    expect(t.visible).toBe(true);
    expect(m.visible).toBe(true);
    expect(t.y).toBeGreaterThan(center.y);
    expect(m.y).toBeLessThan(center.y);
    expect(Math.abs(center.x - 400)).toBeLessThan(2);
    expect(Math.abs(center.y - 400)).toBeLessThan(2);
  });

  it('hides a far-side crater when the camera faces the near side', () => {
    const camera = cameraAbove(0, 0, 7800);
    const tsiolkovskiy = named('Tsiolkovskiy');
    const point = projectSelenographic(tsiolkovskiy.lat, tsiolkovskiy.lon, camera, 800, 800);
    expect(point.visible).toBe(false);
  });
});

describe('collision culling', () => {
  it('lets the higher-tier mare keep its place and drops the overlapping crater', () => {
    const mare: Box = { x: 100, y: 100, w: 140, h: 16 };
    const crater: Box = { x: 150, y: 104, w: 70, h: 15 };
    const placed = cullLabels(
      [
        { id: 'Tycho', priority: 3_000_000, box: crater },
        { id: 'Mare Imbrium', priority: 4_000_000, box: mare },
      ],
      { w: 500, h: 500 },
    );
    expect(placed.map((item) => item.id)).toEqual(['Mare Imbrium']);
    expect(boxesOverlap(mare, crater)).toBe(true);
  });

  it('never leaves overlapping labels after a full layout', () => {
    const camera = cameraAbove(12, 18, 2400);
    const project = (lat: number, lon: number) => projectSelenographic(lat, lon, camera, 900, 700);
    for (const alt of [7800, 2400, 420]) {
      const cam = cameraAbove(12, 18, alt);
      const laid = layoutLabels(catalog, alt, { w: 900, h: 700 }, (lat, lon) =>
        projectSelenographic(lat, lon, cam, 900, 700),
      );
      const shown = laid.filter((item) => item.show);
      const boxes = shown.map((item) => estimateBox(item.label.name, item.label.kind, item.x, item.y));
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          expect(boxesOverlap(boxes[i], boxes[j]), `${shown[i].label.name} vs ${shown[j].label.name} @ ${alt}`).toBe(
            false,
          );
        }
      }
      expect(shown.length).toBeGreaterThan(0);
    }
    expect(project(0, 0).visible).toBe(true);
  });
});
