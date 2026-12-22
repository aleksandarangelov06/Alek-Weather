# Frutiger theme (saved for later)

The first version of the redesigned Storm Center, from December 21, 2026: glossy 2000s glass over the live wind farm. It was set aside so the Storm Center would match the rest of the app, and kept as a starting point for a 2K or Frutiger Aero theme. Nothing here is part of the build.

## What makes the look

- **Title bars:** a blue gradient with a hard line across the middle, light above and dark below, plus a one-pixel highlight along the top edge. Red for urgent ones.
- **Glass beads:** the green play button and the red storm mark. A radial glow from below, with a pale oval highlight on the top half.
- **Leaning alert bars:** white, skewed 12 degrees, with a tag in red, orange or yellow.
- **Type:** Fira Sans Condensed, extra bold italic, in capitals.
- **Graph:** blue to violet to pink, like a radar's colors.

## What is here

- `StormCenter.css`: the page. The color and gloss recipes are all in this file.
- `StormSheet.css`: the phone's header, under `.sc-sheet-bar` and `.sc-sheet-title`.
- `StormCenterPage.jsx.txt` and `StormGraph.jsx.txt`: the markup those styles expect. They end in `.txt` so lint and the build skip them.
- Four screenshots.

## Bringing it back

1. Run `npm i @fontsource/fira-sans-condensed` and import `latin-800-italic.css` from it.
2. Add `**/fira-sans-condensed-latin-*.woff2` to `globPatterns` in `vite.config.js`, so the font works offline.
3. Put the styles behind a theme switch, the way `23-default-style.css` uses `data-style`.

The scenes themselves (`src/components/storm/skyPainter.js`, `skyShader.js` and `scenery/`: the wind farm, and since then a coast, mountains and a city) are still live in the app, so they aren't copied here.
