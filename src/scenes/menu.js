import { COLORS } from '../engine/pieces.js';
import { MODES, modeById } from '../modes.js';
import { MAX_LEVEL, MIN_LEVEL, save } from '../storage.js';
import {
  CENTER_X, CYAN, DIM, HEIGHT, MAGENTA, WIDTH,
  drawItems, drawPanel, drawText, formatRecord, itemAt,
} from '../render.js';

const TITLE = 'NEOTRIS';
const START = 0, MODE = 1, LEVEL = 2, MUSIC = 3, SOUND = 4;
const ITEM_COUNT = 5;
const ITEMS = { x: CENTER_X, y: 300, gap: 64, size: 28 }; // rows tall enough for a finger

const LEGEND_Y = 290;
const PORTRAIT_LEGEND_Y = 592;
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

const TOUCH_LEGEND = [
  ['Move', 'Drag sideways'],
  ['Soft drop', 'Drag down'],
  ['Hard drop', 'Flick down'],
  ['Rotate right', 'Tap'],
  ['Rotate left', 'Button'],
  ['Hold', 'Swipe up'],
  ['Pause', 'Button'],
];
const LEGENDS = {
  keyboard: ['KEYBOARD', CYAN, KEYBOARD_LEGEND],
  gamepad: ['GAMEPAD', MAGENTA, GAMEPAD_LEGEND],
  touch: ['TOUCH THE BOARD', CYAN, TOUCH_LEGEND],
};
const PROMPTS = {
  keyboard: 'W / S  select      A / D  change      L  confirm      Enter  play',
  gamepad: 'D-Pad  select / change      A / ✕  confirm      Start  play',
};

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

  update(dt, { pressed, touch }) {
    const { top, bottom } = this.app.view.bounds;
    for (const drifter of this.drifters) {
      drifter.y += drifter.speed * dt;
      if (drifter.y > bottom + 60) drifter.y = top - 200;
    }

    if (pressed.start) return this.start();
    const tapped = itemAt(touch.tap, ITEM_COUNT, ITEMS);
    if (tapped >= 0) {
      this.selected = tapped;
      if (tapped === START) return this.start();
      // The mode and level have an arrow on each side; the other entries only flip.
      const back = (tapped === MODE || tapped === LEVEL) && touch.tap.x < ITEMS.x;
      return this.change(back ? -1 : 1);
    }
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
    if (this.selected === MODE) {
      const i = MODES.indexOf(modeById(settings.mode)) + delta;
      save({ mode: MODES[(i + MODES.length) % MODES.length].id });
    } else if (this.selected === LEVEL) {
      if (!modeById(settings.mode).levels) return;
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

    const { bounds: { left, top, right, bottom }, portrait } = view;
    const device = input.lastDevice;
    view.layer(`menu ${device}`, left, top, right - left, bottom - top, (layer) => {
      drawTitle(layer, right - left);
      if (portrait) {
        drawLegend(layer, CENTER_X - LEGEND_W / 2, PORTRAIT_LEGEND_Y, LEGENDS[device]);
      } else {
        const first = device === 'touch' ? LEGENDS.touch : LEGENDS.keyboard;
        drawLegend(layer, 70, LEGEND_Y, first);
        drawLegend(layer, WIDTH - 70 - LEGEND_W, LEGEND_Y, LEGENDS.gamepad);
      }
    });

    const { hint, levels, name, record } = modeById(settings.mode);
    drawText(ctx, hint, CENTER_X, record ? 212 : 226, 17, { color: DIM });
    if (record) {
      const best = formatRecord(record, settings[record.key]);
      drawText(ctx, `BEST  ${best}`, CENTER_X, 242, 21, { weight: 700 });
    }
    drawItems(ctx, [
      'START',
      `<  ${name}  >`,
      levels ? `LEVEL  <  ${settings.startLevel}  >` : `LEVEL  ${MIN_LEVEL}`,
      `MUSIC  ${settings.music ? 'ON' : 'OFF'}`,
      `SOUND  ${settings.sfx ? 'ON' : 'OFF'}`,
    ], this.selected, ITEMS);

    if (device === 'touch') return;
    const promptY = portrait ? 892 : 640;
    drawText(ctx, PROMPTS[device], CENTER_X, promptY, 16, { color: DIM, maxWidth: right - left - 20 });
    if (device === 'gamepad' && !audio.running) {
      drawText(ctx, 'PRESS ANY KEY FOR SOUND', CENTER_X, promptY + 24, 16, {
        color: MAGENTA, weight: 700,
      });
    }
  }
}

function drawTitle(ctx, room) {
  let size = 118;
  let gap = 10;
  drawText(ctx, '', 0, 0, size, { weight: 800 }); // selects the font for measuring
  let widths = [...TITLE].map((letter) => ctx.measureText(letter).width);
  let total = widths.reduce((sum, w) => sum + w, gap * (TITLE.length - 1));
  const fit = Math.min(1, (room - 40) / total);
  size *= fit;
  gap *= fit;
  total *= fit;
  widths = widths.map((w) => w * fit);
  let x = CENTER_X - total / 2;
  [...TITLE].forEach((letter, i) => {
    const center = x + widths[i] / 2;
    drawText(ctx, letter, center, 130, size, { color: COLORS[i + 1], weight: 800, glow: 34 });
    drawText(ctx, letter, center, 130, size, { color: 'rgba(255,255,255,0.28)', weight: 800 });
    x += widths[i] + gap;
  });
}

function drawLegend(ctx, x, y, [title, color, rows]) {
  drawPanel(ctx, x, y, LEGEND_W, 56 + rows.length * LEGEND_ROW);
  drawText(ctx, title, x + LEGEND_W / 2, y + 26, 16, { color, weight: 700 });
  rows.forEach(([action, control], i) => {
    const rowY = y + 62 + i * LEGEND_ROW;
    drawText(ctx, action, x + 20, rowY, 16, { color: DIM, align: 'left' });
    drawText(ctx, control, x + LEGEND_W - 20, rowY, 16, { align: 'right' });
  });
}
