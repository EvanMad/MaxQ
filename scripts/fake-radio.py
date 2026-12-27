#!/usr/bin/env python3
"""Pretends to be a recording's radios, to try a live flight with nothing plugged in.

    python3 scripts/fake-radio.py data/example_two-computers.rpd /tmp/radio

Makes a serial port for each device in the recording, /tmp/radio-1, /tmp/radio-2 and so on, and prints
which is which. Each stays quiet until the app sends its start command, then sends what was
recorded, with the same gaps. What the app sends is printed. Stops at the end, or with Ctrl-C.

    --from 30     start 30 s in
    --speed 5     five times as fast

The ports aren't in the app's list. Give a device one from a script using gui.mjs:

    window.api.rockets.save([{ id: 'r', name: 'Test', devices: [
      { id: 'a', name: 'Reperix', driver: 'reperix', settings: {}, port: '/tmp/radio-1', usb: null, baud: 115200 }] }])

It only plays back: it can't answer a command. macOS and Linux only, and version 2 recordings.
"""
import argparse
import os
import pty
import select
import sqlite3
import time
import tty

DAY = 86_400


def seconds(ts):
    h, m, s = ts.split(":")
    return int(h) * 3600 + int(m) * 60 + float(s)


def load(path):
    """Each device's name and driver, and every message: (seconds from the first, device, bytes)."""
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    if db.execute("PRAGMA user_version").fetchone()[0] != 2:
        raise SystemExit(f"{path} isn't a version 2 recording")
    devices = {i: (name, driver) for i, name, driver in db.execute("SELECT id, name, driver FROM devices ORDER BY id")}
    messages, elapsed, before = [], 0, None
    for device, ts, raw in db.execute("SELECT device, ts, raw FROM frames ORDER BY id"):
        now = seconds(ts)
        if before is not None:
            elapsed += (now - before) % DAY  # receive times have no date
        before = now
        messages.append((elapsed, device, raw if isinstance(raw, bytes) else raw.encode("latin-1")))
    return devices, messages


def main():
    args = argparse.ArgumentParser(description="Pretends to be a recording's radios.")
    args.add_argument("recording")
    args.add_argument("port", help="where to make the ports, e.g. /tmp/radio")
    args.add_argument("--from", dest="start", type=float, default=0, help="seconds in to start from")
    args.add_argument("--speed", type=float, default=1)
    args = args.parse_args()

    devices, messages = load(args.recording)
    messages = [m for m in messages if m[0] >= args.start]
    radios, links = {}, []
    for n, (device, (name, driver)) in enumerate(devices.items(), 1):
        ours, theirs = pty.openpty()
        tty.setraw(theirs)
        os.set_blocking(ours, False)
        link = f"{args.port}-{n}"
        if os.path.islink(link):
            os.unlink(link)
        os.symlink(os.ttyname(theirs), link)
        links.append(link)
        radios[ours] = device
        print(f"{link}  {name} ({driver})", flush=True)

    started, begun = set(), None
    try:
        while messages:
            for radio in select.select(list(radios), [], [], 0.02)[0]:
                command = os.read(radio, 1000)
                print(f"{devices[radios[radio]][0]} was sent {command!r}", flush=True)
                started.add(radios[radio])
                begun = begun or time.monotonic()
            # Time runs from the first start command, for every device.
            while begun and messages and messages[0][0] - args.start <= (time.monotonic() - begun) * args.speed:
                _, device, raw = messages.pop(0)
                if device not in started:
                    continue
                try:
                    os.write(next(r for r, d in radios.items() if d == device), raw + b"\r\n")
                except BlockingIOError:
                    pass  # nothing is reading, as with a real radio
        time.sleep(1)
    except KeyboardInterrupt:
        pass
    finally:
        for link in links:
            os.unlink(link)


main()
