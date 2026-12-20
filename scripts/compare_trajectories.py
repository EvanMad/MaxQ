"""
compare_trajectories.py
Compare two GPS trajectory CSVs, normalising different column formats to (lat, lon) pairs.

Supported formats detected automatically:
  - gps_*.csv   : columns ts, gpsLat, gpsLng, ...  (rich format)
  - latlon_*.csv: columns lat, lon                  (minimal format)
"""

import csv
import math
import sys
from pathlib import Path

DATA_DIR    = Path(__file__).resolve().parent.parent / "data"
GPS_FILE    = DATA_DIR / "gps_2026-06-19.csv"
LATLON_FILE = DATA_DIR / "latlon_2026-06-19.csv"

EARTH_R = 6_371_000  # metres


def haversine(lat1, lon1, lat2, lon2):
    φ1, φ2 = math.radians(lat1), math.radians(lat2)
    dφ = math.radians(lat2 - lat1)
    dλ = math.radians(lon2 - lon1)
    a = math.sin(dφ / 2) ** 2 + math.cos(φ1) * math.cos(φ2) * math.sin(dλ / 2) ** 2
    return 2 * EARTH_R * math.asin(math.sqrt(a))


def load(path: Path) -> list[tuple[float, float]]:
    """Load a CSV as (lat, lon) pairs regardless of column naming."""
    points = []
    with path.open() as f:
        reader = csv.DictReader(f)
        headers = reader.fieldnames or []

        # Detect format
        if "gpsLat" in headers and "gpsLng" in headers:
            lat_col, lon_col = "gpsLat", "gpsLng"
            fmt = "rich (ts, gpsLat, gpsLng, altitude, speed, …)"
        elif "lat" in headers and "lon" in headers:
            lat_col, lon_col = "lat", "lon"
            fmt = "minimal (lat, lon)"
        else:
            raise ValueError(f"Unrecognised columns in {path.name}: {headers}")

        print(f"  {path.name}: {fmt}")
        for row in reader:
            try:
                points.append((float(row[lat_col]), float(row[lon_col])))
            except (ValueError, KeyError):
                pass
    return points


def compare(a: list, b: list):
    if len(a) != len(b):
        print(f"\nRow count mismatch: {len(a)} vs {len(b)}")
        n = min(len(a), len(b))
    else:
        print(f"\nRow count: {len(a)} (identical)")
        n = len(a)

    diffs = [haversine(*a[i], *b[i]) for i in range(n)]
    max_d  = max(diffs)
    mean_d = sum(diffs) / n
    nonzero = sum(1 for d in diffs if d > 0.001)

    print(f"Point-wise distance (haversine):")
    print(f"  mean : {mean_d:.4f} m")
    print(f"  max  : {max_d:.4f} m")
    print(f"  rows differing >1 mm: {nonzero}")

    if max_d < 0.001:
        print("\nResult: trajectories are IDENTICAL")
    else:
        print("\nResult: trajectories DIFFER")


def main():
    print("Loading trajectory files:")
    a = load(GPS_FILE)
    b = load(LATLON_FILE)
    compare(a, b)


if __name__ == "__main__":
    main()
