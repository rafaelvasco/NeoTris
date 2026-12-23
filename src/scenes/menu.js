import { COLORS } from '../engine/pieces.js';
import { MAX_LEVEL, MIN_LEVEL, save } from '../storage.js';
import {
  CYAN, DIM, HEIGHT, MAGENTA, WIDTH, drawItems, drawPanel, drawText, formatNumber,
} from '../render.js';

const TITLE = 'NEOTRIS';
const START = 0, LEVEL = 1, MUSIC = 2, SOUND = 3;
const ITEM_COUNT = 4;

const LEGEND_Y = 290;
const LEGEND_W = 330;
const LEGEND_ROW = 32;
const KEYBOARD_LEGEND = [
  ['Move', 'A  /  D'],
  ['Soft drop', 'S'],
  ['Hard drop', 'J'],
  ['Rotate left', 'K'],
  ['Rotate right', 'L'],
  ['Hold', 'W'],
  ['Start / Pause', 'Enter'],
];
const GAMEPAD_LEGEND = [
  ['Move', 'D-Pad  /  Stick'],
  ['Soft drop', 'D-Pad Down'],
  ['Hard drop', 'D-Pad Up  /  RB  /  R1'],
  ['Rotate left', 'X  /  □'],
  ['Rotate right', 'A  /  ✕'],
  ['Hold', 'LB  /  L1'],
  ['Start / Pause', 'Start'],
];

export class MenuScene {
  constructor(app) {
    this.app = app;
    this.selected = START;
    this.drifters = Array.from({ length: 16 }, (_, i) => ({
      id: 1 + (i % 7),
      rot: i % 4,
      x: (i + 0.2 + Math.random() * 0.6) * (WIDTH / 16) - 40,
      y: Math.random() * (HEIGHT + 200) - 200,
      speed: 0.015 + Math.random() * 0.03,
      size: 18 + Math.random() * 16,
    }));
  }

  enter() {
    this.selected = START;
  }

  exit() {}

  update(dt, { pressed }) {
    for (const drifter of this.drifters) {
      drifter.y += drifter.speed * dt;
      if (drifter.y > HEIGHT + 60) drifter.y = -200;
    }

    if (pressed.start) return this.start();
    const move = (pressed.down ? 1 : 0) - (pressed.up ? 1 : 0);
    if (move) {
      this.selected = (this.selected + move + ITEM_COUNT) % ITEM_COUNT;
      this.app.audio.play('ui');
    }
    const change = (pressed.right ? 1 : 0) - (pressed.left ? 1 : 0);
    if (change) this.change(change);
    else if (pressed.confirm) {
      if (this.selected === START) this.start();
      else if (this.selected !== LEVEL) this.change(1);
    }
  }

  start() {
    this.app.audio.play('ui');
    this.app.go('play');
  }

  change(delta) {
    const { audio, settings } = this.app;
    if (this.selected === START) return;
    if (this.selected === LEVEL) {
      const startLevel = Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, settings.startLevel + delta));
      if (startLevel === settings.startLevel) return;
      save({ startLevel });
    } else if (this.selected === MUSIC) {
      save({ music: !settings.music });
      audio.setMusic(settings.music);
    } else {
      save({ sfx: !settings.sfx });
      audio.setSfx(settings.sfx);
    }
    audio.play('ui');
  }

  render() {
    const { audio, ctx, input, settings, view } = this.app;
    ctx.globalAlpha = 0.16;
    for (const { id, rot, x, y, size } of this.drifters) view.drawPiece(id, rot, x, y, size);
    ctx.globalAlpha = 1;

    view.layer('menu', 0, 0, WIDTH, HEIGHT, drawStatic);

    drawText(ctx, `BEST  ${formatNumber(settings.best)}`, WIDTH / 2, 232, 22, { weight: 700 });
    drawItems(ctx, [
      'START',
      `LEVEL  <  ${settings.startLevel}  >`,
      `MUSIC  ${settings.music ? 'ON' : 'OFF'}`,
      `SOUND  ${settings.sfx ? 'ON' : 'OFF'}`,
    ], this.selected, WIDTH / 2, 330, 56, 28);

    const gamepad = input.lastDevice === 'gamepad';
    drawText(
      ctx,
      gamepad
        ? 'D-Pad  select / change      A / ✕  confirm      Start  play'
        : 'W / S  select      A / D  change      L  confirm      Enter  play',
      WIDTH / 2, 640, 16, { color: DIM },
    );
    if (gamepad && !audio.running) {
      drawText(ctx, 'PRESS ANY KEY FOR SOUND', WIDTH / 2, 672, 16, { color: MAGENTA, weight: 700 });
    }
  }
}

function drawStatic(ctx) {
  const size = 118;
  const gap = 10;
  drawText(ctx, '', 0, 0, size, { weight: 800 }); // selects the font for measuring
  const widths = [...TITLE].map((letter) => ctx.measureText(letter).width);
  let x = (WIDTH - widths.reduce((sum, w) => sum + w, gap * (TITLE.length - 1))) / 2;
  [...TITLE].forEach((letter, i) => {
    const center = x + widths[i] / 2;
    drawText(ctx, letter, center, 130, size, { color: COLORS[i + 1], weight: 800, glow: 34 });
    drawText(ctx, letter, center, 130, size, { color: 'rgba(255,255,255,0.28)', weight: 800 });
    x += widths[i] + gap;
  });

  drawLegend(ctx, 70, 'KEYBOARD', CYAN, KEYBOARD_LEGEND);
  drawLegend(ctx, WIDTH - 70 - LEGEND_W, 'GAMEPAD', MAGENTA, GAMEPAD_LEGEND);
}

function drawLegend(ctx, x, title, color, rows) {
  drawPanel(ctx, x, LEGEND_Y, LEGEND_W, 56 + rows.length * LEGEND_ROW);
  drawText(ctx, title, x + LEGEND_W / 2, LEGEND_Y + 26, 16, { color, weight: 700 });
  rows.forEach(([action, control], i) => {
    const y = LEGEND_Y + 62 + i * LEGEND_ROW;
    drawText(ctx, action, x + 20, y, 16, { color: DIM, align: 'left' });
    drawText(ctx, control, x + LEGEND_W - 20, y, 16, { align: 'right' });
  });
}
