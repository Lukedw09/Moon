import { describe, expect, it } from 'vitest';
import { boxesOverlap, placeLabels, type Box, type LabelCandidate } from '../src/labels';

const bounds = { w: 500, h: 500 };

function candidate(partial: LabelCandidate): LabelCandidate {
  return partial;
}

function shownBox(item: LabelCandidate, index: number): Box {
  return item.boxes[index];
}

describe('label collision', () => {
  it('keeps a mission site and nudges the feature name off it', () => {
    const apollo: LabelCandidate = candidate({
      id: 'Apollo 15',
      kind: 'landing',
      priority: 1096,
      boxes: [{ x: 180, y: 200, w: 62, h: 14 }],
      marker: { x: 200, y: 214, w: 12, h: 12 },
    });
    const lacus: LabelCandidate = candidate({
      id: 'Lacus Somniorum',
      kind: 'maria',
      priority: 2.8,
      boxes: [
        { x: 120, y: 198, w: 150, h: 16 },
        { x: 120, y: 170, w: 150, h: 16 },
        { x: 120, y: 230, w: 150, h: 16 },
      ],
    });
    const placed = placeLabels([lacus, apollo], bounds);
    const site = placed.get('Apollo 15');
    const name = placed.get('Lacus Somniorum');
    expect(site).toEqual({ showText: true, boxIndex: 0 });
    expect(name?.showText).toBe(true);
    expect(name?.boxIndex).toBeGreaterThan(0);
    expect(boxesOverlap(shownBox(apollo, 0), shownBox(lacus, name!.boxIndex))).toBe(false);
    expect(boxesOverlap(apollo.marker!, shownBox(lacus, name!.boxIndex))).toBe(false);
  });

  it('hides the lower-priority name when every nudge still collides', () => {
    const site: LabelCandidate = {
      id: 'Apollo 15',
      kind: 'landing',
      priority: 1096,
      boxes: [{ x: 100, y: 100, w: 80, h: 20 }],
      marker: { x: 130, y: 124, w: 12, h: 12 },
    };
    const blocked: LabelCandidate = {
      id: 'Mare Serenitatis',
      kind: 'maria',
      priority: 6,
      boxes: [
        { x: 90, y: 96, w: 100, h: 20 },
        { x: 96, y: 96, w: 100, h: 20 },
      ],
    };
    const placed = placeLabels([blocked, site], bounds);
    expect(placed.get('Apollo 15')?.showText).toBe(true);
    expect(placed.get('Mare Serenitatis')?.showText).toBe(false);
  });

  it('lets the higher-priority mare keep its place when two regions overlap', () => {
    const nubium: LabelCandidate = {
      id: 'Mare Nubium',
      kind: 'maria',
      priority: 7,
      boxes: [
        { x: 40, y: 40, w: 120, h: 16 },
        { x: 40, y: 10, w: 120, h: 16 },
      ],
    };
    const humorum: LabelCandidate = {
      id: 'Mare Humorum',
      kind: 'maria',
      priority: 3.8,
      boxes: [
        { x: 130, y: 44, w: 130, h: 16 },
        { x: 130, y: 70, w: 130, h: 16 },
      ],
    };
    const placed = placeLabels([humorum, nubium], bounds);
    expect(placed.get('Mare Nubium')).toEqual({ showText: true, boxIndex: 0 });
    expect(placed.get('Mare Humorum')?.showText).toBe(true);
    expect(placed.get('Mare Humorum')?.boxIndex).toBe(1);
    expect(boxesOverlap(nubium.boxes[0], humorum.boxes[1])).toBe(false);
  });

  it('does not move a landing name off its site to avoid another landing', () => {
    const high: LabelCandidate = {
      id: 'Apollo 11',
      kind: 'landing',
      priority: 1100,
      boxes: [{ x: 10, y: 10, w: 70, h: 14 }],
      marker: { x: 40, y: 28, w: 12, h: 12 },
    };
    const low: LabelCandidate = {
      id: 'Surveyor 5',
      kind: 'landing',
      priority: 1055,
      boxes: [
        { x: 20, y: 12, w: 70, h: 14 },
        { x: 20, y: 40, w: 70, h: 14 },
      ],
      marker: { x: 50, y: 30, w: 12, h: 12 },
    };
    const placed = placeLabels([low, high], bounds);
    expect(placed.get('Apollo 11')?.boxIndex).toBe(0);
    expect(placed.get('Surveyor 5')?.showText).toBe(false);
  });
});
