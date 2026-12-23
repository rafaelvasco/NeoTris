# NeoTris

A neon Tetris for the browser with modern rules, played with a keyboard or a gamepad. Built with plain JavaScript and HTML5 APIs, with no runtime dependencies.

**[Play it online](https://rafaelvasco.github.io/NeoTris/)**

![NeoTris gameplay](docs/screenshot.png)

## Features

- Modern rules: SRS wall kicks, 7-bag randomizer, hold, ghost piece and a five-piece preview
- T-spins, back-to-back, combo and perfect clear scoring
- Endless marathon with a selectable starting level from 1 to 15
- Keyboard and gamepad support
- Sound effects and an original music track, both synthesized with Web Audio
- Best score and settings saved in the browser

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Move left / right | `A` / `D` | D-Pad or left stick |
| Soft drop | `S` | D-Pad down or left stick down |
| Hard drop | `J` | D-Pad up or right shoulder (RB / R1) |
| Rotate left | `K` | X / □ |
| Rotate right | `L` | A / ✕ |
| Hold | `W` | Left shoulder (LB / L1) |
| Start / pause | `Enter` | Start |

In menus, `W` / `S` or the D-Pad selects, `A` / `D` or D-Pad left / right changes a value, and `L` or A / ✕ confirms.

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
| `npm test` | Run the game rules and input tests |

## License

[MIT](LICENSE)
