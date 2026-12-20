"""
export_gps_today.py
Export GPS coordinates from data/packets.db to data/gps_<today>.csv.
"""

import csv
import sqlite3
import sys
from datetime import date

from parser import DATA_DIR, decode_payload

DB_PATH  = DATA_DIR / "packets.db"
OUT_PATH = DATA_DIR / f"gps_{date.today().isoformat()}.csv"

def main():
    conn = sqlite3.connect(DB_PATH)
    cur  = conn.cursor()
    cur.execute("SELECT ts, raw_hex, rssi, snr FROM frames ORDER BY id")
    rows = cur.fetchall()
    conn.close()

    written = 0
    with OUT_PATH.open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["ts", "gpsLat", "gpsLng", "altitude", "speed", "gpsSats", "gpsHdop", "rssi", "snr"])
        for ts, raw_hex, rssi, snr in rows:
            try:
                payload = bytes.fromhex(raw_hex)
                d = decode_payload(payload)
                writer.writerow([
                    ts,
                    f"{d['gpsLat']:.7f}",
                    f"{d['gpsLng']:.7f}",
                    d["altitude"],
                    d["speed"],
                    d["gpsSats"],
                    d["gpsHdop"],
                    rssi,
                    snr,
                ])
                written += 1
            except (ValueError, KeyError):
                pass

    print(f"Wrote {written} rows to {OUT_PATH}")

if __name__ == "__main__":
    main()
