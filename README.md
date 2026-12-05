# learn.boy.dev

**An interactive atlas of invisible machines — hands-on isometric parks for learning how computer systems work by watching real workloads move through them.**

[![Live Site](https://img.shields.io/badge/Live-learn.boy.dev-c8f135?style=flat-square&logoColor=000)](https://learn.boy.dev)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE)
[![Stack](https://img.shields.io/badge/Stack-HTML%20%C2%B7%20CSS%20%C2%B7%20Canvas%202D%20%C2%B7%20Zero%20Dependencies-121814?style=flat-square)](#architecture--tech-highlights)

<p align="center">
  <img src="docs/screenshots/hero-memory-park.png" alt="learn.boy.dev Mac Memory Architecture interactive isometric park showing the data cart at Unified Memory with live GPU/ML pressure meters and Field Guide" width="100%" />
</p>

## Showcase

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/atlas-home.png" alt="learn.boy.dev editorial atlas landing page with animated CPU, Cache, Unified Memory, GPU, and SSD route diagram" width="100%" />
      <br />
      <sub><b>Learning Atlas</b> — Editorial landing page introducing each guided park and interactive route</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/pressure-swap.png" alt="Mac Memory Architecture Compression Yard stop showing parallel build workload, Yellow 71% memory pressure, and source-cited field guide" width="100%" />
      <br />
      <sub><b>Compression &amp; Pressure</b> — Switch workloads live to watch macOS reclaim, compress inactive pages, and spill to SSD swap</sub>
    </td>
  </tr>
</table>

## Park 01: Mac Memory Architecture

The flagship exhibit (`/mac-memory-arch/`) turns **Apple silicon unified memory** into an 8-stop walkable isometric system diagram:

1. **Workload Gate** — Virtual address spaces and working-set creation
2. **CPU Caches** — Core-local L1/L2 caches for hot instructions and data
3. **On-Chip Cache** — Shared system-level cache relieving DRAM bandwidth
4. **Unified Memory Reservoir** — Shared CPU/GPU/SoC physical memory pool without discrete VRAM copies
5. **GPU** — High-bandwidth parallel compute sharing the same memory budget
6. **Compression Yard** — In-RAM page compression for inactive dirty pages under pressure
7. **SSD Swap** — Backing store spillover when physical memory saturates
8. **Diagnosis** — Reading memory pressure and making practical RAM sizing decisions

## Key Features

- **Live Workload Scenarios** — Switch between *Everyday apps*, *Parallel build*, *Local GPU / ML*, and *Cold app reopen* to see pressure meters, data carts, and active routes respond immediately.
- **Guided Tour + Free-Roam Inspection** — Play, pause, step stop-by-stop, adjust playback speed (`½×`, `1×`, `2×`), pan/zoom the isometric canvas (keyboard & pointer accessible), and toggle *Follow cart* or *Signs*.
- **Source-First Field Guide** — Every stop pairs comparative model meters with *Under the Pavement* callouts, field notes, interactive **Knowledge Checks**, and an **Accuracy & Sources** ledger distinguishing published hardware facts from conceptual models.
- **Zero-Runtime-Dependency Static Site** — Pure HTML, CSS, and vanilla JavaScript with no trackers, no third-party scripts, and instant loading.

## Architecture & Tech Highlights

| Path | Purpose |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | Editorial atlas landing page and animated route preview |
| `mac-memory-arch/index.html` | Accessible split-pane park shell (isometric canvas, HUD, transport dock, Field Guide drawer, sources modal) |
| `mac-memory-arch/app.js` | Custom HTML5 Canvas 2D isometric renderer, animated data cart simulation, workload pressure model, and keyboard/touch controls |
| `Dockerfile` & `nginx.conf` | Lightweight static nginx container with `/healthz` check |

## Local Development

No compilation or Node.js tooling is required. Serve the repository root with any static HTTP server:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open **http://127.0.0.1:8000** (or jump directly to **http://127.0.0.1:8000/mac-memory-arch/**).

### Container Build

```sh
docker build -t learn-boy-dev .
docker run --rm -p 8080:80 learn-boy-dev
```

## License

Released under the [MIT License](LICENSE).
