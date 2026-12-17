export interface GridSpec {
  file?: string;
  width: number;
  height: number;
  scale?: number;
  nodata?: number;
  registration: 'center' | 'edge';
  lat0?: number;
  lon0?: number;
  dlat: number;
  dlon: number;
}

export function wrap180(lon: number): number {
  return ((lon + 180) % 360 + 360) % 360 - 180;
}

export function gridIndex(spec: GridSpec, lat: number, lon: number): { row: number; col: number } {
  const lonW = wrap180(lon);
  if (spec.registration === 'center') {
    const row = Math.round((lat - (spec.lat0 ?? 0)) / spec.dlat);
    let col = Math.round((lonW - (spec.lon0 ?? 0)) / spec.dlon);
    col = ((col % spec.width) + spec.width) % spec.width;
    return {
      row: Math.max(0, Math.min(spec.height - 1, row)),
      col,
    };
  }
  let row = Math.floor((90 - lat) / spec.dlat);
  let col = Math.floor((lonW + 180) / spec.dlon);
  if (row === spec.height) row = spec.height - 1;
  if (col === spec.width) col = 0;
  row = Math.max(0, Math.min(spec.height - 1, row));
  col = ((col % spec.width) + spec.width) % spec.width;
  return { row, col };
}

export function sample(data: ArrayLike<number>, spec: GridSpec, lat: number, lon: number): number | null {
  const { row, col } = gridIndex(spec, lat, lon);
  const value = data[row * spec.width + col];
  if (value == null || (spec.nodata != null && value === spec.nodata)) return null;
  return value * (spec.scale ?? 1);
}

const MOON_RADIUS_M = 1_737_400;

/** Slope in degrees from a center-registered elevation grid. Neighbors are one cell away. */
export function slopeDegrees(data: ArrayLike<number>, spec: GridSpec, lat: number, lon: number): number | null {
  if (spec.registration !== 'center') return null;
  const { row, col } = gridIndex(spec, lat, lon);
  if (row <= 0 || row >= spec.height - 1) return null;
  const at = (r: number, c: number) => {
    const cc = ((c % spec.width) + spec.width) % spec.width;
    const value = data[r * spec.width + cc];
    if (spec.nodata != null && value === spec.nodata) return null;
    return value * (spec.scale ?? 1);
  };
  const north = at(row - 1, col);
  const south = at(row + 1, col);
  const east = at(row, col + 1);
  const west = at(row, col - 1);
  if (north == null || south == null || east == null || west == null) return null;
  const step = Math.abs(spec.dlat);
  const meters = step * (Math.PI / 180) * MOON_RADIUS_M;
  const dzNorth = (north - south) / (2 * meters);
  const cos = Math.max(0.08, Math.cos(lat * (Math.PI / 180)));
  const dzEast = (east - west) / (2 * meters * cos);
  return (Math.atan(Math.hypot(dzEast, dzNorth)) * 180) / Math.PI;
}

export interface Fact {
  label: string;
  plain: string;
  sentence: string;
  numbers: string;
}

export function ironFact(wt: number | null): Fact {
  const numbers =
    wt == null
      ? 'No iron value in this pixel.'
      : `${wt.toFixed(2)} wt% FeO. Lunar Prospector gamma-ray spectrometer, 5° equal-area pixels (Prettyman et al., 2006). One pixel is about 150 km across.`;
  if (wt == null) {
    return { label: 'Iron', plain: 'Unknown', sentence: 'This pixel has no iron measurement.', numbers };
  }
  if (wt < 8) {
    return {
      label: 'Iron',
      plain: 'Low',
      sentence: 'There is not much iron here. Bright highland crust is usually poor in iron.',
      numbers,
    };
  }
  if (wt < 13) {
    return {
      label: 'Iron',
      plain: 'In between',
      sentence: 'Iron is between highland crust and a dark lava plain. A 150 km pixel can mix the two.',
      numbers,
    };
  }
  return {
    label: 'Iron',
    plain: 'High',
    sentence: 'Iron is high, which fits a dark lava plain. Those basalts carry more iron than the bright crust.',
    numbers,
  };
}

export function titaniumFact(wt: number | null): Fact {
  const numbers =
    wt == null
      ? 'No titanium value in this pixel.'
      : `${wt.toFixed(2)} wt% TiO2. Same Lunar Prospector map as the iron, so it also describes about 150 km of ground.`;
  if (wt == null) {
    return { label: 'Titanium', plain: 'Unknown', sentence: 'This pixel has no titanium measurement.', numbers };
  }
  if (wt < 1) {
    return {
      label: 'Titanium',
      plain: 'Very low',
      sentence: 'Almost no titanium. Highland rock and many lavas are like this.',
      numbers,
    };
  }
  if (wt < 2) {
    return { label: 'Titanium', plain: 'Low', sentence: 'Titanium is low, typical of a lot of the lunar surface.', numbers };
  }
  if (wt < 5) {
    return {
      label: 'Titanium',
      plain: 'Moderate',
      sentence: 'A moderate amount of titanium. Some lava plains have much more, and some have less.',
      numbers,
    };
  }
  return {
    label: 'Titanium',
    plain: 'High',
    sentence: 'Titanium is high. A few lava plains, including parts of the Sea of Tranquility, are rich in it.',
    numbers,
  };
}

function belowAverageSentence(rockKind?: string | null): string {
  if (rockKind === 'mare') {
    return 'This ground is lower than average. Lava often flooded low spots like this.';
  }
  if (rockKind === 'crater') {
    return 'This ground is lower than average. That drop is the crater floor.';
  }
  return 'This ground is lower than average.';
}

export function elevationFact(meters: number | null, rockKind?: string | null): Fact {
  const numbers =
    meters == null
      ? 'No elevation in this cell.'
      : `${Math.round(meters)} m relative to a sphere of radius 1,737.4 km. LOLA elevation, 4 pixels per degree (about 7.6 km).`;
  if (meters == null) {
    return { label: 'Elevation', plain: 'Unknown', sentence: 'No elevation for this cell.', numbers };
  }
  if (meters < -4000) {
    return {
      label: 'Elevation',
      plain: 'Deep basin',
      sentence: 'This is a deep hole, kilometers below the Moon’s average radius. A giant impact dug it.',
      numbers,
    };
  }
  if (meters < -1000) {
    return {
      label: 'Elevation',
      plain: 'Below average',
      sentence: belowAverageSentence(rockKind),
      numbers,
    };
  }
  if (meters < 1000) {
    return {
      label: 'Elevation',
      plain: 'Near average',
      sentence: 'The height here is close to the Moon’s average radius.',
      numbers,
    };
  }
  if (meters < 4000) {
    return {
      label: 'Elevation',
      plain: 'Higher ground',
      sentence: 'This crust stands above the low lava plains.',
      numbers,
    };
  }
  return {
    label: 'Elevation',
    plain: 'High ground',
    sentence: 'This is some of the higher ground on the Moon.',
    numbers,
  };
}

export function slopeFact(degrees: number | null): Fact {
  const numbers =
    degrees == null
      ? 'Slope needs neighboring elevation cells, which are missing at this spot.'
      : `${degrees.toFixed(1)}°. Computed from the LOLA 4-pixels-per-degree grid, so it is the slope across about 8 km. A cliff inside one cell looks gentler than it is.`;
  if (degrees == null) {
    return { label: 'Slope', plain: 'Unknown', sentence: 'No slope at the edge of the elevation grid.', numbers };
  }
  if (degrees < 2) {
    return { label: 'Slope', plain: 'Almost flat', sentence: 'Across about 8 km, this ground is nearly level.', numbers };
  }
  if (degrees < 8) {
    return { label: 'Slope', plain: 'Gentle', sentence: 'The ground rises gently across about 8 km.', numbers };
  }
  if (degrees < 18) {
    return {
      label: 'Slope',
      plain: 'Sloping',
      sentence: 'The ground is clearly tilted. Crater walls are steeper than this average suggests.',
      numbers,
    };
  }
  return {
    label: 'Slope',
    plain: 'Steep',
    sentence: 'This is steep even after averaging across about 8 km.',
    numbers,
  };
}

export function iceFact(
  lat: number,
  ppm: number | null,
  ordinaryPpm: number,
  highPpm: number,
  poleLatitude: number,
): Fact {
  const measured =
    ppm == null
      ? 'This half-degree bin has no hydrogen value.'
      : `${Math.round(ppm)} ppm hydrogen by weight.`;
  const numbers = `${measured} Lunar Prospector neutron spectrometer, half-degree bins (Feldman et al., 2001). Soil between 50°S and 50°N has a median near ${Math.round(ordinaryPpm)} ppm, and the 95th percentile there is ${Math.round(highPpm)} ppm. The spectrometer sees a wide neighborhood, not a single crater. Extra hydrogen can be water ice, but the map is not a photograph of ice.`;
  if (Math.abs(lat) < poleLatitude) {
    return {
      label: 'Water ice',
      plain: 'Unlikely',
      sentence: 'Water ice is not expected this far from the poles. It needs ground that stays freezing and dark.',
      numbers,
    };
  }
  if (ppm == null) {
    return {
      label: 'Water ice',
      plain: 'Unknown',
      sentence: 'This close to a pole, ice is possible only in permanent shadow. This bin has no hydrogen measurement, so the chance is not scored.',
      numbers,
    };
  }
  if (ppm >= highPpm) {
    return {
      label: 'Water ice',
      plain: 'Higher than usual',
      sentence:
        'This polar neighborhood holds more hydrogen than almost all of the soil closer to the equator. That extra hydrogen can be water ice, but the measurement is too blurry to point at one crater.',
      numbers,
    };
  }
  return {
    label: 'Water ice',
    plain: 'Low',
    sentence:
      'This is near a pole, so ice could hide in a shadow smaller than this pixel. The hydrogen here is not above ordinary soil, so a broad patch of ice is unlikely.',
    numbers,
  };
}

export function formatCoord(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}°${ns}, ${Math.abs(lon).toFixed(2)}°${ew}`;
}
