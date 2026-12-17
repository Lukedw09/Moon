const DEG = Math.PI / 180;
const RADIUS_KM = 1737.4;

export interface GazetteerFeature {
  name: string;
  kind: 'crater' | 'region';
  lat: number;
  lon: number;
  diameter: number;
  west: number;
  east: number;
  south: number;
  north: number;
}

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = lat1 * DEG;
  const p2 = lat2 * DEG;
  const dp = (lat2 - lat1) * DEG;
  const dl = (lon2 - lon1) * DEG;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

function lonInside(lon: number, west: number, east: number): boolean {
  if (west <= east) return lon >= west && lon <= east;
  return lon >= west || lon <= east;
}

export interface PlaceName {
  title: string;
  region: string | null;
  kind: 'crater' | 'region' | 'none';
}

/**
 * Craters use the IAU center and diameter (a circle). Regions use the IAU
 * bounding box, and the smallest box wins, so a bay beats the ocean around it.
 */
export function placeName(lat: number, lon: number, features: GazetteerFeature[]): PlaceName {
  let crater: GazetteerFeature | null = null;
  let region: GazetteerFeature | null = null;
  for (const feature of features) {
    if (feature.kind === 'crater') {
      if (feature.diameter <= 0) continue;
      if (distanceKm(lat, lon, feature.lat, feature.lon) <= feature.diameter / 2) {
        if (!crater || feature.diameter < crater.diameter) crater = feature;
      }
      continue;
    }
    if (lat >= feature.south && lat <= feature.north && lonInside(lon, feature.west, feature.east)) {
      if (!region || feature.diameter < region.diameter) region = feature;
    }
  }
  if (crater) {
    return {
      title: crater.name,
      region: region && region.name !== crater.name ? region.name : null,
      kind: 'crater',
    };
  }
  if (region) return { title: region.name, region: null, kind: 'region' };
  return { title: 'Unnamed ground', region: null, kind: 'none' };
}
