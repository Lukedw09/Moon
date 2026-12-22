import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOS_ANGELES } from '../src/ephemeris';
import { solarEclipseAt, SUN_APPROACH_DEG } from '../src/eclipse';
import { CORONA_EXTENT, sunSkyPose, sunSkyVisible } from '../src/sun-sky';
import * as A from 'astronomy-engine';

describe('full-screen solar sky', () => {
  it('places the Sun from the Moon disk with the same celestial frame as the stage', () => {
    const moon = { cx: 720, cy: 414, radius: 200 };
    const east = sunSkyPose(moon, -1.5, 0, 1);
    const north = sunSkyPose(moon, 0, 1.5, 0.97);
    expect(east.x).toBeCloseTo(720 - 300, 8);
    expect(east.y).toBeCloseTo(414, 8);
    expect(east.photoRadius).toBeCloseTo(200, 8);
    expect(north.x).toBeCloseTo(720, 8);
    expect(north.y).toBeCloseTo(414 - 300, 8);
    expect(north.photoRadius).toBeCloseTo(194, 8);
  });

  it('keeps first-contact overlap on the Moon limb', () => {
    const moon = { cx: 400, cy: 300, radius: 120 };
    const pose = sunSkyPose(moon, 1.02, 0, 0.98);
    const separation = Math.hypot(pose.x - moon.cx, pose.y - moon.cy);
    expect(separation).toBeCloseTo(1.02 * moon.radius, 8);
    expect(separation).toBeLessThan(moon.radius + pose.photoRadius);
    expect(separation).toBeGreaterThan(Math.abs(moon.radius - pose.photoRadius));
  });

  it('shows the Los Angeles April 2024 Sun while it is still well outside a central stage box', () => {
    const info = A.SearchLocalSolarEclipse(
      new Date('2024-04-08T12:00:00Z'),
      new A.Observer(LOS_ANGELES.latitude, LOS_ANGELES.longitude, LOS_ANGELES.heightMeters),
    );
    const approach = solarEclipseAt(new Date(info.partial_begin.time.date.getTime() - 25 * 60000), LOS_ANGELES);
    expect(approach.kind).toBe('none');
    expect(sunSkyVisible(approach)).toBe(true);
    expect(approach.separationDeg).toBeLessThan(SUN_APPROACH_DEG);
    const moon = { cx: 720, cy: 414, radius: 180 };
    const pose = sunSkyPose(moon, approach.sunX, approach.sunY, approach.radiusRatio);
    const stageHalf = 280;
    expect(Math.abs(pose.x - moon.cx) > stageHalf || Math.abs(pose.y - moon.cy) > stageHalf).toBe(true);
    expect(Math.hypot(approach.sunX, approach.sunY)).toBeGreaterThan(2.5);
  });

  it('hides the sky Sun away from new moon', () => {
    const quiet = solarEclipseAt(new Date('2026-06-01T00:00:00Z'), LOS_ANGELES);
    expect(sunSkyVisible(quiet)).toBe(false);
    expect(sunSkyVisible(null)).toBe(false);
  });

  it('keeps the corona mesh larger than the photosphere', () => {
    expect(CORONA_EXTENT).toBeGreaterThan(2);
  });

  it('lays a pointer-transparent full-viewport sky behind the Moon page', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    const soil = readFileSync(new URL('../soil/index.html', import.meta.url), 'utf8');
    expect(html).toContain('id="sky"');
    expect(css).toMatch(/#sky\s*\{[^}]*pointer-events:\s*none/s);
    expect(css).toMatch(/#sky\s*\{[^}]*position:\s*fixed/s);
    expect(css).toMatch(/#sky\s*\{[^}]*inset:\s*0/s);
    expect(soil).not.toContain('id="sky"');
  });
});
