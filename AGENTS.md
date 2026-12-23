# NeoTris

Browser Tetris in plain JavaScript on Canvas 2D, Web Audio and the Gamepad API. Vite is only the dev server and bundler.

- Live: https://rafaelvasco.github.io/NeoTris/
- Repository: https://github.com/rafaelvasco/NeoTris (public, MIT)

## Hard rules

@.omp/RULES.md

## Commands

| Command | Use |
|---|---|
| `npm test` | Rules and input tests (`node:test`), under a second |
| `npm run build` | Production bundle in `dist/` (ignored by git) |
| `npm run dev` | Dev server, normally http://localhost:5173/ |

There is no linter, type checker or JavaScript language server. The check for a refactor is `npm test` plus `npm run build`; the tests do not import rendering, audio or scenes, so the build is what catches broken imports there.

The user often has the dev server running already, and Vite refuses to start a second one for the same project. Check port 5173 first and use the running server; never stop one you did not start.

For anything visible or interactive, use the `play-test` skill in `.omp/skills/play-test/`: it drives the real game in a browser, including a simulated gamepad.

## Architecture

| Path | Owns |
|---|---|
| `src/main.js` | Boot, frame loop, scene switching, audio unlock |
| `src/engine/pieces.js` | Piece ids, colors, shapes, SRS kick tables |
| `src/engine/game.js` | All rules and timing constants: gravity, lock, hold, T-spins, scoring |
| `src/input.js` | Keyboard and gamepad bindings, turned into `held` and `pressed` actions |
| `src/render.js` | View scaling, cached sprites and layers, board and panel drawing |
| `src/effects.js` | Particles, trails, shake, popups |
| `src/audio.js` | Synthesized sound effects and the music sequencer |
| `src/storage.js` | Settings and best score, localStorage key `neotris` |
| `src/scenes/` | `menu.js` and `play.js`, each with `enter`, `exit`, `update`, `render` |

Each frame: `input.poll()` -> `scene.update(dt, input)` -> `view.begin()` -> `scene.render()`. The play scene calls `game.step()` in slices of at most 1/120 s, then turns `game.drainEvents()` into sound and effects. The engine never calls outward; a new gameplay reaction is a new event handled in `PlayScene.handleEvents`.

## Invariants

- Grid coordinates are x right, y **down**: 10 x 40 cells, rows 20-39 visible. A cell holds the piece id, 0 when empty.
- SRS kick tables are written in the published y-up form and flipped once, by `flip()` in `pieces.js`. Never negate them anywhere else.
- `pressed` goes to the first slice of a frame only; otherwise one press rotates or drops several times.
- Lock delay, move resets and T-spin detection share `touched`, `resets`, `lowestY`, `lastWasRotation` and `lastKick`. Change any of them only together with a test.
- `shadowBlur` is too slow per block per frame. Glows are baked into sprites or `view.layer()`, which are rebuilt only when the scale changes.
- Drawing uses a virtual 1280x720 space. Pieces are clipped to the board; particles may leave it on purpose.
- The build uses `--base=./` because the site is served from `/NeoTris/`. Absolute asset URLs break it.
- `window.neotris` (the `app` object) exists only on the dev server.

## Decisions made by the user

- Keyboard: `A`/`D` move, `S` soft drop, `J` hard drop, `K`/`L` rotate left/right, `W` hold, `Enter` start and pause.
- Gamepad: D-Pad or left stick to move, D-Pad up or right shoulder to hard drop, West/South to rotate left/right, left shoulder to hold, Start to pause.
- Neon look with glow and particles, sound effects plus an original looping synth track.
- One mode: endless marathon with a starting level from 1 to 15.
- Nothing of a piece is drawn above the board frame, so a spawning piece shows only its lower row at first.

Changing a binding also means updating the menu legend in `src/scenes/menu.js`, the controls table in `README.md`, and `tests/input.test.js`.

## Release

Every push to `main` runs `.github/workflows/deploy.yml`: tests, build, then publish to GitHub Pages in about two minutes. A failing test blocks the release. Follow it with `gh run watch`, then check the live page. Commit messages follow `feat:`, `fix:`, `docs:`, `ci:`.

`docs/screenshot.png` is the README image; replace it when the look of the game changes noticeably.

## Known limits

- No touch controls: phones cannot play.
- Only Chromium has been tested, not Safari or Firefox.
- Browsers may keep audio blocked until a key press or click; a gamepad press alone may not unlock it. The menu then shows a hint.
- "Gamepad does not work on the live site" was once a stuck Chrome, fixed by restarting the browser. Check that `navigator.getGamepads()` lists the pad before looking for a bug here.

## Keeping this file useful

When a change makes a line here wrong, fix the line in the same commit. Add only what the code cannot tell you: decisions, invariants, traps.
