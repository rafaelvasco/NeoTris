import { FIRST_VISIBLE_ROW, Game, ROWS } from '../engine/game.js';
import { Effects } from '../effects.js';
import { save } from '../storage.js';
import { NO_BUTTONS } from '../touch.js';
import {
  BOARD_H, BOARD_W, BOARD_X, BOARD_Y, CELL, CENTER_X, CYAN, DIM, MAGENTA,
  drawItems, drawText, formatNumber, itemAt,
} from '../render.js';

const MAX_SLICE = 1000 / 120;
const READY_MS = 800;
const GRAY_MS = 900;
const VISIBLE_ROWS = ROWS - FIRST_VISIBLE_ROW;
const NOTHING_PRESSED = {};
const GESTURE_AREA = { x: BOARD_X, y: BOARD_Y, w: BOARD_W, h: BOARD_H, cell: CELL };

// Rows are tall enough for a finger.
const PAUSE_ITEMS = ['RESUME', 'RESTART', 'MAIN MENU'];
const PAUSE_LIST = { x: CENTER_X, y: 330, gap: 80, size: 25 };
const OVER_ITEMS = ['RETRY', 'MAIN MENU'];
const OVER_LIST = { x: CENTER_X, y: 462, gap: 76, size: 25 };
const CLEAR_NAMES = [null, 'SINGLE', 'DOUBLE', 'TRIPLE', 'TETRIS'];
const TSPIN_NAMES = { mini: 'MINI T-SPIN', full: 'T-SPIN' };

export class PlayScene {
  constructor(app) {
    this.app = app;
    this.effects = new Effects();
    this.autoPause = () => {
      if (this.state === 'ready' || this.state === 'playing') this.pause();
    };
    this.onVisibility = () => {
      if (document.hidden) this.autoPause();
    };
    this.onGamepadLost = () => {
      if (app.input.lastDevice === 'gamepad') this.autoPause();
    };
  }

  enter() {
    addEventListener('blur', this.autoPause);
    document.addEventListener('visibilitychange', this.onVisibility);
    addEventListener('gamepaddisconnected', this.onGamepadLost);
    this.newGame();
  }

  exit() {
    removeEventListener('blur', this.autoPause);
    document.removeEventListener('visibilitychange', this.onVisibility);
    removeEventListener('gamepaddisconnected', this.onGamepadLost);
    this.app.input.touch.use(NO_BUTTONS, null);
    this.app.audio.stopMusic();
  }

  newGame() {
    this.game = new Game({ startLevel: this.app.settings.startLevel });
    this.effects.clear();
    this.app.audio.setLevel(this.game.level);
    this.newBest = false;
    this.rewindMusic = true;
    this.getReady();
  }

  getReady() {
    this.state = 'ready';
    this.timer = READY_MS;
  }

  pause() {
    this.state = 'paused';
    this.selected = 0;
    this.app.audio.stopMusic();
  }

  update(dt, input) {
    this.advanceState(dt, input);
    const { state } = this;
    const { touch } = input;
    const active = input.lastDevice === 'touch' && (state === 'ready' || state === 'playing');
    if (active) touch.use(this.app.view.buttons, GESTURE_AREA);
    else touch.use(NO_BUTTONS, null);
    touch.ready = state === 'playing' && this.game.phase === 'falling';
  }

  advanceState(dt, input) {
    const { pressed, touch } = input;
    if (this.state === 'paused') {
      if (pressed.start) return this.choose('RESUME');
      return this.updateItems(PAUSE_ITEMS, PAUSE_LIST, pressed, touch.tap);
    }
    this.effects.update(dt);
    if (this.state === 'over') {
      this.timer = Math.max(0, this.timer - dt);
      if (this.timer > 0) return;
      if (pressed.start) return this.choose('RETRY');
      return this.updateItems(OVER_ITEMS, OVER_LIST, pressed, touch.tap);
    }
    if (pressed.start) return this.pause();
    if (this.state === 'ready') {
      this.timer -= dt;
      if (this.timer > 0) return;
      this.state = 'playing';
      this.app.audio.startMusic({ rewind: this.rewindMusic });
      this.rewindMusic = false;
      return;
    }
    this.advance(dt, input);
  }

  advance(dt, { held, pressed }) {
    // Presses go to the first slice only, or one press would act once per slice.
    const slices = Math.max(1, Math.ceil(dt / MAX_SLICE));
    this.game.step(dt / slices, { held, pressed });
    for (let i = 1; i < slices; i++) {
      this.game.step(dt / slices, { held, pressed: NOTHING_PRESSED });
    }
    this.handleEvents(this.game.drainEvents());
  }

  updateItems(items, list, pressed, tap) {
    const tapped = itemAt(tap, items.length, list);
    if (tapped >= 0) return this.choose(items[tapped]);
    const move = (pressed.down ? 1 : 0) - (pressed.up ? 1 : 0);
    if (move) {
      this.selected = (this.selected + move + items.length) % items.length;
      this.app.audio.play('ui');
    }
    if (pressed.confirm) this.choose(items[this.selected]);
  }

  choose(item) {
    this.app.audio.play('ui');
    if (item === 'RESUME') return this.getReady();
    this.saveBest(); // no-op after game over, where it is already saved
    if (item === 'MAIN MENU') this.app.go('menu');
    else this.newGame();
  }

  saveBest() {
    if (this.game.score <= this.app.settings.best) return;
    this.newBest = true;
    save({ best: this.game.score });
  }

  handleEvents(events) {
    const { audio } = this.app;
    const popup = [];
    const big = (text, color) => popup.push({ text, color, size: 34 });
    const small = (text, color) => popup.push({ text, color, size: 21 });
    for (const event of events) {
      switch (event.type) {
        case 'rotate':
          audio.play(event.tspin ? 'spin' : 'rotate');
          break;
        case 'hardDrop':
          audio.play('hardDrop');
          this.effects.trail(event);
          this.effects.shake(4, 150, false);
          break;
        case 'clear': {
          const { cells, lines, tspin, b2b, combo, perfect, points } = event;
          const special = lines === 4 || tspin !== null;
          audio.play(special ? 'tetris' : 'clear', { lines });
          this.effects.burst(cells, special ? 6 : 3);
          if (lines === 4) this.effects.shake(8, 250, true);
          if (b2b) small('BACK-TO-BACK', MAGENTA);
          big(`${tspin ? `${TSPIN_NAMES[tspin]} ` : ''}${CLEAR_NAMES[lines]}`, CYAN);
          if (combo >= 1) small(`COMBO ${combo}`, '#ffd92e');
          if (perfect) big('PERFECT CLEAR', '#3dff7a');
          small(`+${formatNumber(points)}`, '#ffffff');
          break;
        }
        case 'tspin':
          big(TSPIN_NAMES[event.kind], '#c44dff');
          small(`+${formatNumber(event.points)}`, '#ffffff');
          break;
        case 'levelUp':
          audio.play('levelUp');
          audio.setLevel(event.level);
          small(`LEVEL ${event.level}`, '#ff9a2e');
          break;
        case 'gameOver':
          this.gameOver();
          break;
        default: // move, hold, lock
          audio.play(event.type);
      }
    }
    if (popup.length) this.effects.showPopup(popup);
  }

  gameOver() {
    this.state = 'over';
    this.timer = GRAY_MS;
    this.selected = 0;
    this.saveBest();
    this.app.audio.stopMusic();
    this.app.audio.play('gameOver');
  }

  render() {
    const { ctx, input, settings, view } = this.app;
    const { effects, game, state } = this;
    const paused = state === 'paused';

    ctx.save();
    effects.applyShake(ctx);
    view.drawBoardFrame();
    if (!paused) {
      const gray = state === 'over' ? Math.floor((1 - this.timer / GRAY_MS) * VISIBLE_ROWS) : 0;
      ctx.save();
      view.clipToBoard();
      view.drawStack(game, gray);
      if (game.phase === 'falling') view.drawActivePiece(game);
      ctx.restore();
      effects.render(ctx);
    }
    ctx.restore();
    view.drawSidePanels(game, Math.max(settings.best, game.score), !paused);
    if (input.touch.buttons === view.buttons) view.drawButtons(input.touch);

    if (state === 'ready') {
      view.dimBoard(0.35);
      drawText(ctx, 'READY', CENTER_X, 330, 52, { color: CYAN, weight: 800, glow: 22 });
    } else if (paused) {
      this.renderPause();
    } else if (state === 'over' && this.timer === 0) {
      this.renderOver();
    }
  }

  renderPause() {
    const { ctx, view } = this.app;
    view.dimBoard(0.5);
    drawText(ctx, 'PAUSED', CENTER_X, 230, 48, { color: MAGENTA, weight: 800, glow: 22 });
    drawItems(ctx, PAUSE_ITEMS, this.selected, PAUSE_LIST);
    this.renderPrompts('resume');
  }

  renderOver() {
    const { ctx, view } = this.app;
    const { game } = this;
    view.dimBoard(0.86);
    drawText(ctx, 'GAME OVER', CENTER_X, 170, 44, { color: MAGENTA, weight: 800, glow: 22 });
    if (this.newBest) {
      drawText(ctx, 'NEW BEST!', CENTER_X, 222, 24, { color: '#ffd92e', weight: 800, glow: 14 });
    }
    drawText(ctx, 'SCORE', CENTER_X, 268, 15, { color: DIM, weight: 700 });
    drawText(ctx, formatNumber(game.score), CENTER_X, 302, 40, { weight: 800, maxWidth: BOARD_W - 40 });
    [['LEVEL', game.level], ['LINES', game.lines]].forEach(([label, value], i) => {
      const x = CENTER_X + (i ? 70 : -70);
      drawText(ctx, label, x, 354, 15, { color: DIM, weight: 700 });
      drawText(ctx, formatNumber(value), x, 382, 26, { weight: 700 });
    });
    drawItems(ctx, OVER_ITEMS, this.selected, OVER_LIST);
    this.renderPrompts('retry');
  }

  renderPrompts(startAction) {
    const { ctx, input } = this.app;
    if (input.lastDevice === 'touch') return; // the entries themselves are tapped
    const [select, confirm, start] = input.lastDevice === 'gamepad'
      ? ['D-Pad', 'A / ✕', 'Start']
      : ['W / S', 'L', 'Enter'];
    drawText(ctx, `${select}  select      ${confirm}  confirm`, CENTER_X, 610, 15, { color: DIM });
    drawText(ctx, `${start}  ${startAction}`, CENTER_X, 636, 15, { color: DIM });
  }
}
