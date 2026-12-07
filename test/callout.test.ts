import { describe, expect, it } from 'vitest';
import { edgePoint, leaderLine, popupCopy, type Box } from '../src/callout';
import { geocentricMoon } from '../src/ephemeris';
import { readoutValue } from '../src/readout';

function onBorder(box: Box, x: number, y: number): boolean {
  const onX = Math.abs(x - box.x) < 1e-6 || Math.abs(x - (box.x + box.w)) < 1e-6;
  const onY = Math.abs(y - box.y) < 1e-6 || Math.abs(y - (box.y + box.h)) < 1e-6;
  const inX = x >= box.x - 1e-6 && x <= box.x + box.w + 1e-6;
  const inY = y >= box.y - 1e-6 && y <= box.y + box.h + 1e-6;
  return inX && inY && (onX || onY);
}

describe('readout popup', () => {
  it('titles the popup with the phase value, not the row name', () => {
    const crescent = popupCopy('phase', 'Waning Crescent', 'Los Angeles');
    expect(crescent.title).toBe('Waning Crescent');
    expect(crescent.subtitle).toBe('Phase name');
    expect(crescent.body).toContain('half a day');

    const full = geocentricMoon(new Date('2026-02-01T22:09:00Z'));
    const waxing = geocentricMoon(new Date('2027-01-10T14:00:00Z'));
    const waning = geocentricMoon(new Date('2026-02-12T12:00:00Z'));
    expect(popupCopy('phase', full.phaseName, 'Los Angeles').title).toBe('Full Moon');
    expect(popupCopy('phase', waxing.phaseName, 'Los Angeles').title).toBe('Waxing Crescent');
    expect(popupCopy('phase', waning.phaseName, 'Los Angeles').title).toBe('Waning Crescent');
  });

  it('uses the current value for the other readout rows', () => {
    expect(popupCopy('illumination', '46.2%', 'Los Angeles')).toMatchObject({
      title: '46.2%',
      subtitle: 'Illumination',
    });
    expect(popupCopy('age', '2d 17h 36m', 'Los Angeles').title).toBe('2d 17h 36m');
    expect(popupCopy('time', '10 Jan 2027 14:00:00 UTC', 'Los Angeles').subtitle).toBe('Time');
    const next = popupCopy('next', 'Full Moon · Last Quarter', 'Los Angeles');
    expect(next.title).toBe('Full Moon · Last Quarter');
    expect(next.subtitle).toBe('Upcoming phases');
  });

  it('names upcoming phases from the quarter list', () => {
    const date = new Date('2026-02-01T22:00:00Z');
    const geo = geocentricMoon(date);
    const value = readoutValue('next', geo, {
      altitudeDeg: 0,
      azimuthDeg: 0,
      compass: 'N',
      moonrise: null,
      moonset: null,
      transit: null,
    }, [
      { name: 'Full Moon', time: date },
      { name: 'Last Quarter', time: date },
    ]);
    expect(popupCopy('next', value, 'Los Angeles').title).toBe('Full Moon · Last Quarter');
  });
});

describe('explain leader line', () => {
  const text: Box = { x: 1100, y: 180, w: 160, h: 22 };
  const popup: Box = { x: 520, y: 280, w: 360, h: 200 };

  it('meets the text edge and the popup edge', () => {
    const line = leaderLine(text, popup);
    expect(line).not.toBeNull();
    expect(onBorder(text, line!.x1, line!.y1)).toBe(true);
    expect(onBorder(popup, line!.x2, line!.y2)).toBe(true);
    expect(line!.x1).toBeLessThan(text.x + text.w);
    expect(line!.x2).toBeGreaterThanOrEqual(popup.x);
    expect(line!.x2).toBeLessThanOrEqual(popup.x + popup.w);
    const toward = edgePoint(text, popup.x + popup.w / 2, popup.y + popup.h / 2);
    expect(toward.x).toBeCloseTo(line!.x1, 6);
    expect(toward.y).toBeCloseTo(line!.y1, 6);
  });

  it('is omitted when the popup covers the text', () => {
    expect(leaderLine(text, { x: 1080, y: 160, w: 200, h: 80 })).toBeNull();
  });

  it('is omitted on a phone when the line would cross the Moon', () => {
    const row: Box = { x: 24, y: 520, w: 180, h: 24 };
    const sheet: Box = { x: 20, y: 300, w: 350, h: 210 };
    const moon: Box = { x: 40, y: 90, w: 300, h: 300 };
    const clean = leaderLine(row, sheet, { compact: true, blocked: moon });
    expect(clean).not.toBeNull();
    const crossing = leaderLine(
      { x: 40, y: 40, w: 120, h: 20 },
      { x: 180, y: 420, w: 180, h: 160 },
      { compact: true, blocked: moon },
    );
    expect(crossing).toBeNull();
    const desktop = leaderLine(
      { x: 40, y: 40, w: 120, h: 20 },
      { x: 180, y: 420, w: 180, h: 160 },
      { compact: false, blocked: moon },
    );
    expect(desktop).not.toBeNull();
  });
});
