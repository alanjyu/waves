# waves

**waves** is a browser synthesizer at **https://waves.alanjyu.com/**, extracted from
alanjyu.com. Its sound engine, controls, and SCSS are self-contained.
Sound is generated with Web Audio; no audio samples are downloaded.

## Development and builds

Use Node.js 22 or later:

```sh
npm ci
npm run dev
```

- `npm run build`: compile `src/` into `docs/` with Parcel, matching alanjyu.com.
- `npm run publish`: rebuild `docs/` with absolute URLs for waves.alanjyu.com.
  This compiles files locally; it does not push to GitHub.

Keep `docs/CNAME` and the empty `docs/.nojekyll` file with the compiled output.
`.htmlnanorc` preserves the inline SVG paths that the controls update dynamically.
Click a piano key or press its keyboard shortcut to start audio; browsers require
a user gesture.

## GitHub Pages setup

1. Build locally with `npm run publish`, then commit the updated `docs/` output
   and source when ready to deploy.
2. In **Settings → Pages**, select **Deploy from a branch**, choose **main** and
   **/docs**, and save. Set the custom domain to **waves.alanjyu.com**.
3. Add a DNS **CNAME** record: name **waves**, target **alanjyu.github.io**.
   Keep the existing apex, `www`, and Clef records.
4. Enable **Enforce HTTPS** once its certificate is ready.
5. Verify the app, then publish the prepared `/synth/` redirect in alanjyu.com.

GitHub publishes the committed `docs/` files. No custom GitHub workflow or root
`scripts/` folder is needed. The CNAME file does not create a DNS record.

## Saved settings

The old `/synth/` URL transfers the saved sound settings, panel layout, active
tab, and theme through a one-time URL fragment. Existing settings at the new
origin take precedence. Imported settings are restored before the audio modules
load, and the migration fragment is then removed. The old origin's saved data
is retained. Existing `synth…` storage keys stay unchanged for compatibility.

## Source structure

- `src/index.html`: the app entry.
- `src/css/main.scss`: the stylesheet entry point and explicit cascade order.
- `src/css/abstracts/`: variables, breakpoints, and mixins; these emit no CSS.
- `src/css/base/`: reset, fonts, animations, and theme palettes.
- `src/css/layout/`: page structure, navigation, footer, and instrument layout.
- `src/css/components/`: displays, oscillators, filters, modulation, tabs,
  keyboard, effects, and hover styles.
- `src/js/main.js`: restores migrated settings before loading the instrument.
- `src/js/instrument.js`: connects the instrument, controls, and audio modules.
- `src/js/engine/`: native Web Audio synthesis and modulation.
- `src/js/display/`, `effects/`, and `oscillator/`: subsystem implementations.
- Other modules in `src/js/` handle the keyboard, knobs, storage, panels, and theme.
- `src/img/`: local assets; Basier fonts use the central host.

## Existing checks

Run `node tests/migration.mjs` to check saved-settings transfer and import order.
For native Web Audio checks, serve the repository root over HTTP and open
`tests/synth-engine.html` and `tests/synth-effects.html` in a browser. These checks
render offline audio and display their results. Tests remain outside `docs/`.
Engine usage is documented in [the engine README](src/js/engine/README.md).

Code is MIT licensed; see [LICENSE](LICENSE).

## Central fonts

Basier Square and Basier Circle use WOFF2 files from
https://pub.alanjyu.com/fonts/basier/ instead of bundled font copies. The unused
Novela face and legacy WOFF/TTF copies were removed. Font weights and family
names are unchanged, and each page preconnects to the font host.

The font folder allows anonymous CORS from https://alanjyu.com (including www),
https://clef.alanjyu.com, and https://waves.alanjyu.com, with `Vary: Origin`.
Localhost is intentionally excluded; local previews use system fallback fonts.
