import { describe, expect, it } from 'vitest';
import { altitudeForDiameterKm, featureType, searchFeatures, type SearchItem } from '../src/soil/search';

const ITEMS: SearchItem[] = [
  { name: 'Tycho', type: 'crater', lat: -43.3, lon: -11.2, diameterKm: 85.29, landing: false },
  { name: 'Kästner', type: 'crater', lat: -6.9, lon: 78.9, diameterKm: 116, landing: false },
  { name: 'Mare Tranquillitatis', type: 'mare', lat: 8.3, lon: 30.8, diameterKm: 876, landing: false },
  { name: 'Apollo', type: 'crater', lat: -36.1, lon: -151.7, diameterKm: 524, landing: false },
  { name: 'Apollo 11', type: 'landing', lat: 0.67, lon: 23.47, diameterKm: null, landing: true },
  { name: 'Apollo 12', type: 'landing', lat: -3, lon: -23.4, diameterKm: null, landing: true },
];

describe('soil search', () => {
  it('labels craters, maria, and landings', () => {
    expect(featureType('Tycho', 'crater')).toBe('crater');
    expect(featureType('Mare Tranquillitatis', 'region')).toBe('mare');
    expect(featureType('Montes Apenninus', 'region')).toBe('mountain');
    expect(featureType('Apollo 11', 'landing')).toBe('landing');
  });

  it('matches a prefix, a typo, and an accent-free spelling', () => {
    expect(searchFeatures(ITEMS, 'ty').map((item) => item.name)).toEqual(['Tycho']);
    expect(searchFeatures(ITEMS, 'tyco').map((item) => item.name)).toEqual(['Tycho']);
    expect(searchFeatures(ITEMS, 'kastner').map((item) => item.name)).toEqual(['Kästner']);
  });

  it('includes landing sites beside the gazetteer', () => {
    const names = searchFeatures(ITEMS, 'apollo').map((item) => item.name);
    expect(names).toContain('Apollo');
    expect(names).toContain('Apollo 11');
    expect(names).toContain('Apollo 12');
  });

  it('frames a crater by its diameter and keeps a landing close', () => {
    expect(altitudeForDiameterKm(85.29)).toBeGreaterThan(120);
    expect(altitudeForDiameterKm(85.29)).toBeLessThan(280);
    expect(altitudeForDiameterKm(null)).toBe(90);
    expect(altitudeForDiameterKm(8)).toBe(40);
  });
});
