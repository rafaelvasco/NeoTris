import { Advisor } from '../engine/advisor.js';
import { FIRST_VISIBLE_ROW, Game, ROWS } from '../engine/game.js';
import { Effects } from '../effects.js';
import { modeById } from '../modes.js';
import { MIN_LEVEL, save } from '../storage.js';
import { NO_BUTTONS } from '../touch.js';
import {
  BOARD_H, BOARD_W, BOARD_X, BOARD_Y, CELL, CENTER_X, CYAN, DIM, MAGENTA, YELLOW,
  drawItems, drawText, formatNumber, formatRecord, formatTime, itemAt,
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
const FINISH_TITLES = { goal: 'FINISHED', time: 'TIME UP' }; // any other end is a top-out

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
    const { audio, settings } = this.app;
    this.mode = modeById(settings.mode);
    const startLevel = this.mode.levels ? settings.startLevel : MIN_LEVEL;
    this.game = new Game({ ...this.mode.rules, startLevel });
    this.advisor = this.mode.advisor ? new Advisor() : null;
    this.holdAge = 0; // ms the advice to hold has been showing
    this.effects.clear();
    audio.setSong(this.mode.song, this.game.level);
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
    const active = state === 'ready' || state === 'playing';
    if (active) this.advisor?.update(this.game);
    if (!this.advisor?.hint?.hold) this.holdAge = 0;
    else if (state === 'playing') {
      if (!this.holdAge) this.app.audio.play('adviseHold');
      this.holdAge += dt;
    }
    if (active && input.lastDevice === 'touch') touch.use(this.app.view.buttons, GESTURE_AREA);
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
    const { game, mode: { record } } = this;
    if (!record) return;
    const best = this.app.settings[record.key];
    const value = record.timed ? Math.floor(game.time) : game.score;
    if (record.timed) {
      if (game.endReason !== 'goal' || (best && value >= best)) return;
    } else if (value <= best) return;
    this.newBest = true;
    save({ [record.key]: value });
  }

  // [label, text] of a number named in the mode table; exact times are for the results.
  stat(id, exact = false) {
    const { game, mode: { record } } = this;
    switch (id) {
      case 'time': {
        // A countdown shows the second in progress, so 0:00 appears only at the end.
        const ms = game.timeLimit
          ? Math.ceil((game.timeLimit - game.time) / 1000) * 1000
          : game.time;
        return ['TIME', formatTime(ms, exact)];
      }
      case 'best': {
        const best = this.app.settings[record.key];
        return ['BEST', formatRecord(record, record.timed ? best : Math.max(best, game.score))];
      }
      default: // score, level, lines, left
        return [id.toUpperCase(), formatNumber(game[id])];
    }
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
          if (combo >= 1) small(`COMBO ${combo}`, YELLOW);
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
        case 'wipe':
          audio.play('wipe');
          this.effects.burst(event.cells, 2);
          small('FRESH START', CYAN);
          break;
        case 'gameOver':
          this.gameOver(event.reason);
          break;
        default: // move, hold, lock
          audio.play(event.type);
      }
    }
    if (popup.length) this.effects.showPopup(popup);
  }

  gameOver(reason) {
    this.state = 'over';
    this.timer = GRAY_MS;
    this.selected = 0;
    this.saveBest();
    this.app.audio.stopMusic();
    this.app.audio.play(reason in FINISH_TITLES ? 'finish' : 'gameOver');
  }

  render() {
    const { ctx, input, view } = this.app;
    const { effects, game, mode, state } = this;
    const paused = state === 'paused';
    const hint = paused || game.phase !== 'falling' ? null : this.advisor?.hint;
    // Not before play starts, where its entrance would be lost behind READY.
    const holdNow = hint?.hold && this.holdAge > 0;

    ctx.save();
    effects.applyShake(ctx);
    view.drawBoardFrame();
    if (!paused) {
      const lost = state === 'over' && !(game.endReason in FINISH_TITLES);
      const gray = lost ? Math.floor((1 - this.timer / GRAY_MS) * VISIBLE_ROWS) : 0;
      ctx.save();
      view.clipToBoard();
      view.drawStack(game, gray);
      if (holdNow) view.drawHoldAlert(this.holdAge);
      if (hint && !hint.hold) view.drawTarget(game.current.id, hint);
      if (game.phase === 'falling') view.drawActivePiece(game);
      ctx.restore();
      effects.render(ctx);
    }
    ctx.restore();
    view.drawSidePanels(game, mode.panels.map((id) => this.stat(id)), !paused);
    if (holdNow) view.drawHoldFrame();
    if (input.touch.buttons === view.buttons) view.drawButtons(input.touch, holdNow && 'hold');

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
    view.dimBoard(0.86);
    const title = FINISH_TITLES[this.game.endReason];
    drawText(ctx, title ?? 'GAME OVER', CENTER_X, 170, 44, {
      color: title ? CYAN : MAGENTA, weight: 800, glow: 22,
    });
    if (this.newBest) {
      drawText(ctx, 'NEW BEST!', CENTER_X, 222, 24, { color: YELLOW, weight: 800, glow: 14 });
    }
    const [main, ...others] = this.mode.results.map((id) => this.stat(id, true));
    drawText(ctx, main[0], CENTER_X, 268, 15, { color: DIM, weight: 700 });
    drawText(ctx, main[1], CENTER_X, 302, 40, { weight: 800, maxWidth: BOARD_W - 40 });
    others.forEach(([label, value], i) => {
      const x = CENTER_X + (i ? 70 : -70);
      drawText(ctx, label, x, 354, 15, { color: DIM, weight: 700 });
      drawText(ctx, value, x, 382, 26, { weight: 700, maxWidth: 130 });
    });
    drawItems(ctx, OVER_ITEMS, this.selected, OVER_LIST);
    this.renderPrompts('retry');
  }

  renderPrompts(startAction) {
    const { ctx, input } = this.app;
    if (input.lastDevice === 'touch') return; // the entries themselves are tapped
    const [select, confirm, start] = input.lastDevice === 'gamepad'
      ? ['D-Pad', 'A / ✕', 'Start']
      : ['W / S', 'J', 'Enter'];
    drawText(ctx, `${select}  select      ${confirm}  confirm`, CENTER_X, 610, 15, { color: DIM });
    drawText(ctx, `${start}  ${startAction}`, CENTER_X, 636, 15, { color: DIM });
  }
}
