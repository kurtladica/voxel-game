# Sunny Acres

A small isometric voxel farming game. Till the grass, plant seeds, water the
plots, harvest when the crops sparkle, then sell the basket at the market and
invest in better seeds. A day/night cycle runs while you work, and the farm is
saved in your browser.

## Play

Live build: https://kurtladica.github.io/voxel-game/

GitHub Pages must be set to **Build and deployment → Source: GitHub Actions**
(Settings → Pages) for that address to serve the built game; the workflow in
`.github/workflows/deploy-pages.yml` builds and publishes it on every push to
`main`. While Pages is left on "Deploy from a branch", it serves this source
tree instead, and the browser cannot run the unbundled modules.

```sh
bun install
bun run dev
```

Open the printed URL. The server binds to `0.0.0.0` so it also works in a
Freebuff Cloud preview.

- **WASD / arrows** walk (screen-relative)
- **1–4** hoe, seeds, water, harvest
- **Click or drag** on a plot to use the tool
- **Click the pond** to refill the watering can
- **M** (or the Market button) buys seeds and sells produce
- **Scroll** zooms

Crops only grow while their soil is wet, so water them after planting.

## Code

- `src/main.js` — renderer, camera fit, input, day cycle, HUD, save/load
- `src/world.js` — voxel island, decorations, plots, crops, growth
- `src/player.js` — the little farmer and its walk animation
- `index.html`, `src/style.css` — HUD and toolbar

Built with [Three.js](https://threejs.org) and Vite; no assets, accounts or
backend are involved.

## Build

```sh
bun run build
```

The build produces `dist/`, served by the tiny Worker in `deploy.json` for
Freebuff Sites. Any static host can serve `dist/` directly.
