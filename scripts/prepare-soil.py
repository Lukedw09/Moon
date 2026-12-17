#!/usr/bin/env python3
"""Build the downsampled Lunar Soil Explorer assets.

Reads public datasets from a cache directory (default /tmp/moondata) and writes
browser files under public/soil/. The raw downloads are not committed.

Cache files and the pages they come from:
  LDEM_4.IMG, LDEM_4.LBL
    LOLA GDR, 4 pixels per degree. PDS LRO-L-LOLA-4-GDR-V1.0.
    http://imbrium.mit.edu/DATA/LOLA_GDR/CYLINDRICAL/IMG/
  lpgrs_high1_elem_abundance_5deg.tab
    Lunar Prospector GRS elemental abundances, Prettyman et al. 2006.
    https://pds-geosciences.wustl.edu/lunar/lp-l-grs-5-elem-abundance-v1/lp_9001/data/
  hydrogenhd.txt
    Lunar Prospector neutron spectrometer hydrogen, half-degree bins.
    Feldman et al., JGR 2001.
    https://pds-geosciences.wustl.edu/missions/lunarp/reduced/hydrogenhd.txt
  lroc_color_poles_8k.tif
    NASA SVS CGI Moon Kit, LROC WAC color mosaic, 8192×4096.
    https://svs.gsfc.nasa.gov/4720/
  GeoUnits.shp from the USGS unified geologic map GIS zip
    Fortezzo, Spudis, and Harrel, 2020. CC0.
    https://astrogeology.usgs.gov/search/map/unified_geologic_map_of_the_moon_1_5m_2020
  MOON_nomenclature_center_pts.shp
    IAU Gazetteer of Planetary Nomenclature.
    https://planetarynames.wr.usgs.gov/Page/MOON/target
"""

from __future__ import annotations

import json
import math
import struct
import subprocess
from collections import Counter
from pathlib import Path

import numpy as np
import shapefile
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path("/tmp/moondata")
OUT = ROOT / "public" / "soil"
DATA = OUT / "data"
TILES = OUT / "tiles" / "wac"
GEO_SHP = (
    CACHE
    / "geo"
    / "Unified_Geologic_Map_of_the_Moon_GIS"
    / "Lunar_GIS"
    / "Shapefiles"
    / "GeoUnits.shp"
)
GAZ_SHP = CACHE / "gaz" / "MOON_nomenclature_center_pts.shp"
R_M = 1_737_400.0

# USGS unit symbol → plain-language kind. Kinds follow the map's own unit names.
KIND_OF = {
    "Em": "mare",
    "Im1": "mare",
    "Im2": "mare",
    "Imd": "mare",
    "Id": "mantling",
    "Cc": "crater",
    "Ccc": "crater",
    "Csc": "crater",
    "Ec": "crater",
    "Ecc": "crater",
    "Esc": "crater",
    "Ic": "crater",
    "Ic1": "crater",
    "Ic2": "crater",
    "Icc": "crater",
    "Icf": "crater",
    "Iic": "crater",
    "Isc": "crater",
    "Nc": "crater",
    "pNc": "crater",
    "It": "highland",
    "Nt": "highland",
    "pNt": "highland",
    "INt": "highland",
    "Itd": "highland",
    "Ib": "basin",
    "Ibm": "basin",
    "Nb": "basin",
    "Nbl": "basin",
    "Nbm": "basin",
    "Nbsc": "basin",
    "pNb": "basin",
    "pNbm": "basin",
    "Iohi": "basin",
    "Ioho": "basin",
    "Iohs": "basin",
    "Iom": "basin",
    "Iork": "basin",
    "Iorm": "basin",
    "Iia": "basin",
    "Iiap": "basin",
    "Iif": "basin",
    "Nnj": "basin",
    "Ig": "basin",
    "Ip": "plains",
    "INp": "plains",
    "Np": "plains",
    "Ntp": "plains",
    "EIp": "plains",
}

KIND_COPY = {
    "mare": {
        "plain": "Dark lava plain",
        "sentence": "This is mare basalt: dark lava that flooded a low basin and froze into a smooth plain.",
        "color": "#2a3f66",
    },
    "mantling": {
        "plain": "Dark volcanic ash",
        "sentence": "The map calls this a dark mantling deposit: volcanic ash draped over the ground, not a lava sea.",
        "color": "#6a3050",
    },
    "crater": {
        "plain": "Crater rubble",
        "sentence": "An impact smashed this rock and threw it outward. Much of that rubble began as bright highland crust.",
        "color": "#c2b39a",
    },
    "highland": {
        "plain": "Bright highland rock",
        "sentence": "This is the old, bright lunar crust. It is lighter in color than the lava plains and crowded with craters.",
        "color": "#e6d2b0",
    },
    "basin": {
        "plain": "Highland rock from a giant impact",
        "sentence": "A giant impact basin shattered this highland crust and tossed it across the ground. It is not a dark lava plain.",
        "color": "#c4845a",
    },
    "plains": {
        "plain": "Smooth plains",
        "sentence": "The geologic map marks smooth plains here. They are not labeled as the dark mare lavas.",
        "color": "#d7c07a",
    },
}


def wrap180(lon: float) -> float:
    return (lon + 180.0) % 360.0 - 180.0


def load_elevation() -> np.ndarray:
    raw = np.fromfile(CACHE / "LDEM_4.IMG", dtype="<i2")
    if raw.size != 720 * 1440:
        raise SystemExit(f"LDEM_4 has {raw.size} samples, expected {720 * 1440}")
    grid = raw.reshape(720, 1440)
    # PDS grid: row 0 is north, column 0 is longitude 0.125° E, center longitude 180°.
    # Roll so column 0 is longitude −179.875°, matching the color mosaic (longitude 0 at center).
    return np.roll(grid, -720, axis=1)


def sample_center(grid: np.ndarray, lat: float, lon: float) -> int:
    width = grid.shape[1]
    row = int(round((lat - 89.875) / -0.25))
    col = int(round((wrap180(lon) - -179.875) / 0.25))
    row = max(0, min(grid.shape[0] - 1, row))
    col %= width
    return int(grid[row, col])


def paint_rect(
    grid: np.ndarray,
    min_lat: float,
    max_lat: float,
    min_lon: float,
    max_lon: float,
    value: int,
) -> None:
    height, width = grid.shape
    dlat = 180.0 / height
    dlon = 360.0 / width
    row0 = int(math.floor((90.0 - max_lat) / dlat))
    row1 = int(math.ceil((90.0 - min_lat) / dlat))
    row0 = max(0, row0)
    row1 = min(height, max(row0 + 1, row1))
    west = wrap180(min_lon)
    east = wrap180(max_lon)
    spans = [(west, east)] if west <= east else [(-180.0, east), (west, 180.0)]
    # A cell that truly covers the whole globe (the polar cap row) has a ~360° span.
    if max_lon - min_lon >= 359.0:
        spans = [(-180.0, 180.0)]
    for a, b in spans:
        col0 = int(math.floor((a + 180.0) / dlon))
        col1 = int(math.ceil((b + 180.0) / dlon))
        col0 = max(0, col0)
        col1 = min(width, max(col0 + 1, col1))
        grid[row0:row1, col0:col1] = value


def load_chemistry() -> tuple[np.ndarray, np.ndarray]:
    feo = np.full((360, 720), 65535, dtype=np.uint16)
    tio = np.full((360, 720), 65535, dtype=np.uint16)
    with open(CACHE / "lpgrs_high1_elem_abundance_5deg.tab", encoding="ascii") as handle:
        for line in handle:
            parts = line.split()
            if len(parts) < 13:
                continue
            min_lat, max_lat, min_lon, max_lon = map(float, parts[1:5])
            ti = float(parts[11]) * 100.0  # g/g → wt%
            fe = float(parts[12]) * 100.0
            if not math.isfinite(fe) or not math.isfinite(ti) or fe < 0 or ti < 0:
                continue
            paint_rect(feo, min_lat, max_lat, min_lon, max_lon, int(round(fe * 100)))
            paint_rect(tio, min_lat, max_lat, min_lon, max_lon, int(round(ti * 100)))
    return feo, tio


def load_hydrogen() -> tuple[np.ndarray, dict]:
    grid = np.full((360, 720), 65535, dtype=np.uint16)
    with open(CACHE / "hydrogenhd.txt", encoding="ascii") as handle:
        for line in handle:
            if not line.strip() or line.startswith("#"):
                continue
            bits = [part.strip() for part in line.split(",")]
            if len(bits) != 5 or any(ch in bits[4] for ch in "*abcdefghijklmnopqrstuvwxyz"):
                continue
            min_lat, max_lat, min_lon, max_lon, ppm = (float(part) for part in bits)
            if not math.isfinite(ppm) or ppm < 0:
                continue
            paint_rect(grid, min_lat, max_lat, min_lon, max_lon, int(round(ppm)))
    lat = 90.0 - (np.arange(360) + 0.5) * 0.5
    ordinary = grid[np.abs(lat) < 50]
    ordinary = ordinary[ordinary != 65535]
    polar = grid[np.abs(lat) >= 70]
    polar = polar[polar != 65535]
    background = float(np.median(ordinary))
    # "Higher than usual" starts above the mid-latitude spread, not at a guessed ice percent.
    high = float(np.percentile(ordinary, 95))
    stats = {
        "ordinaryPpm": round(background, 1),
        "highPpm": round(high, 1),
        "polarMedianPpm": round(float(np.median(polar)), 1),
        "maxPpm": int(grid[grid != 65535].max()),
        "poleLatitude": 70,
    }
    return grid, stats


def build_geology() -> tuple[np.ndarray, list[dict]]:
    reader = shapefile.Reader(str(GEO_SHP))
    units = []
    id_of: dict[str, int] = {}
    for rec in reader.iterRecords():
        symbol = (rec[0] or "").strip()
        if not symbol or symbol in id_of:
            continue
        kind = KIND_OF.get(symbol, "plains")
        copy = KIND_COPY[kind]
        unit_id = len(units) + 1
        id_of[symbol] = unit_id
        units.append(
            {
                "id": unit_id,
                "symbol": symbol,
                "name": (rec[1] or "").strip(),
                "age": (rec[2] or "").strip(),
                "kind": kind,
                "plain": copy["plain"],
                "sentence": copy["sentence"],
                "color": copy["color"],
            }
        )
    unknown = sorted({(rec[0] or "").strip() for rec in shapefile.Reader(str(GEO_SHP)).iterRecords()} - set(KIND_OF))
    if unknown:
        raise SystemExit(f"USGS units with no kind: {unknown}")

    case = " ".join(f"WHEN '{symbol}' THEN {uid}" for symbol, uid in id_of.items())
    gpkg = CACHE / "geounits.gpkg"
    tif = CACHE / "rock.tif"
    if gpkg.exists():
        gpkg.unlink()
    sql = (
        "SELECT *, "
        f"CASE FIRST_Unit {case} ELSE 0 END AS unit_id "
        "FROM GeoUnits ORDER BY AREA_GEO DESC"
    )
    subprocess.check_call(
        [
            "ogr2ogr",
            "-f",
            "GPKG",
            str(gpkg),
            str(GEO_SHP),
            "-dialect",
            "SQLITE",
            "-sql",
            sql,
        ]
    )
    if tif.exists():
        tif.unlink()
    west, east = -math.pi * R_M, math.pi * R_M
    south, north = -math.pi * R_M / 2, math.pi * R_M / 2
    subprocess.check_call(
        [
            "gdal_rasterize",
            "-a",
            "unit_id",
            "-ot",
            "Byte",
            "-a_nodata",
            "0",
            "-ts",
            "1440",
            "720",
            "-te",
            str(west),
            str(south),
            str(east),
            str(north),
            str(gpkg),
            str(tif),
        ]
    )
    import rasterio

    with rasterio.open(tif) as src:
        grid = src.read(1).astype(np.uint8)
    if grid.shape != (720, 1440):
        raise SystemExit(f"rock grid shape {grid.shape}")
    return grid, units


def build_names() -> list[dict]:
    keep = {
        "Crater, craters": "crater",
        "Mare, maria": "region",
        "Oceanus, oceani": "region",
        "Sinus, sinūs": "region",
        "Lacus, lacūs": "region",
        "Palus, paludes": "region",
        "Planitia, planitiae": "region",
        "Mons, montes": "region",
    }
    reader = shapefile.Reader(str(GAZ_SHP))
    out = []
    for rec in reader.iterRecords():
        kind = keep.get(rec["type"])
        if kind is None:
            continue
        diameter = float(rec["diameter"] or 0)
        if kind == "crater" and diameter < 8:
            continue
        if kind == "region" and rec["type"].startswith("Mons") and diameter < 30:
            continue
        west = wrap180(float(rec["min_lon"]))
        east = wrap180(float(rec["max_lon"]))
        span = float(rec["max_lon"]) - float(rec["min_lon"])
        if span >= 359:
            west, east = -180.0, 180.0
        out.append(
            {
                "name": rec["name"].strip(),
                "kind": kind,
                "lat": round(float(rec["center_lat"]), 4),
                "lon": round(wrap180(float(rec["center_lon"])), 4),
                "diameter": round(diameter, 2),
                "west": round(west, 4),
                "east": round(east, 4),
                "south": round(float(rec["min_lat"]), 4),
                "north": round(float(rec["max_lat"]), 4),
            }
        )
    out.sort(key=lambda item: (-item["diameter"], item["name"]))
    return out


def lerp(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def ramp(stops: list[tuple[float, tuple[int, int, int]]], value: float, lo: float, hi: float) -> tuple[int, int, int]:
    t = 0 if hi == lo else max(0.0, min(1.0, (value - lo) / (hi - lo)))
    for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
        if t <= p1:
            span = p1 - p0
            u = 0 if span == 0 else (t - p0) / span
            return lerp(c0, c1, u)
    return stops[-1][1]


FEO_STOPS = [(0.0, (214, 196, 166)), (0.45, (166, 112, 74)), (1.0, (62, 32, 28))]
TIO_STOPS = [(0.0, (214, 206, 190)), (0.4, (90, 150, 156)), (1.0, (18, 58, 72))]
ELEV_STOPS = [(0.0, (36, 64, 112)), (0.45, (120, 116, 108)), (0.7, (196, 176, 140)), (1.0, (250, 244, 236))]


def colorize_scalar(grid: np.ndarray, scale: float, nodata: int, lo: float, hi: float, stops) -> Image.Image:
    height, width = grid.shape
    rgb = np.zeros((height, width, 3), dtype=np.uint8)
    values = grid.astype(np.float64) * scale
    valid = grid != nodata
    # Vectorized piecewise ramp.
    t = np.clip((values - lo) / (hi - lo), 0, 1)
    cols = np.zeros_like(rgb)
    for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
        span = p1 - p0
        u = np.clip((t - p0) / span, 0, 1) if span else np.zeros_like(t)
        band = (t >= p0) & (t <= p1 if p1 < 1 else t <= p1 + 1e-9)
        color = (np.array(c0) + (np.array(c1) - np.array(c0)) * u[..., None]).astype(np.uint8)
        cols[band] = color[band]
    rgb[valid] = cols[valid]
    rgb[~valid] = (40, 40, 40)
    return Image.fromarray(rgb, "RGB")


def colorize_rock(grid: np.ndarray, units: list[dict]) -> Image.Image:
    color_of = {0: (26, 26, 28)}
    for unit in units:
        hex_color = unit["color"].lstrip("#")
        color_of[unit["id"]] = tuple(int(hex_color[i : i + 2], 16) for i in (0, 2, 4))
    palette = np.zeros((256, 3), dtype=np.uint8)
    for key, rgb in color_of.items():
        palette[key] = rgb
    rgb = palette[grid]
    return Image.fromarray(rgb, "RGB")


def build_tiles(image: Image.Image) -> None:
    if image.size != (8192, 4096):
        raise SystemExit(f"expected 8192×4096 mosaic, got {image.size}")
    if TILES.exists():
        for child in TILES.rglob("*"):
            if child.is_file():
                child.unlink()
    for z in range(4):
        nx = 2 << z
        ny = 1 << z
        tw = image.width // nx
        th = image.height // ny
        for y in range(ny):
            for x in range(nx):
                crop = image.crop((x * tw, y * th, (x + 1) * tw, (y + 1) * th))
                if crop.size != (512, 512):
                    crop = crop.resize((512, 512), Image.Resampling.LANCZOS)
                dest = TILES / str(z) / str(x)
                dest.mkdir(parents=True, exist_ok=True)
                crop.save(dest / f"{y}.jpg", "JPEG", quality=78, optimize=True)
    preview = image.resize((1024, 512), Image.Resampling.LANCZOS)
    preview.save(OUT / "tiles" / "preview.jpg", "JPEG", quality=76, optimize=True)


def edge_value(grid: np.ndarray, lat: float, lon: float, nodata: int) -> int:
    height, width = grid.shape
    dlat = 180.0 / height
    dlon = 360.0 / width
    row = int(math.floor((90.0 - lat) / dlat))
    col = int(math.floor((wrap180(lon) + 180.0) / dlon))
    row = max(0, min(height - 1, row))
    col %= width
    value = int(grid[row, col])
    return value


def main() -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    print("elevation")
    elevation = load_elevation()
    elevation.tofile(DATA / "elevation.i16")
    apollo11 = sample_center(elevation, 0.674, 23.473) * 0.5
    tycho = sample_center(elevation, -43.3, -11.22) * 0.5
    spa = sample_center(elevation, -53.0, -169.0) * 0.5
    print(f"  Apollo 11 {apollo11:.0f} m, Tycho {tycho:.0f} m, SPA {spa:.0f} m")
    if not (-6000 < apollo11 < 500):
        raise SystemExit("Apollo 11 elevation is outside the mare basin range")
    if not (spa < -4000):
        raise SystemExit("South Pole–Aitken sample is not a deep basin; the longitude roll is wrong")

    print("chemistry")
    feo, tio = load_chemistry()
    feo.tofile(DATA / "feo.u16")
    tio.tofile(DATA / "tio2.u16")
    fe_a11 = edge_value(feo, 0.674, 23.473, 65535) / 100
    fe_tycho = edge_value(feo, -43.3, -11.22, 65535) / 100
    print(f"  FeO Apollo 11 {fe_a11:.2f} wt%, Tycho {fe_tycho:.2f} wt%")
    if fe_a11 < 10 or fe_tycho > fe_a11:
        raise SystemExit("FeO map does not show mare iron above the Tycho highlands")

    print("hydrogen")
    hydrogen, hydrogen_stats = load_hydrogen()
    hydrogen.tofile(DATA / "hydrogen.u16")
    print(" ", hydrogen_stats)

    print("geology")
    rock, units = build_geology()
    rock.tofile(DATA / "rock.u8")
    by_id = {unit["id"]: unit for unit in units}
    a11_unit = by_id.get(int(rock[int((90 - 0.674) / 0.25), int((23.473 + 180) / 0.25)]))
    tycho_row = int((90 - (-43.3)) / 0.25)
    tycho_col = int((-11.22 + 180) / 0.25)
    tycho_unit = by_id.get(int(rock[tycho_row, tycho_col]))
    print("  Apollo 11", a11_unit["symbol"] if a11_unit else None, "Tycho", tycho_unit["symbol"] if tycho_unit else None)
    if not a11_unit or a11_unit["kind"] != "mare":
        raise SystemExit("Apollo 11 did not land on a mare unit in the raster")
    if not tycho_unit or tycho_unit["kind"] != "crater":
        raise SystemExit("Tycho did not rasterize as crater material")

    print("names")
    names = build_names()
    (DATA / "names.json").write_text(json.dumps(names, separators=(",", ":")), encoding="utf-8")
    print(f"  {len(names)} names", Counter(item["kind"] for item in names))

    print("overlays")
    colorize_rock(rock, units).save(DATA / "overlay-rock.png", optimize=True)
    colorize_scalar(feo, 0.01, 65535, 2, 20, FEO_STOPS).save(DATA / "overlay-feo.png", optimize=True)
    colorize_scalar(tio, 0.01, 65535, 0, 8, TIO_STOPS).save(DATA / "overlay-tio2.png", optimize=True)
    colorize_scalar(elevation, 0.5, -999999, -7000, 8000, ELEV_STOPS).save(DATA / "overlay-elevation.png", optimize=True)

    print("tiles")
    Image.MAX_IMAGE_PIXELS = None
    mosaic = Image.open(CACHE / "lroc_color_poles_8k.tif").convert("RGB")
    build_tiles(mosaic)

    meta = {
        "version": 1,
        "elevation": {
            "file": "elevation.i16",
            "width": 1440,
            "height": 720,
            "dtype": "int16",
            "scale": 0.5,
            "registration": "center",
            "lat0": 89.875,
            "lon0": -179.875,
            "dlat": -0.25,
            "dlon": 0.25,
            "unit": "m",
        },
        "feo": {
            "file": "feo.u16",
            "width": 720,
            "height": 360,
            "dtype": "uint16",
            "scale": 0.01,
            "nodata": 65535,
            "registration": "edge",
            "dlat": 0.5,
            "dlon": 0.5,
            "unit": "wt%",
        },
        "tio2": {
            "file": "tio2.u16",
            "width": 720,
            "height": 360,
            "dtype": "uint16",
            "scale": 0.01,
            "nodata": 65535,
            "registration": "edge",
            "dlat": 0.5,
            "dlon": 0.5,
            "unit": "wt%",
        },
        "rock": {
            "file": "rock.u8",
            "width": 1440,
            "height": 720,
            "dtype": "uint8",
            "nodata": 0,
            "registration": "edge",
            "dlat": 0.25,
            "dlon": 0.25,
        },
        "hydrogen": {
            "file": "hydrogen.u16",
            "width": 720,
            "height": 360,
            "dtype": "uint16",
            "nodata": 65535,
            "registration": "edge",
            "dlat": 0.5,
            "dlon": 0.5,
            "unit": "ppm",
            **hydrogen_stats,
        },
        "tiles": {"maxZ": 3, "size": 512, "preview": "tiles/preview.jpg"},
        "ramps": {
            "feo": {"min": 2, "max": 20, "label": "FeO wt%", "stops": ["#d6c4a6", "#a6704a", "#3e201c"]},
            "tio2": {"min": 0, "max": 8, "label": "TiO2 wt%", "stops": ["#d6cebe", "#5a969c", "#123a48"]},
            "elevation": {"min": -7000, "max": 8000, "label": "Elevation m", "stops": ["#244070", "#78746c", "#c4b08c", "#faf4ec"]},
        },
        "units": units,
    }
    (DATA / "meta.json").write_text(json.dumps(meta), encoding="utf-8")
    print("done")


if __name__ == "__main__":
    main()
