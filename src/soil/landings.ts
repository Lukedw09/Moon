export interface LandingSite {
  name: string;
  lat: number;
  lon: number;
  note: string;
  source: string;
}

/**
 * Coordinates are selenographic, east positive.
 * Statio names and positions are from the IAU Gazetteer center-point file
 * (downloaded for this page) unless a more precise published fix is named.
 * Missions without an IAU Statio use the coordinates already on the MoonWatch
 * phase map (`src/features.ts`), which that file attributes to the gazetteer
 * and mission reports.
 * Apollo 13 did not land, so it is not a marker.
 */
export const LANDINGS: LandingSite[] = [
  {
    name: 'Apollo 11',
    lat: 0.6741,
    lon: 23.4732,
    note: 'First people on the Moon, July 1969. They picked up dark lava rock from the Sea of Tranquility. The IAU name of the spot is Statio Tranquillitatis.',
    source: 'IAU Gazetteer, Statio Tranquillitatis.',
  },
  {
    name: 'Apollo 12',
    lat: -3.013,
    lon: -23.422,
    note: 'November 1969, on a lava plain a short walk from Surveyor 3. They brought pieces of that robot home.',
    source: 'MoonWatch phase map; IAU / NASA landing coordinates.',
  },
  {
    name: 'Apollo 14',
    lat: -3.646,
    lon: -17.471,
    note: 'February 1971, in the Fra Mauro hills, on rock thrown out by the giant Imbrium impact.',
    source: 'MoonWatch phase map; IAU / NASA landing coordinates.',
  },
  {
    name: 'Apollo 15',
    lat: 26.132,
    lon: 3.634,
    note: 'July 1971, beside Hadley Rille and the Apennine mountains. First lunar rover.',
    source: 'MoonWatch phase map; IAU / NASA landing coordinates.',
  },
  {
    name: 'Apollo 16',
    lat: -8.973,
    lon: 15.498,
    note: 'April 1972, on bright highland rock in the Descartes region, not on a dark lava sea.',
    source: 'MoonWatch phase map; IAU / NASA landing coordinates.',
  },
  {
    name: 'Apollo 17',
    lat: 20.191,
    lon: 30.772,
    note: 'December 1972, the last Apollo landing, in the Taurus-Littrow valley. The first geologist on the Moon.',
    source: 'MoonWatch phase map; IAU / NASA landing coordinates.',
  },
  {
    name: 'Luna 16',
    lat: -0.68,
    lon: 56.3,
    note: '1970. The first robot to drill the Moon and fly the soil home, from Mare Fecunditatis.',
    source: 'MoonWatch phase map; IAU / mission coordinates.',
  },
  {
    name: 'Luna 20',
    lat: 3.786,
    lon: 56.624,
    note: '1972. Brought home highland soil from the hills near Mare Fecunditatis.',
    source: 'MoonWatch phase map; IAU / mission coordinates.',
  },
  {
    name: 'Luna 24',
    lat: 12.714,
    lon: 62.213,
    note: '1976. Drilled a lava plain at Mare Crisium and returned the core.',
    source: 'MoonWatch phase map; IAU / mission coordinates.',
  },
  {
    name: 'Luna 9',
    lat: 7.08,
    lon: -64.37,
    note: '1966. The first soft landing. It showed a spacecraft would not sink into the dust.',
    source: 'MoonWatch phase map; IAU / mission coordinates.',
  },
  {
    name: 'Luna 17',
    lat: 38.238,
    lon: -35.002,
    note: '1970. Delivered Lunokhod 1, the first rover to drive on the Moon.',
    source: 'MoonWatch phase map; IAU / mission coordinates.',
  },
  {
    name: 'Luna 21',
    lat: 25.832,
    lon: 30.45,
    note: '1973. Delivered Lunokhod 2 into a valley near the Apollo 17 site.',
    source: 'MoonWatch phase map; IAU / mission coordinates.',
  },
  {
    name: 'Surveyor 1',
    lat: -2.475,
    lon: -43.34,
    note: '1966. First American soft landing, on the lava of Oceanus Procellarum.',
    source: 'MoonWatch phase map; IAU / NASA landing coordinates.',
  },
  {
    name: 'Surveyor 3',
    lat: -3.016,
    lon: -23.418,
    note: '1967. Dug a small trench. Apollo 12 landed within walking distance.',
    source: 'MoonWatch phase map; IAU / NASA landing coordinates.',
  },
  {
    name: 'Surveyor 5',
    lat: 1.455,
    lon: 23.194,
    note: '1967. Landed in a small crater in Mare Tranquillitatis and made the first chemical test of the soil.',
    source: 'MoonWatch phase map; IAU / NASA landing coordinates.',
  },
  {
    name: 'Surveyor 6',
    lat: 0.474,
    lon: -1.427,
    note: '1967. Landed in Sinus Medii, near the center of the near side, and even hopped a short distance.',
    source: 'MoonWatch phase map; IAU / NASA landing coordinates.',
  },
  {
    name: 'Surveyor 7',
    lat: -40.981,
    lon: -11.509,
    note: '1968. The only Surveyor on bright highland rock, on the rim of Tycho.',
    source: 'MoonWatch phase map; IAU / NASA landing coordinates.',
  },
  {
    name: 'Chang\'e 3',
    lat: 44.121,
    lon: -19.512,
    note: '2013. First landing since Luna 24. Carried the Yutu rover onto Mare Imbrium.',
    source: 'MoonWatch phase map; Chang\'e-3 landing reports, about 44.12°N, 19.51°W.',
  },
  {
    name: 'Chang\'e 4',
    lat: -45.45,
    lon: 177.6,
    note: '2019. First landing on the far side, in Von Kármán crater. The IAU name is Statio Tianhe.',
    source: 'IAU Gazetteer, Statio Tianhe.',
  },
  {
    name: 'Chang\'e 5',
    lat: 43.06,
    lon: -51.92,
    note: '2020. Scooped young lava in Oceanus Procellarum and brought it home. The IAU name is Statio Tianchuan.',
    source: 'IAU Gazetteer, Statio Tianchuan (206.02°E stored as east longitude in the gazetteer file).',
  },
  {
    name: 'Chang\'e 6',
    lat: -41.6383,
    lon: -153.9856,
    note: '2024. First samples from the far side, in the Apollo basin inside the South Pole–Aitken basin. The IAU name is Statio Tianjiang.',
    source:
      'LROC NAC localization, average of five maps: 41.6383°S, 153.9856°W, as reported with the Chang\'e-6 geologic context (Yue et al., 2024, The Innovation). IAU name Statio Tianjiang.',
  },
  {
    name: 'Chandrayaan-3',
    lat: -69.3734,
    lon: 32.3198,
    note: '2023. India\'s landing near the south pole. The IAU name is Statio Shiv Shakti.',
    source: 'IAU Gazetteer, Statio Shiv Shakti.',
  },
  {
    name: 'SLIM',
    lat: -13.316,
    lon: 25.251,
    note: '2024. Japan\'s precise landing near Shioli crater. It tipped onto its side and still operated.',
    source: 'MoonWatch phase map; JAXA SLIM landing reports.',
  },
  {
    name: 'IM-1 Odysseus',
    lat: -80.13,
    lon: 1.44,
    note: '2024. The first commercial lander to touch down, near Malapert in the south. It tipped but called home.',
    source: 'MoonWatch phase map; Intuitive Machines IM-1 landing reports.',
  },
];
