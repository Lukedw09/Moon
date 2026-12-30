# MoonWatch

MoonWatch shows the Moon as it is right now: phase, libration, distance, and where to look from your location.

Live site: [https://moonwatch.lukedw09.com](https://moonwatch.lukedw09.com)

The calculation runs in your browser. Your location stays on this device. Times are shown in your timezone, with Universal Time on the line below. When the browser has no location, the sky view uses Los Angeles.

## Features

- Phase, illumination, and age
- Libration and pole position angle
- Orbit diagram and a distance bar in Earth diameters
- Crater, maria, and landing-site labels
- Time scrubbing and playback
- Altitude, azimuth, moonrise, moonset, and transit
- A View menu for Sky (zenith up) and Celestial North Up, with roll and mirror for telescope views
- A menu to switch between MoonWatch and the Lunar Soil Explorer
- Lunar Soil Explorer: a globe that becomes a flat map up close, with rock, iron, titanium, elevation, slope, ice chance, the day–night line, landing sites, and zoom-tiered map labels for maria, craters, mountains, rilles, and landing sites

## Run locally

```bash
npm install
npm run dev
npm test
npm run build
```

`npm run dev` serves the page locally. `npm test` runs the suite, including a comparison with NASA’s hourly 2027 Moon table. `npm run build` writes a static site to `dist/`.

## License and credits

[MIT License](LICENSE).

- Moon color and elevation: [NASA SVS CGI Moon Kit](https://svs.gsfc.nasa.gov/4720) (LROC WAC color, LOLA elevation). Public domain. See `public/textures/ATTRIBUTION.txt`.
- Soil Explorer close-up imagery: NASA/JPL [Moon Trek](https://trek.nasa.gov/moon/) LRO WAC global mosaic (`LRO_WAC_Mosaic_Global_303ppd_v02`), about 100 m per pixel, loaded only for the area in view. The 8k LROC mosaic remains the globe and the fallback.
- Visual reference: [NASA SVS 2027 Moon Phases](https://svs.gsfc.nasa.gov/5691).
- Feature names and coordinates: [IAU Gazetteer of Planetary Nomenclature](https://planetarynames.wr.usgs.gov/).
- Ephemeris: [astronomy-engine](https://github.com/cosinekitty/astronomy), MIT license, © Don Cross.
- Soil Explorer measurements and licenses: `public/soil/data/ATTRIBUTION.txt`. Rebuild the downsampled files with `scripts/prepare-soil.py` if the cached source rasters are present.
