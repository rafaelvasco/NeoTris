---
name: play-test
description: Drive NeoTris in a real browser to verify gameplay, rendering, menus, keyboard or gamepad input and audio state, or to take a new README screenshot. Use after any visual, scene, input or audio change.
---

# Play-testing NeoTris

`driver.js` in this directory defines helpers for the JavaScript `eval` kernel.

## Setup

1. Check whether a server already answers on http://localhost:5173/. If not, start `npm run dev` as a named service and stop it when done. Vite refuses a second server for this project.
2. Load the helpers in a cell of their own: `%load .omp/skills/play-test/driver.js`
3. Open the game: `const tab = await openGame();`

`openGame` uses omp's own Chromium, never the user's browser, and clears the saved settings and best score there unless called with `{ keepSettings: true }`.

It also hides physical controllers from the page: a controller the user is playing with reaches omp's browser as well and would interfere with the test. A tab opened with plain `browser.open` lacks this protection until `connectPad` runs.

## Helpers

| Call | Does |
|---|---|
| `openGame({ url, width, height, keepSettings })` | Opens the game, 1280x720 by default |
| `key(tab, 'j', ms)` | Presses and releases a key; `'Enter'` for start |
| `startGame(tab)` | Starts from the menu and waits until play begins |
| `state(tab)` | Scene, phase, piece, hold, score, level, lines, best, audio state |
| `waitFor(tab, predicate)` | Polls `state` until the predicate holds |
| `stage(tab, rows, piece)` | Replaces the board and, optionally, the falling piece |
| `autoplay(tab, pieces)` | A bot plays that many pieces through the real engine |
| `connectPad(tab)`, `button(tab, n, ms)` | Fakes a standard gamepad and presses a button |

`stage` takes the bottom rows as 10-character strings, top to bottom: digits are piece ids (I=1 O=2 T=3 S=4 Z=5 J=6 L=7), `.` is empty.

```js
await startGame(tab);
await stage(tab, ['5.........', ...Array(4).fill('111111111.')], { id: 1, rot: 1, x: 7, y: 21 });
await tab.keyDown('j');
await sleep(70);
await tab.screenshot(); // flash, particles and the TETRIS popup
await tab.keyUp('j');
```

Gamepad buttons: 0 rotate right and confirm, 2 rotate left, 4 hold, 5 hard drop, 9 start, 12 to 15 D-Pad up, down, left, right.

## What to check

- `await tab.errors()` is empty.
- The states the change touches: menu, READY, playing, paused, clearing, game over. The game-over panel appears 900 ms after the last piece.
- Layout changes: 800x600 and 1920x1080 as well, with `await tab.emulate({ viewport: { width, height } })`.
- Audio: `state(tab).audio` is `running` after a key press. Nobody can hear it from here, so say that the sound itself was not checked.

## Limits

- The helpers need `window.neotris`, which only the dev server provides. On the live site only `key`, `connectPad`, `button` and screenshots work; open it with `browser.open`.
- A simulated pad proves the game's handling, not the user's controller or browser. Ask the user to press a real button for that.
- `stage` sets the piece directly, so the engine's lock and lowest-row tracking still belongs to the previous piece until it moves. Test lock timing in `tests/game.test.js` instead.

## README screenshot

Play until the board looks good, then save it at the default size:

```js
await startGame(tab);
let s = await autoplay(tab, 60);
while (s.phase === 'falling' && s.piece.id !== 3) s = await autoplay(tab, 1);
await stage(tab, null, { ...s.piece, y: 24 });
await tab.run(async ({ page }, path) => { await page.screenshot({ path }); }, { args: [process.cwd() + '/docs/screenshot.png'] });
```
