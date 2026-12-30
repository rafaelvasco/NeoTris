# NeoTris

A neon Tetris for the browser with modern rules, played with a keyboard, a gamepad or a touch screen. Built with plain JavaScript and HTML5 APIs, with no runtime dependencies.

**[Play it online](https://rafaelvasco.github.io/NeoTris/)**

![A back-to-back Tetris in Marathon mode](docs/screenshot.png)

## Features

- Modern rules: SRS wall kicks, 7-bag randomizer, hold, ghost piece and a five-piece preview
- T-spins, back-to-back, combo and perfect clear scoring
- Six modes, from an endless marathon to training with the best play marked on the board
- Keyboard, gamepad and touch support, with layouts for phones and tablets in portrait and landscape
- Installable to the home screen, where it runs without the browser's bars
- Works offline after the first visit
- Sound effects and two original music tracks, all synthesized with Web Audio
- Records and settings saved in the browser

## Modes

| Mode | Goal | Speed |
|---|---|---|
| Marathon | Score as much as you can until the board fills up | Rises every 10 lines |
| Zen | None: a full board is cleared and play goes on, to a calmer song | Stays at the chosen level |
| Training | Follow the marked spot, or hold when the yellow HOLD band appears | Rises every 10 lines |
| Sprint | Clear 40 lines as fast as you can | Level 1 |
| Ultra | Score as much as you can in two minutes | Level 1 |
| Dig | Clear 10 rows of garbage as fast as you can | Level 1 |

Marathon, Zen and Training start at any level from 1 to 15. Marathon and Ultra keep your best score, Sprint and Dig your best time.

Training looks three pieces ahead and prefers building up to a Tetris. Its advice is a strong play, not always the best possible one: it does not suggest T-spins or sliding pieces under others.

![Training mode: the tinted shape on the left marks the best drop, the outline shows where the piece would land now](docs/training.png)

## Controls

| Action | Keyboard | Gamepad | Touch on the board |
|---|---|---|---|
| Move left / right | `A` / `D` | D-Pad or left stick | Drag sideways |
| Soft drop | `S` | D-Pad down or left stick down | Drag down |
| Hard drop | `J` | D-Pad up or right shoulder (RB / R1) | Flick down |
| Rotate left | `K` | X / □ | Button only |
| Rotate right | `L` | A / ✕ | Tap |
| Hold | `W` | Left shoulder (LB / L1) | Swipe up |
| Start / pause | `Enter` | Start | Button only |

On a touch screen every action also has an on-screen button. The buttons appear when you touch the screen and disappear when you use a keyboard or gamepad. Menu entries are tapped directly; tap left or right of the mode or the level number to change it.

In menus, `W` / `S` or the D-Pad selects, `A` / `D` or D-Pad left / right changes a value, and `J` or A / ✕ confirms.

## Installing it on a phone

- **iPhone or iPad:** open the game in Safari, tap Share, then Add to Home Screen. iOS keeps the clock and battery visible.
- **Android:** open the game in Chrome, open the menu, then tap Add to Home screen or Install app.

Open the installed game once while online; after that it also works offline. New versions arrive the next time it starts with a connection. On iOS it keeps its own best score and settings, separate from Safari.

## Running it

Requires Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
```

Then open the URL Vite prints.

| Command | Purpose |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Build for production into `dist` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the game rules, training, input and touch tests |

## License

[MIT](LICENSE)
