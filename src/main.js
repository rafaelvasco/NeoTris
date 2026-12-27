import './style.css';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { View } from './render.js';
import { load } from './storage.js';
import { MenuScene } from './scenes/menu.js';
import { PlayScene } from './scenes/play.js';

const MAX_FRAME_MS = 100;

const canvas = document.getElementById('game');
const view = new View(canvas);
const input = new Input(window, navigator, (x, y) => view.toVirtual(x, y));
// Phones and tablets show the touch buttons before the first touch.
if (matchMedia('(hover: none) and (pointer: coarse)').matches) input.lastDevice = 'touch';
const audio = new Audio();
const settings = load();
audio.setMusic(settings.music);
audio.setSfx(settings.sfx);

const app = {
  ctx: view.ctx,
  view,
  input,
  audio,
  settings,
  scene: null,
  go(name, params) {
    app.scene?.exit();
    app.scene = scenes[name];
    app.scene.enter(params);
  },
};
const scenes = { menu: new MenuScene(app), play: new PlayScene(app) };

const unlock = () => audio.unlock();
addEventListener('keydown', unlock);
addEventListener('pointerdown', unlock);
addEventListener('pointerup', unlock); // a touch counts as a user gesture only when it ends
// Keeps iOS from showing its text magnifier on a long press.
canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

let last = performance.now();
function frame(now) {
  const dt = Math.min(Math.max(now - last, 0), MAX_FRAME_MS);
  last = now;
  view.fit();
  input.poll();
  if (input.gamepadPressed) unlock();
  app.scene.update(dt, input);
  view.begin(now);
  app.scene.render();
  requestAnimationFrame(frame);
}

app.go('menu');
requestAnimationFrame(frame);

if (import.meta.env.DEV) window.neotris = app;
// Offline play. Browsers may refuse, as in some private windows; the game then runs online only.
else navigator.serviceWorker?.register('./sw.js').catch(() => {});
