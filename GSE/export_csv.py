#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""
export_csv.py
Export all decoded telemetry fields from a packets.db (frames table) to CSV.

Usage:
    uv run export_csv.py [db_path] [out_path]
    ./export_csv.py [db_path] [out_path]

Defaults to packets.db in this directory and packets_<today>.csv for output.
"""

import csv
import sqlite3
import sys
from datetime import date
from pathlib import Path

from parser import FIELD_ORDER, decode_payload

DEFAULT_DB  = Path(__file__).parent / "packets.db"
DEFAULT_OUT = Path(__file__).parent / f"packets_{date.today().isoformat()}.csv"


def main():
    db_path  = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_DB
    out_path = Path(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_OUT

    conn = sqlite3.connect(db_path)
    cur  = conn.cursor()
    cur.execute("SELECT ts, raw_hex, rssi, snr FROM frames ORDER BY id")
    rows = cur.fetchall()
    conn.close()

    written = 0
    skipped = 0
    with out_path.open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["ts", "rssi", "snr"] + FIELD_ORDER + ["raw_hex"])
        for ts, raw_hex, rssi, snr in rows:
            try:
                payload = bytes.fromhex(raw_hex)
                d = decode_payload(payload)
            except ValueError:
                skipped += 1
                continue

            row = [ts, rssi, snr]
            for k in FIELD_ORDER:
                v = d[k]
                row.append(f"{v:.7f}" if k in ("gpsLat", "gpsLng") else v)
            row.append(raw_hex)
            writer.writerow(row)
            written += 1

    print(f"Wrote {written} rows to {out_path} ({skipped} skipped)")


if __name__ == "__main__":
    main()
