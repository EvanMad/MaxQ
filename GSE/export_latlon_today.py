import csv
import sqlite3
from datetime import date
from pathlib import Path

from parser import decode_payload

DB_PATH  = Path(__file__).parent / "packets.db"
OUT_PATH = Path(__file__).parent / f"latlon_{date.today().isoformat()}.csv"

conn = sqlite3.connect(DB_PATH)
rows = conn.execute("SELECT raw_hex FROM frames ORDER BY id").fetchall()
conn.close()

written = 0
with OUT_PATH.open("w", newline="") as f:
    writer = csv.writer(f)
    writer.writerow(["lat", "lon"])
    for (raw_hex,) in rows:
        try:
            d = decode_payload(bytes.fromhex(raw_hex))
            writer.writerow([f"{d['gpsLat']:.7f}", f"{d['gpsLng']:.7f}"])
            written += 1
        except (ValueError, KeyError):
            pass

print(f"Wrote {written} rows to {OUT_PATH}")
