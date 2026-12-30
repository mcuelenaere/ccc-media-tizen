# CCC Media

A Samsung TV (Tizen 4.0+) web app for browsing and playing talks from [media.ccc.de](https://media.ccc.de) — opening directly on **40C3** with the full Chaos Communication Congress archive (**39C3** back to **17C3** and **rC3**), all 470+ CCC conferences, live streams (`streaming.media.ccc.de`), and global search.

![CCC Media on Samsung TV](preview.png)

## Features

- **40C3 & full Congress archive** in the sidebar, plus an **All Conferences** browser and **Recent Uploads**.
- **Filter & sort** talks by newest, most popular, oldest, A–Z, duration, language, Congress day (`Day 1`–`Day 4`), or text filter.
- **Audio language & quality picker** per talk (switch between Original audio and simultaneous translations, 1080p HD / 576p SD).
- **WebVTT & SRT subtitles** rendered in a high-contrast TV overlay that automatically shifts above the player controls.
- **Fullscreen TV player** with Samsung remote media key support (`Play/Pause`, `Left/Right` ±15s with acceleration, `Rewind/FastForward` ±60s, speed `1×`–`2×`, live audio/quality/CC switching, `BACK` to hide OSD before exiting, and automatic resume via `Continue Watching`).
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

Install via [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) using the `.wgt` from [Releases](https://github.com/mcuelenaere/ccc-media-tizen/releases), or deploy directly over SSH on a TV running `samsung-tv-debloat` (`tv-authd` re-signs on-device):

```bash
./deploy.sh tv-living.home
```

## License

[MIT](LICENSE)
