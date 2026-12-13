# Shadow Puffer

A pass-the-device party game. Whoever holds the puffer sees a fighter's blacked-out silhouette mid-move and has to name the character and the move before a hidden fuse pops. Hot-potato rules are inspired by Krillion's Puffer Party; silhouettes are made from Ultimate Frame Data's hitbox GIFs.

## Run it

Open `index.html` in a browser. It's one self-contained file, with no server or install needed.

In VS Code, the **Live Server** extension (right-click `index.html` → Open with Live Server) reloads the page whenever you save.

Move packs are stored in the browser's IndexedDB for whatever address the page runs from. A pack you loaded in the Claude artifact won't show up locally, so drop `smash.shadowpack.json` into the Move pack tab again.

## Project layout

```
index.html      built game (open this)
build.py        inlines src/moves.js and src/core.js into src/page.html, producing index.html
src/page.html   markup, styles, sample fighters, game loop, pack UI
src/core.js     GIF decoder, frame picking, background keying, silhouette cropping, UFD pack builder
src/moves.js    move names, groups and shorthand aliases (fsmash, nair, up b...)
```

Edit files in `src/`, then run `python3 build.py`. The UFD builder snippet is generated from the functions in `core.js`, so the game and the builder always share the same image code.

## How the pieces work

- **Answers:** characters and moves are compared after lowercasing and stripping punctuation, through alias lists, so "ZSS", "zero suit" and "Zero Suit Samus" all match. Moves match by group (Jab 1/2/3 are all "jab"), and each shadow can carry extra accepted names, such as a special's name.
- **Fuse:** random 10–30 s per round. It keeps burning across passes, and a human who receives the puffer with under 8 s left is bumped back to 8 s.
- **Rarity:** each shadow's solve rate on this device sets its tier (Common → Deep cut). Until a shadow has been seen 3 times, its tier is guessed from the move type. Tier points fill a 6-point heart meter.
- **Frame picking:** UFD GIFs sit on a flat gray background, and hitbox overlays are strongly saturated. The builder finds the first run of hitbox frames and takes the frame just after it, or the frame just before it when the hitbox lasts a long time (projectiles). It then keys out the background and keeps the main shape.
- **Storage:** packs live in IndexedDB, and settings and per-shadow stats live in localStorage.

## Ideas for next steps

- Online rooms, so friends can play from their own phones
- A daily mode with seven fixed shadows
- Building packs from a script instead of the browser console
