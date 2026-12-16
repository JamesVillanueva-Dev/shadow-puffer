# Shadow Showdown

A pass-the-device party game with a night-arena fighting-game look. Whoever holds the bomb sees a Smash Ultimate fighter's blacked-out silhouette mid-move and has to name the character and the move before its hidden fuse blows. Hot-potato rules are inspired by Krillion's Puffer Party; silhouettes are made from Ultimate Frame Data's hitbox GIFs.

## Run it

The game loads its Smash Ultimate shadows from `packs/smash.shadowpack.json`, so serve the folder instead of opening the file:

```
python3 -m http.server      # then open http://localhost:8000
```

In VS Code, the **Live Server** extension (right-click `index.html` → Open with Live Server) works too, and reloads the page whenever you save.

Opened straight from disk (`file://`), the browser blocks the pack. The game then falls back to four made-up sample fighters and says so under the preview. It also falls back if the pack hasn't been built yet.

## The Smash pack

`packs/` is gitignored, and so are `fixtures/` and `.cache/`. The pack and the downloaded GIFs contain Nintendo game footage, and this repo may go public: **never commit pack files or GIFs.** To make the pack on a fresh clone:

```
brew install webp              # cwebp, for the reveal images
node scripts/build-pack.mjs    # 12 characters, about 3.5 MB
```

It builds the default 12 characters (Mario, Link, Kirby, Pikachu, Fox, Samus, Donkey Kong, Captain Falcon, Sonic, Cloud, Joker, Steve). For others, pass UFD page slugs: `node scripts/build-pack.mjs mario kirby --out packs/mine.shadowpack.json`. Per character it takes up to 16 moves (tilts, dash attack, smashes, aerials, specials), using the first GIF in each slot. It skips jabs, grabs, throws, dodges and info cards. Pages and GIFs are fetched one at a time with a pause between requests and cached in `.cache/ufd/`, so reruns download nothing. Moves whose shadow fails the checks are left out and listed. Each build also writes `packs/smash.report.json` with the frame used for every move.

Players can still add their own shadows in the **Move pack** tab, either by pasting a console builder on a UFD character page or by dropping GIFs in. They're kept in the browser's IndexedDB. **Shadows** on the Play tab picks Smash Ultimate, My move pack, or Both.

## Scripts

```
scripts/build-pack.mjs      builds packs/smash.shadowpack.json (needs cwebp)
scripts/contact-sheet.mjs   one PNG per character showing every shadow and its reveal image, for checking a pack by eye;
                            --old other.shadowpack.json puts an older pack's shadows beside them (needs Chrome)
scripts/fetch-fixtures.mjs  downloads the GIFs used to tune overlay removal into fixtures/
scripts/ufd.mjs             polite cached fetching and UFD page parsing, shared by the scripts
scripts/png.mjs             small PNG encoder and decoder for the scripts
```

## Project layout

```
index.html      built game (serve this folder and open it)
build.py        inlines src/moves.js, src/shadow.js and src/core.js into src/page.html, producing index.html
src/page.html   markup, styles, sample fighters, game loop, pack UI
src/shadow.js   pure RGBA image code: GIF decoding, frame picking, overlay removal, silhouette and crop (also used by Node)
src/core.js     browser-only glue: decoding other images, PNG/WebP encoding, the UFD console builder
src/moves.js    move names, groups, shorthand aliases (fsmash, nair, up b...) and the UFD move picker (also used by Node)
```

Edit files in `src/`, then run `python3 build.py`. The console builder on the Move pack tab is built from the functions in `moves.js`, `shadow.js` and `core.js`, and the Node scripts `require()` the same `moves.js` and `shadow.js`. The browser builder and `build-pack.mjs` therefore pick the same moves and frames and make pixel-identical silhouettes. Only the WebP encoders for the reveal images differ.

## How the pieces work

- **Answers:** characters and moves are compared after lowercasing and stripping punctuation, through alias lists, so "ZSS", "zero suit" and "Zero Suit Samus" all match. Moves match by group (Jab 1/2/3 are all "jab"), and each shadow can carry extra accepted names, such as a special's name.
- **Fuse:** random 10–30 s per round. It keeps burning across passes, and a human who receives the bomb with under 8 s left is bumped back to 8 s.
- **Rarity:** each shadow's solve rate on this device sets its tier (Common → Deep cut). Until a shadow has been seen 3 times, its tier is guessed from the move type. Tier points fill a 6-point heart meter.
- **Frame picking:** each frame is scored on a downscaled copy. The picker prefers the first frame after the hitboxes end, or the one before they start when they last a long time (projectiles). It skips frames where the fighter touches the edge, and tries the next candidates if a shadow fails its checks.
- **Overlay removal:** UFD draws on flat gray and stacks flat, translucent layers on it: white hurtboxes at about 30%, blue intangible hurtboxes, and hitbox, grab and other bubbles in palette colors at 50%. So every overlay patch is exactly the background plus some whole layers. A flood starts at the background and enters a flat patch only when its color is the color beside it with exactly one layer added or removed. It snaps to the exact layered color at each step, so errors never add up, and it steps over the thin capsule outlines and anti-aliased edges between patches. The fighter seen through an overlay is textured and never matches those exact colors, so the flood stops at the fighter's outline wherever the capsules are. Afterwards, thin leftovers that run along an overlay (rims, crosshairs) or are mostly faint afterimage rings are dropped, while thin parts of the fighter such as knives and swords stay. Moves that still come out as a circle or capsule, a plain blob, scattered pieces, or too small in their GIF are dropped.
- **Crisp output:** the mask is built from the full-resolution frame and scaled to 720 px on the long side. Edges are smoothed and supersampled, so the inside is solid and only the outermost edge is anti-aliased. The silhouette is a palette PNG, and the reveal image is a WebP of the same crop.
- **Storage:** your own packs live in IndexedDB; settings and per-shadow stats live in localStorage.

## Ideas for next steps

- Online rooms, so friends can play from their own phones
- A daily mode with seven fixed shadows
