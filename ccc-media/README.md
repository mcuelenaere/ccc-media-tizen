# CCC Media

A Samsung TV (Tizen 4.0+) web app for browsing and playing talks from [media.ccc.de](https://media.ccc.de) — opening directly on **40C3** with the full Chaos Communication Congress archive (**39C3** back to **17C3** and **rC3**), all 470+ CCC conferences, live streams (`streaming.media.ccc.de`), and global search.

## Features

- **40C3 & full Congress archive** in the sidebar, plus an **All Conferences** browser and **Recent Uploads**.
- **Filter & sort** talks by newest, most popular, oldest, A–Z, duration, language, Congress day (`Day 1`–`Day 4`), or text filter.
- **Audio language & quality picker** per talk (e.g. switch between Original German and simultaneous English/French translations, 1080p HD / 576p SD).
- **Fullscreen TV player** with Samsung remote media key support (`Play/Pause`, `Rewind/FastForward` ±60s, `Left/Right` ±15s, speed `1×`–`2×`, live track switching, and automatic resume via `Continue Watching`).
- **Live Streams** tab pulling active rooms from `streaming.media.ccc.de/streams/v2.json` (uses native HLS or Samsung `webapis.avplay` on TV).

## Preview in a desktop browser

Because `api.media.ccc.de` supports CORS, you can run and test the app directly on your machine with arrow keys, `Enter`, and `Escape`:

```bash
python3 -m http.server 8080 -d app
# Open http://localhost:8080
```

## Build `.wgt`

```bash
./build.sh
```

Validates the JS and `config.xml` and creates `out/ccc-media-<version>.wgt` (unsigned).

## Install on Samsung TV

```bash
./deploy.sh tv-bureau.home
```

Builds the unsigned `.wgt`, streams it over SSH to the TV, and invokes `tvauth-cli install wgt` so `tv-authd` stages and re-signs it on-device (requires the `samsung-tv-debloat` suite installed on the TV).
