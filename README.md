# NeoTris

A neon Tetris for the browser with modern rules, played with a keyboard, a gamepad or a touch screen. Built with plain JavaScript and HTML5 APIs, with no runtime dependencies.

**[Play it online](https://rafaelvasco.github.io/NeoTris/)**

![NeoTris gameplay](docs/screenshot.png)

## Features

- Modern rules: SRS wall kicks, 7-bag randomizer, hold, ghost piece and a five-piece preview
- T-spins, back-to-back, combo and perfect clear scoring
- Endless marathon with a selectable starting level from 1 to 15
- Keyboard, gamepad and touch support, with layouts for phones and tablets in portrait and landscape
- Installable to the home screen, where it runs without the browser's bars
- Works offline after the first visit
- Sound effects and an original music track, both synthesized with Web Audio
- Best score and settings saved in the browser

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

On a touch screen every action also has an on-screen button. The buttons appear when you touch the screen and disappear when you use a keyboard or gamepad. Menu entries are tapped directly; tap left or right of the level number to change it.

In menus, `W` / `S` or the D-Pad selects, `A` / `D` or D-Pad left / right changes a value, and `L` or A / ✕ confirms.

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
| `npm test` | Run the game rules, input and touch tests |

## License

[MIT](LICENSE)
