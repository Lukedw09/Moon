export type FeatureKind = 'crater' | 'maria' | 'landing';

export interface Feature {
  name: string;
  lat: number;
  lon: number;
  kind: FeatureKind;
  /** Crater or region size in km, used only to prefer larger names. */
  size: number;
  /** Higher rank wins the label when landing names crowd each other. */
  rank: number;
}

function c(name: string, lat: number, lon: number, size: number): Feature {
  return { name, lat, lon, kind: 'crater', size, rank: 0 };
}
function m(name: string, lat: number, lon: number, size: number): Feature {
  return { name, lat, lon, kind: 'maria', size, rank: 0 };
}
function land(name: string, lat: number, lon: number, rank: number): Feature {
  return { name, lat, lon, kind: 'landing', size: 20, rank };
}

/**
 * Near-side names and landing sites.
 * Coordinates follow the IAU Gazetteer of Planetary Nomenclature (public domain):
 * selenographic latitude and longitude, east positive.
 */
export const FEATURES: Feature[] = [
  // Eastern limb and maria, the morning terminator of a waxing crescent.
  c('Petermann', 74.2, 67.9, 73),
  c('Endymion', 53.61, 56.48, 125),
  c('Messala', 39.31, 59.84, 124),
  c('Geminus', 34.42, 56.66, 86),
  c('Gauss', 35.72, 79.0, 177),
  c('Cleomedes', 27.46, 55.51, 126),
  c('Condorcet', 12.1, 69.64, 74),
  c('Taruntius', 5.5, 46.54, 56),
  c('Langrenus', -8.86, 60.91, 132),
  c('Vendelinus', -16.46, 61.55, 147),
  c('Petavius', -25.39, 60.78, 177),
  c('Snellius', -29.33, 55.7, 83),
  c('Furnerius', -36.0, 60.54, 125),
  c('Stevinus', -32.49, 54.14, 75),
  c('Humboldt', -27.02, 80.96, 207),
  c('Rheita', -37.11, 47.17, 70),
  c('Janssen', -44.96, 41.59, 190),

  c('Atlas', 46.74, 44.38, 87),
  c('Hercules', 46.82, 39.21, 69),
  c('Aristoteles', 50.16, 17.32, 87),
  c('Eudoxus', 44.27, 16.23, 67),
  c('Posidonius', 31.88, 29.99, 95),
  c('Burg', 45.0, 28.22, 40),
  c('Plinius', 15.36, 23.61, 43),
  c('Menelaus', 16.26, 15.93, 27),
  c('Macrobius', 21.26, 45.97, 64),
  c('Proclus', 16.09, 46.89, 28),
  c('Theophilus', -11.45, 26.28, 110),
  c('Cyrillus', -13.29, 24.07, 98),
  c('Catharina', -17.98, 23.55, 100),
  c('Fracastorius', -21.36, 33.07, 124),
  c('Piccolomini', -29.7, 32.2, 88),
  c('Maurolycus', -41.77, 14.0, 114),
  c('Stofler', -41.24, 6.0, 126),

  c('Plato', 51.62, -9.38, 101),
  c('Anaxagoras', 73.48, -10.17, 50),
  c('Cassini', 40.25, 4.64, 57),
  c('Aristillus', 33.88, 1.21, 55),
  c('Autolycus', 30.68, 1.49, 39),
  c('Archimedes', 29.72, -3.99, 83),
  c('Timocharis', 26.72, -13.1, 34),
  c('Eratosthenes', 14.47, -11.32, 59),
  c('Copernicus', 9.62, -20.08, 93),
  c('Reinhold', 3.28, -22.86, 48),
  c('Manilius', 14.45, 9.07, 39),
  c('Dionysius', 2.77, 17.29, 18),
  c('Delambre', -1.94, 17.49, 52),
  c('Hipparchus', -5.51, 4.91, 150),
  c('Albategnius', -11.24, 4.01, 129),
  c('Ptolemaeus', -9.16, -1.84, 154),
  c('Alphonsus', -13.39, -2.85, 119),
  c('Arzachel', -18.26, -1.93, 97),
  c('Purbach', -25.51, -1.89, 118),
  c('Regiomontanus', -28.28, -1.09, 126),
  c('Walter', -33.02, 0.7, 132),
  c('Aliacensis', -30.6, 5.13, 80),
  c('Werner', -28.03, 3.29, 70),
  c('Pitatus', -29.88, -13.5, 97),
  c('Maginus', -50.03, -5.98, 194),
  c('Clavius', -58.62, -14.73, 231),
  c('Tycho', -43.3, -11.22, 86),
  c('Longomontanus', -49.55, -21.88, 145),
  c('Moretus', -70.63, -5.95, 114),

  c('Kepler', 8.12, -38.01, 32),
  c('Aristarchus', 23.73, -47.49, 40),
  c('Euler', 23.26, -29.18, 28),
  c('Marius', 11.9, -50.84, 41),
  c('Reiner', 6.92, -54.98, 30),
  c('Encke', 4.57, -36.68, 28),
  c('Lansberg', -0.31, -26.63, 39),
  c('Bullialdus', -20.75, -22.26, 61),
  c('Gassendi', -17.55, -39.96, 110),
  c('Grimaldi', -5.38, -68.36, 173),
  c('Riccioli', -2.9, -74.42, 146),
  c('Hevelius', 2.2, -67.46, 106),
  c('Seleucus', 21.09, -66.66, 43),
  c('Schickard', -44.38, -55.11, 227),
  c('Phocylides', -52.79, -57.31, 114),
  c('Byrgius', -24.73, -65.38, 87),
  c('Bailly', -66.82, -69.37, 303),

  m('Mare Crisium', 17.0, 59.1, 550),
  m('Mare Fecunditatis', -7.8, 51.3, 840),
  m('Mare Nectaris', -15.2, 35.5, 340),
  m('Mare Tranquillitatis', 8.5, 31.4, 870),
  m('Mare Serenitatis', 28.0, 17.5, 670),
  m('Mare Imbrium', 32.8, -15.6, 1120),
  m('Mare Frigoris', 56.0, 1.4, 1400),
  m('Mare Vaporum', 13.3, 3.6, 240),
  m('Mare Nubium', -21.3, -16.6, 700),
  m('Mare Humorum', -24.4, -38.6, 380),
  m('Mare Cognitum', -10.0, -23.1, 340),
  m('Oceanus Procellarum', 18.4, -57.4, 2500),
  m('Sinus Iridum', 44.1, -31.5, 250),
  m('Sinus Medii', 2.4, 1.7, 280),
  m('Sinus Aestuum', 10.9, -8.8, 230),
  m('Sinus Roris', 54.0, -56.6, 400),
  m('Mare Marginis', 13.3, 86.1, 360),
  m('Mare Smythii', 1.3, 87.5, 370),
  m('Mare Humboldtianum', 56.8, 81.5, 270),
  m('Mare Orientale', -19.4, -92.8, 320),
  m('Lacus Somniorum', 38.0, 29.2, 280),
  m('Montes Apenninus', 19.3, -3.7, 200),
  m('Reiner Gamma', 7.4, -59.0, 70),

  land('Apollo 11', 0.674, 23.473, 100),
  land('Apollo 12', -3.013, -23.422, 90),
  land('Apollo 14', -3.646, -17.471, 90),
  land('Apollo 15', 26.132, 3.634, 96),
  land('Apollo 16', -8.973, 15.498, 90),
  land('Apollo 17', 20.191, 30.772, 96),
  land('Luna 2', 29.1, 0.0, 60),
  land('Luna 9', 7.08, -64.37, 70),
  land('Luna 16', -0.68, 56.3, 64),
  land('Luna 17', 38.238, -35.002, 68),
  land('Luna 20', 3.786, 56.624, 60),
  land('Luna 21', 25.832, 30.45, 64),
  land('Luna 24', 12.714, 62.213, 64),
  land('Surveyor 1', -2.475, -43.34, 58),
  land('Surveyor 3', -3.016, -23.418, 55),
  land('Surveyor 5', 1.455, 23.194, 55),
  land('Surveyor 6', 0.474, -1.427, 55),
  land('Surveyor 7', -40.981, -11.509, 58),
  land('Chang\'e 3', 44.121, -19.512, 74),
  land('Chang\'e 4', -45.445, 177.599, 74),
  land('Chang\'e 5', 43.058, -51.916, 74),
  land('Chang\'e 6', -41.639, -153.985, 70),
  land('Chandrayaan-3', -69.373, 32.319, 80),
  land('SLIM', -13.316, 25.251, 78),
  land('IM-1', -80.13, 1.44, 78),
];
