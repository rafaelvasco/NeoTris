import { GARBAGE, I, L, O, T, SHAPES, kicks } from './pieces.js';

export const COLS = 10;
export const ROWS = 40;
export const FIRST_VISIBLE_ROW = 20;

export const DAS = 167;
export const ARR = 33;
export const LOCK_DELAY = 500;
export const MAX_RESETS = 15;
export const ENTRY_DELAY = 100;
export const CLEAR_DELAY = 300;
export const SOFT_FACTOR = 20;
export const PREVIEW = 5;

const SPAWN_Y = 18;
const QUEUE_MIN = 7;

// Indexed by number of cleared lines.
const SCORES = {
  normal: [0, 100, 300, 500, 800],
  mini: [100, 200, 400, 1600],
  full: [400, 800, 1200, 1600],
};
const PERFECT_SCORES = [0, 800, 1200, 1800, 2000];
const PERFECT_B2B_TETRIS = 3200;

// Clockwise from top-left, so rotation r points between corners r and r+1.
const T_CORNERS = [[0, 0], [2, 0], [2, 2], [0, 2]];

const gravityMs = (level) => {
  const n = Math.min(level, 20) - 1;
  return (0.8 - n * 0.007) ** n * 1000;
};

export class Game {
  // fixedLevel: the level never rises.
  // endless: topping out clears the board instead of ending the game.
  // goalLines, garbageRows, timeLimit (ms): the game ends once these lines or garbage rows are
  // cleared, or the time is up; 0 for no such goal.
  constructor({
    startLevel = 1, fixedLevel = false, endless = false,
    goalLines = 0, garbageRows = 0, timeLimit = 0, rng = Math.random,
  } = {}) {
    this.rng = rng;
    this.startLevel = startLevel;
    this.fixedLevel = fixedLevel;
    this.endless = endless;
    this.goalLines = goalLines;
    this.garbageLeft = garbageRows;
    this.hasGoal = goalLines + garbageRows > 0;
    this.timeLimit = timeLimit;
    this.time = 0;
    this.endReason = null;

    this.grid = new Uint8Array(COLS * ROWS);
    this.current = null;
    this.hold = 0;
    this.holdUsed = false;
    this.queue = [];
    this.score = 0;
    this.lines = 0;
    this.level = startLevel;
    this.combo = -1;
    this.b2b = false;
    this.phase = 'falling';
    this.phaseTimer = 0;
    this.clearRows = [];
    this.events = [];

    // Horizontal auto-repeat, shared across pieces.
    this.dir = 0;
    this.dasTimer = 0;

    // Presses made between pieces, applied when the next one spawns.
    this.bufferedHold = false;
    this.bufferedTurn = 0;
    this.bufferedShift = 0;

    this.addGarbage(garbageRows);
    this.spawn(this.nextPiece());
  }

  // Lines or garbage rows still to clear.
  get left() {
    return this.goalLines ? Math.max(0, this.goalLines - this.lines) : this.garbageLeft;
  }

  // Fills the bottom rows, each with one gap that is never below the previous one.
  addGarbage(rows) {
    let gap = -1;
    for (let row = ROWS - rows; row < ROWS; row++) {
      const last = gap;
      gap = Math.floor(this.rng() * (last < 0 ? COLS : COLS - 1));
      if (last >= 0 && gap >= last) gap++;
      this.grid.fill(GARBAGE, row * COLS, (row + 1) * COLS);
      this.grid[row * COLS + gap] = 0;
    }
  }

  drainEvents() {
    const events = this.events;
    this.events = [];
    return events;
  }

  collides(id, rot, x, y) {
    for (const [cx, cy] of SHAPES[id][rot]) {
      if (this.solid(x + cx, y + cy)) return true;
    }
    return false;
  }

  ghostY() {
    const { id, rot, x } = this.current;
    let { y } = this.current;
    while (!this.collides(id, rot, x, y + 1)) y++;
    return y;
  }

  step(dt, { held, pressed }) {
    if (this.phase === 'over') return;
    this.time += dt;
    if (this.timeLimit && this.time >= this.timeLimit) {
      this.time = this.timeLimit;
      this.end('time');
      return;
    }
    if (this.phase === 'falling') this.stepFalling(dt, held, pressed);
    else this.stepWaiting(dt, held, pressed);
  }

  stepFalling(dt, held, pressed) {
    if (pressed.hold && !this.holdUsed) {
      this.swapHold();
      if (this.phase === 'over') return;
    }
    if (pressed.rotateCW) this.rotate(1);
    if (pressed.rotateCCW) this.rotate(-1);

    const tap = this.steer(dt, held, pressed);
    if (tap) this.shift(tap);
    while (this.dasTimer >= DAS) {
      this.shift(this.dir);
      this.dasTimer -= ARR;
    }

    if (pressed.hardDrop) {
      this.hardDrop();
      return;
    }

    let grounded = this.grounded();
    if (grounded) {
      this.lockTimer += dt;
    } else {
      this.fall += dt / (gravityMs(this.level) / (held.softDrop ? SOFT_FACTOR : 1));
      while (this.fall >= 1 && !grounded) {
        this.fall--;
        this.current.y++;
        this.lastWasRotation = false;
        if (held.softDrop) this.score++;
        this.trackLowest();
        grounded = this.grounded();
      }
    }
    if (!grounded) return;
    this.fall = 0;
    this.touched = true;
    if (this.lockTimer >= LOCK_DELAY || this.resets >= MAX_RESETS) this.lock();
  }

  stepWaiting(dt, held, pressed) {
    if (pressed.hold) this.bufferedHold = true;
    if (pressed.rotateCW) this.bufferedTurn = 1;
    if (pressed.rotateCCW) this.bufferedTurn = -1;
    const tap = this.steer(dt, held, pressed);
    if (tap) this.bufferedShift = tap;
    this.dasTimer = Math.min(this.dasTimer, DAS);

    this.phaseTimer -= dt;
    if (this.phaseTimer > 0) return;
    if (this.phase === 'clearing') this.removeRows();
    this.spawn(this.nextPiece());
  }

  // Updates the active direction and its timer; returns the direction of a fresh press, or 0.
  steer(dt, held, pressed) {
    const tap = pressed.right ? 1 : pressed.left ? -1 : 0;
    if (tap) {
      this.dir = tap;
      this.dasTimer = 0;
    }
    const stillHeld = this.dir === 1 ? held.right : this.dir === -1 && held.left;
    if (!stillHeld) {
      this.dir = held.right ? 1 : held.left ? -1 : 0;
      this.dasTimer = 0;
    }
    if (this.dir) this.dasTimer += dt;
    return tap;
  }

  nextPiece() {
    if (this.queue.length <= QUEUE_MIN) {
      const bag = [];
      for (let id = I; id <= L; id++) bag.push(id);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      this.queue.push(...bag);
    }
    return this.queue.shift();
  }

  spawn(id) {
    this.current = { id, rot: 0, x: id === O ? 4 : 3, y: SPAWN_Y };
    this.phase = 'falling';
    this.phaseTimer = 0;
    this.fall = 0;
    this.lockTimer = 0;
    this.resets = 0;
    this.touched = false;
    this.lowestY = SPAWN_Y;
    this.lastWasRotation = false;
    this.lastKick = 0;

    if (this.collides(id, 0, this.current.x, SPAWN_Y) && this.topOut('blockOut')) return;
    if (this.bufferedHold) {
      this.bufferedHold = false;
      this.swapHold(); // respawns, which applies the remaining buffered actions
      return;
    }
    if (this.bufferedTurn) this.rotate(this.bufferedTurn);
    if (this.bufferedShift) this.shift(this.bufferedShift);
    this.bufferedTurn = 0;
    this.bufferedShift = 0;

    if (!this.grounded()) {
      this.current.y++;
      this.lastWasRotation = false;
      this.trackLowest();
    }
  }

  swapHold() {
    const incoming = this.hold || this.nextPiece();
    this.hold = this.current.id;
    this.holdUsed = true;
    this.events.push({ type: 'hold' });
    this.spawn(incoming);
  }

  shift(dir) {
    const { id, rot, x, y } = this.current;
    if (this.collides(id, rot, x + dir, y)) return;
    this.current.x += dir;
    this.lastWasRotation = false;
    this.resetLock();
    this.events.push({ type: 'move' });
  }

  rotate(turn) {
    const { id, rot, x, y } = this.current;
    const to = (rot + turn) & 3;
    const tests = kicks(id, rot, to);
    for (let i = 0; i < tests.length; i++) {
      const nx = x + tests[i][0];
      const ny = y + tests[i][1];
      if (this.collides(id, to, nx, ny)) continue;
      this.current.rot = to;
      this.current.x = nx;
      this.current.y = ny;
      this.lastKick = i;
      this.lastWasRotation = true;
      this.resetLock();
      this.trackLowest();
      this.events.push({ type: 'rotate', tspin: this.tspinKind() !== null });
      return;
    }
  }

  hardDrop() {
    const { id, rot, x, y: fromY } = this.current;
    const toY = this.ghostY();
    if (toY > fromY) {
      this.current.y = toY;
      this.score += 2 * (toY - fromY);
      this.lastWasRotation = false;
    }
    this.events.push({ type: 'hardDrop', id, rot, x, fromY, toY });
    this.lock();
  }

  solid(x, y) {
    if (x < 0 || x >= COLS || y >= ROWS) return true;
    return y >= 0 && this.grid[y * COLS + x] !== 0;
  }

  grounded() {
    const { id, rot, x, y } = this.current;
    return this.collides(id, rot, x, y + 1);
  }

  resetLock() {
    if (!this.touched) return;
    this.resets++;
    this.lockTimer = 0;
  }

  trackLowest() {
    if (this.current.y <= this.lowestY) return;
    this.lowestY = this.current.y;
    this.lockTimer = 0;
    this.resets = 0;
    this.touched = false;
  }

  tspinKind() {
    const { id, rot, x, y } = this.current;
    if (id !== T || !this.lastWasRotation) return null;
    const corner = (i) => {
      const [cx, cy] = T_CORNERS[i & 3];
      return this.solid(x + cx, y + cy) ? 1 : 0;
    };
    const front = corner(rot) + corner(rot + 1);
    const back = corner(rot + 2) + corner(rot + 3);
    if (front + back < 3) return null;
    return front === 2 || this.lastKick === 4 ? 'full' : 'mini';
  }

  lock() {
    const { id, rot, x, y } = this.current;
    const tspin = this.tspinKind();
    const cells = SHAPES[id][rot].map(([cx, cy]) => ({ x: x + cx, y: y + cy, id }));
    for (const cell of cells) this.grid[cell.y * COLS + cell.x] = id;
    this.current = null;
    this.holdUsed = false;
    this.events.push({ type: 'lock', cells });

    if (cells.every((cell) => cell.y < FIRST_VISIBLE_ROW) && this.topOut('lockOut')) return;

    const rows = [];
    for (let row = y; row < Math.min(y + 4, ROWS); row++) {
      if (this.rowFull(row)) rows.push(row);
    }
    if (rows.length) {
      this.scoreClear(rows, tspin);
      this.clearRows = rows;
      if (this.hasGoal && !this.left) {
        this.end('goal');
        return;
      }
      this.phase = 'clearing';
      this.phaseTimer = CLEAR_DELAY;
      return;
    }

    this.combo = -1;
    if (tspin) {
      const points = SCORES[tspin][0] * this.level;
      this.score += points;
      this.events.push({ type: 'tspin', kind: tspin, points });
    }
    this.phase = 'entry';
    this.phaseTimer = ENTRY_DELAY;
  }

  rowFull(row) {
    for (let i = row * COLS; i < (row + 1) * COLS; i++) {
      if (!this.grid[i]) return false;
    }
    return true;
  }

  scoreClear(rows, tspin) {
    const lines = rows.length;
    const difficult = lines === 4 || tspin !== null;
    const b2b = this.b2b && difficult;
    let filled = 0;
    for (const cell of this.grid) if (cell) filled++;
    const perfect = filled === lines * COLS;

    this.combo++;
    let points = SCORES[tspin ?? 'normal'][lines] * (b2b ? 1.5 : 1) + 50 * this.combo;
    if (perfect) points += b2b && lines === 4 ? PERFECT_B2B_TETRIS : PERFECT_SCORES[lines];
    points *= this.level;
    this.score += points;
    this.b2b = difficult;

    const cells = [];
    for (const y of rows) {
      for (let x = 0; x < COLS; x++) cells.push({ x, y, id: this.grid[y * COLS + x] });
      if (this.grid.subarray(y * COLS, (y + 1) * COLS).includes(GARBAGE)) this.garbageLeft--;
    }
    this.events.push({
      type: 'clear', rows, cells, lines, tspin, b2b, combo: this.combo, perfect, points,
    });

    this.lines += lines;
    if (this.fixedLevel) return;
    const level = this.startLevel + Math.floor(this.lines / 10);
    if (level > this.level) {
      this.level = level;
      this.events.push({ type: 'levelUp', level });
    }
  }

  removeRows() {
    // Rows are ascending, so removing one never moves the ones still to be removed.
    for (const row of this.clearRows) {
      this.grid.copyWithin(COLS, 0, row * COLS);
      this.grid.fill(0, 0, COLS);
    }
    this.clearRows = [];
  }

  // Returns whether the game is over.
  topOut(reason) {
    if (!this.endless) {
      this.end(reason);
      return true;
    }
    const cells = [];
    this.grid.forEach((id, i) => {
      if (id) cells.push({ x: i % COLS, y: Math.floor(i / COLS), id });
    });
    this.grid.fill(0);
    this.combo = -1;
    this.b2b = false;
    this.events.push({ type: 'wipe', cells });
    return false;
  }

  // reason: 'blockOut' or 'lockOut' for topping out, 'goal' or 'time' for reaching the end.
  end(reason) {
    this.removeRows(); // no time left to show them clearing
    this.phase = 'over';
    this.endReason = reason;
    this.events.push({ type: 'gameOver', reason });
  }
}
