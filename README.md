# MoonWatch

MoonWatch is a public page for the Moon as it is right now: phase, libration, distance, and where to look from your location. The layout follows NASA Goddard’s [2027 Moon Phases](https://svs.gsfc.nasa.gov/5691) film — a large Moon, an orbit inset, a small orientation dial, a distance bar in Earth diameters, and a monospace readout.

The ephemeris runs entirely in the browser with [astronomy-engine](https://github.com/cosinekitty/astronomy). Nothing about your place is stored or sent. Times are shown in your timezone, with Universal Time on the line below.

Moon imagery and data inspiration: [NASA's Scientific Visualization Studio](https://svs.gsfc.nasa.gov/5691).

## Run it

```bash
npm install
npm run dev
```

Open the local URL. `npm test` compares the geocentric numbers with NASA’s hourly 2027 table. `npm run build` writes a static site to `dist/`.

Add `?t=2027-01-10T14:00:00Z` to open the same instant as the reference still (a thin waxing crescent).

## Location

The page asks the browser for a location so altitude, azimuth, moonrise, moonset, and transit match your sky. That reading stays in memory on the device. If you deny it, or the browser has no location, the sky view uses Los Angeles.

## Pages at `/` and at `/moon/`

Asset URLs are relative, so the same `dist/` works at the root of a host and in a `/moon/` directory. The address needs a trailing slash (`/moon/`), the way a directory index is usually served. GitHub Pages does that redirect for you.

## GitHub Pages

Pushes to `main` run `.github/workflows/pages.yml`, which tests, builds, and deploys with GitHub’s Pages actions. The workflow grants the token `contents: read`, `pages: write`, and `id-token: write`, and it tries to turn Pages on with `actions/configure-pages` (`enablement: true`).

GitHub does not let the default `GITHUB_TOKEN` create a Pages site. If this repository has never had Pages switched on, open **Settings → Pages** once and set **Build and deployment → Source** to **GitHub Actions**, then re-run the failed **Deploy GitHub Pages** workflow. You do not need to change **Settings → Actions → General → Workflow permissions**; this workflow sets its own token permissions.

The project site will be at:

`https://lukedw09.github.io/Moon/`

GitHub’s project URL uses the repository name’s capitalization (`/Moon/`).

Do not add a `CNAME` file to this repository if `lukedw09.com` already points somewhere else. A CNAME here would try to claim a hostname, not a path.

## Point lukedw09.com/moon at it

Two ways. Both rely on the relative URLs, so you do not rebuild for the path.

**Copy the build** into the site that already serves lukedw09.com. Put the contents of `dist/` in that site’s `/moon/` directory (so `/moon/index.html` exists). A directory index or a trailing-slash redirect should answer `https://lukedw09.com/moon/`.

**Proxy the path** at the existing host, and leave Pages as the source of truth.

nginx:

```nginx
location /moon/ {
    proxy_pass https://lukedw09.github.io/Moon/;
    proxy_set_header Host lukedw09.github.io;
    proxy_ssl_server_name on;
}
```

On Cloudflare, a redirect or a Worker can fetch `https://lukedw09.github.io/Moon/` when the path starts with `/moon/`, and prefix that path onto `/Moon/`. Keep the visitor on `lukedw09.com` if you want the address bar to stay put; a plain redirect will show the `github.io` host instead.

## Accuracy

`npm test` walks all 8,760 hours in `test/fixtures/mooninfo_2027.json` (the SVS hourly table for 2027: phase, age, diameter, distance, J2000 right ascension and declination, sub-solar and sub-Earth points, and pole position angle) and prints the maximum absolute error. The assertions fail if a field drifts past a small tolerance.

Largest difference found against that table:

| Field | Max error |
| --- | --- |
| Illumination | 0.0095 percentage points |
| Age | 0.00092 days (about 1.3 minutes) |
| Apparent diameter | 0.32 arcseconds |
| Distance | 53 km |
| J2000 right ascension | 0.00016 hours |
| J2000 declination | 0.00087 degrees |
| Sub-solar longitude | 0.0079 degrees |
| Sub-solar latitude | 0.0026 degrees |
| Sub-Earth longitude | 0.0034 degrees |
| Sub-Earth latitude | 0.0030 degrees |
| Pole position angle | 0.0032 degrees |

The numbers come from astronomy-engine, not from a copy of the SVS table.

## Credits

- Moon color and elevation: [NASA SVS CGI Moon Kit](https://svs.gsfc.nasa.gov/4720) (LROC WAC color, LOLA elevation). Public domain. Reduced for the web; see `public/textures/ATTRIBUTION.txt`.
- Phase film this page is styled after: [SVS 5691](https://svs.gsfc.nasa.gov/5691).
- Feature names and coordinates: IAU Gazetteer of Planetary Nomenclature.
- Ephemeris: astronomy-engine, MIT license, © Don Cross.

The LRO mission badge is not used. No music.
