# NeoTris

Browser Tetris in plain JavaScript on Canvas 2D, Web Audio and the Gamepad API. Vite is only the dev server and bundler.

- Live: https://rafaelvasco.github.io/NeoTris/
- Repository: https://github.com/rafaelvasco/NeoTris (public, MIT)

## Hard rules

@.omp/RULES.md

## Commands

| Command | Use |
|---|---|
|`npm test`|Rules, training advice and input tests (`node:test`), under a second|
|`npm run build`|Production bundle and service worker in `dist/` (ignored by git)|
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
|`src/engine/advisor.js`|Training advice: placement search and board rating|
|`src/modes.js`|Table of game modes: engine options, song, record, numbers shown|
|`src/input.js`|Keyboard and gamepad bindings, turned into `held` and `pressed` actions; merges in touch|
|`src/touch.js`|Pointer events: on-screen buttons, board gestures, menu taps|
|`src/controls.js`|Placement and drawing of the on-screen buttons|
| `src/render.js` | View scaling, cached sprites and layers, board and panel drawing |
| `src/effects.js` | Particles, trails, shake, popups |
|`src/audio.js`|Synthesized sound effects, the songs and their sequencer|
|`src/storage.js`|Settings and records, localStorage key `neotris`|
|`public/`|Web app manifest and icons, copied to the site root as they are|
|`src/sw.js`|Service worker for offline play; `tools/build-sw.js` adds the release's page and asset list after the Vite build|
| `src/scenes/` | `menu.js` and `play.js`, each with `enter`, `exit`, `update`, `render` |

Each frame: `input.poll()` -> `scene.update(dt, input)` -> `view.begin()` -> `scene.render()`. The play scene calls `game.step()` in slices of at most 1/120 s, then turns `game.drainEvents()` into sound and effects. The engine never calls outward; a new gameplay reaction is a new event handled in `PlayScene.handleEvents`.

## Invariants

- Grid coordinates are x right, y **down**: 10 x 40 cells, rows 20-39 visible. A cell holds the piece id, 0 when empty.
- SRS kick tables are written in the published y-up form and flipped once, by `flip()` in `pieces.js`. Never negate them anywhere else.
- `pressed` goes to the first slice of a frame only; otherwise one press rotates or drops several times.
- Lock delay, move resets and T-spin detection share `touched`, `resets`, `lowestY`, `lastWasRotation` and `lastKick`. Change any of them only together with a test.
- A mode is a row in `src/modes.js`. Scenes and engine read its fields and options; they never compare mode ids.
- `advisor.js` recognizes a new piece by `game.current` being a new object: the engine must keep moving a piece in place and create one per spawn.
- The advisor searches one piece deeper per frame and shows nothing until it is done, so frames stay fast and the mark never jumps. Every spot it marks must be reachable with moves, rotations and a hard drop from where the piece is.
- The published BCTS weights in `advisor.js` alone never go for a Tetris; the added terms were tuned by simulation. After changing any, simulate a few hundred pieces on clean and on messy boards and compare top-outs and Tetrises.
- `shadowBlur` is too slow per block per frame. Glows are baked into sprites, rebuilt when the scale changes, or `view.layer()`, rebuilt when the window changes.
- Gesture actions queue up and leave one per poll. They wait while `touch.ready` is false, except hard drops, which are discarded so they cannot hit the next piece.
- `touch.use()` drops touches in progress when the touchable things change, so call it with the same objects every frame.
- Menu row spacing is the same for every device: the first touch changes `lastDevice`, and rows that moved then would shift under the finger.
- Drawing uses one virtual space with the board always at the same place. Landscape windows show a 1280x720 frame of it, portrait ones a 540x880 frame around the board; `view.bounds` is the visible part without notches. Pieces are clipped to the board; particles may leave it on purpose.
- The build uses `--base=./` because the site is served from `/NeoTris/`. Absolute asset URLs break it.
- Installed on iOS, the page starts one status bar too short until the root is `100vh` tall (WebKit bug 237961); the `display-mode` rule in `src/style.css` handles it. Both modes are listed because iOS reports `fullscreen` for some apps that asked for `standalone`.
- `window.neotris` (the `app` object) exists only on the dev server. The service worker exists only in the build.
- The service worker stores the page and `dist/assets/` as one release, and serves nothing else. Anything new the game loads from elsewhere, such as a file in `public/`, needs adding there or it is missing offline.
- All of the user's GitHub Pages sites share one origin, so caches and localStorage keys need the `neotris` prefix.

## Decisions made by the user

- Keyboard: `A`/`D` move, `S` soft drop, `J` hard drop, `K`/`L` rotate left/right, `W` hold, `Enter` start and pause. `J` confirms in menus.
- Gamepad: D-Pad or left stick to move, D-Pad up or right shoulder to hard drop, West/South to rotate left/right, left shoulder to hold, Start to pause.
- Touch must work on phones and tablets. The scheme itself was the agent's choice, so it is open to change: buttons for every action plus gestures on the board (drag to move or soft drop, flick down to hard drop, tap to rotate right, swipe up to hold), with the buttons shown only while touch is the last device used.
- Neon look with glow and particles, sound effects plus an original looping synth track.
- Modes: Marathon, Zen, Training, Sprint, Ultra, Dig. Zen never gets faster, has its own song, calm but happy (major key; the user found the first, minor one depressing), and clears the board on a top-out instead of ending. Training marks the best drop or advises holding, and gets faster like Marathon.
- Sprint, Ultra and Dig always run at level 1 so that records stay comparable (agent's choice).
- Nothing of a piece is drawn above the board frame, so a spawning piece shows only its lower row at first.

Changing a binding also means updating the menu legend in `src/scenes/menu.js`, the controls table in `README.md`, and `tests/input.test.js` or `tests/touch.test.js`.

## Release

Every push to `main` runs `.github/workflows/deploy.yml`: tests, build, then publish to GitHub Pages in about two minutes. A failing test blocks the release. Follow it with `gh run watch`, then check the live page. Commit messages follow `feat:`, `fix:`, `docs:`, `ci:`.

`public/icon-*.png` are rendered from `docs/icon.svg` in a browser canvas at 180, 192 and 512 pixels, without rounded corners: phones cut their own shape.

`docs/screenshot.png` (Marathon) and `docs/training.png` are the README images; replace them when the look of the game changes noticeably.

## Known limits

- iOS always shows its status bar, even with `"display": "fullscreen"`. It reads the icon, name and status bar style only when the app is added, so changes need the icon removed and added again.
- Automated checks run in Chromium only. The user has played by touch on an iPhone, in Safari and installed to the home screen, where the page fills the screen; Android, tablets, desktop Safari and Firefox are untested.
- "No sound on the iPhone" was silent mode, which mutes Web Audio while the context still reports `running`. Setting `navigator.audioSession.type = 'playback'` would play through it, but also stop the user's own music.
- Browsers may keep audio blocked until a key press or click; a gamepad press alone may not unlock it. The menu then shows a hint.
- "Gamepad does not work on the live site" was once a stuck Chrome, fixed by restarting the browser. Check that `navigator.getGamepads()` lists the pad before looking for a bug here.

## Keeping this file useful

When a change makes a line here wrong, fix the line in the same commit. Add only what the code cannot tell you: decisions, invariants, traps.
