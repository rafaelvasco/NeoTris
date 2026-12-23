import './style.css';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { View } from './render.js';
import { load } from './storage.js';
import { MenuScene } from './scenes/menu.js';
import { PlayScene } from './scenes/play.js';

const MAX_FRAME_MS = 100;

const view = new View(document.getElementById('game'));
const input = new Input();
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
addEventListener('resize', () => view.resize());

let last = performance.now();
function frame(now) {
  const dt = Math.min(Math.max(now - last, 0), MAX_FRAME_MS);
  last = now;
  // Moving the window to another display can change the ratio without a resize event.
  if (devicePixelRatio !== view.dpr) view.resize();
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
