// Finds a strong play for the falling piece: a spot to drop it at, or holding it.
//
// Beam search over the current piece, the hold slot and the next pieces. Boards are rated with
// the features and weights of BCTS (Thiery & Scherrer 2009; table in Simsek et al. 2016), which
// only aims to survive, plus terms that keep a well open on the right for a Tetris.

import { COLS, ROWS } from './game.js';
import { O, SHAPES, kicks } from './pieces.js';

const DEPTH = 3; // pieces looked ahead, one per frame
const BEAM = 10; // boards kept after each

const ROWS_WITH_HOLES = -24.04;
const COLUMN_TRANSITIONS = -19.77;
const HOLES = -13.08;
const LANDING_HEIGHT = -12.63;
const WELLS = -10.49;
const ROW_TRANSITIONS = -9.22;
const ERODED_CELLS = 6.6;
const HOLE_DEPTH = -1.61;

const CLEAR = [0, -250, -220, -180, 600]; // by number of lines: wait for the Tetris
const WELL_CELL = -40; // per filled cell in the well column
const SAFE_HEIGHT = 10; // above it the stack counts as danger, growing with the square
const DANGER = -6;

// A row is a bit mask with three wall bits on each side of the ten columns, so that kicks past
// a wall collide without extra checks.
const PAD = 3;
const EMPTY = 0b1110000000000111;
const FULL = 0xffff;
const CELLS = FULL & ~EMPTY;
const EDGES = 0b1111111111100; // the 11 borders between a cell and its right neighbor
const WELL = 1 << (PAD + COLS - 1);
const FLOOR_ROWS = 4;

const SPAWN_Y = 18;

const popCount = (bits) => {
  let n = 0;
  for (; bits; bits &= bits - 1) n++;
  return n;
};

// Per piece and rotation: one mask per occupied row, the offset of the first row, and what
// identifies the covered cells no matter which rotation covers them.
const PIECES = SHAPES.map((rotations) => {
  const looks = [];
  return rotations?.map((cells) => {
    const top = Math.min(...cells.map(([, y]) => y));
    const left = Math.min(...cells.map(([x]) => x));
    const masks = [];
    for (const [x, y] of cells) masks[y - top] |= 1 << x;
    const look = masks.map((mask) => mask >> left).join();
    if (!looks.includes(look)) looks.push(look);
    return { top, left, masks, look: looks.indexOf(look) };
  });
});

function hits(rows, { top, masks }, x, y) {
  for (let i = 0; i < masks.length; i++) {
    if (rows[y + top + i] & (masks[i] << (x + PAD))) return true;
  }
  return false;
}

// Equal for two placements exactly when they cover the same cells.
const placementKey = ({ top, left, look }, x, y) => ((y + top) * COLS + x + left) * 4 + look;

function readBoard(grid) {
  const rows = new Uint16Array(ROWS + FLOOR_ROWS).fill(EMPTY).fill(FULL, ROWS);
  for (let i = 0; i < grid.length; i++) {
    if (grid[i]) rows[Math.floor(i / COLS)] |= 1 << (PAD + i % COLS);
  }
  return rows;
}

// Every distinct { rot, x, y, key } a hard drop reaches after moving and rotating at the
// height of start.
function drops(rows, id, start) {
  const shapes = PIECES[id];
  if (hits(rows, shapes[start.rot], start.x, start.y)) return [];
  const found = [];
  const keys = new Set();
  const seen = new Set();
  const queue = [];
  const visit = (rot, x, y) => {
    if (hits(rows, shapes[rot], x, y)) return false;
    const state = (y * 16 + x + PAD) * 4 + rot;
    if (!seen.has(state)) {
      seen.add(state);
      queue.push({ rot, x, y });
    }
    return true;
  };
  visit(start.rot, start.x, start.y);
  for (const { rot, x, y } of queue) { // grows while it runs
    let landing = y;
    while (!hits(rows, shapes[rot], x, landing + 1)) landing++;
    const key = placementKey(shapes[rot], x, landing);
    if (!keys.has(key)) {
      keys.add(key);
      found.push({ rot, x, y: landing, key });
    }
    visit(rot, x - 1, y);
    visit(rot, x + 1, y);
    for (const turn of [1, 3]) {
      const to = (rot + turn) & 3;
      for (const [dx, dy] of kicks(id, rot, to)) if (visit(to, x + dx, y + dy)) break;
    }
  }
  return found;
}

function spawnPoint(rows, id) {
  const x = id === O ? 4 : 3;
  return { rot: 0, x, y: hits(rows, PIECES[id][0], x, SPAWN_Y + 1) ? SPAWN_Y : SPAWN_Y + 1 };
}

// Returns the board after a drop and the value of the drop itself, or null if it tops out.
function place(rows, id, { rot, x, y }) {
  const { top, masks } = PIECES[id][rot];
  const first = y + top;
  const last = first + masks.length - 1;
  if (last < ROWS / 2) return null;
  const after = rows.slice();
  let lines = 0;
  let eroded = 0;
  for (let i = 0; i < masks.length; i++) {
    const row = first + i;
    after[row] |= masks[i] << (x + PAD);
    if (after[row] !== FULL) continue;
    lines++;
    eroded += popCount(masks[i]);
    after.copyWithin(1, 0, row);
    after[0] = EMPTY;
  }
  const height = ROWS - (first + last) / 2;
  const value = LANDING_HEIGHT * height + ERODED_CELLS * lines * eroded + CLEAR[lines];
  return { rows: after, value };
}

const wellDepth = new Uint8Array(COLS);
const fullAbove = new Uint8Array(COLS);

function rate(rows) {
  let top = 0;
  while (rows[top] === EMPTY) top++;
  wellDepth.fill(0);
  fullAbove.fill(0);
  let rowTransitions = 0;
  let columnTransitions = 0;
  let holes = 0;
  let holeDepth = 0;
  let rowsWithHoles = 0;
  let wells = 0;
  let wellCells = 0;
  let covered = 0;
  let above = EMPTY;
  for (let y = top; y < ROWS; y++) {
    const row = rows[y];
    rowTransitions += popCount((row ^ (row >> 1)) & EDGES) - 2; // an empty row has 2
    columnTransitions += popCount(row ^ above);
    if (row & WELL) wellCells++;
    const holeBits = covered & ~row;
    if (holeBits) rowsWithHoles++;
    let wellBits = ~row & (row << 1) & (row >> 1);
    if (!(covered & WELL)) wellBits &= ~WELL; // the open well is there on purpose
    for (let x = 0; x < COLS; x++) {
      const bit = 1 << (PAD + x);
      if (row & bit) {
        fullAbove[x]++;
        wellDepth[x] = 0;
        continue;
      }
      if (holeBits & bit) {
        holes++;
        holeDepth += fullAbove[x];
      }
      fullAbove[x] = 0;
      wellDepth[x] = wellBits & bit ? wellDepth[x] + 1 : 0;
      wells += wellDepth[x];
    }
    covered |= row & CELLS;
    above = row;
  }
  columnTransitions += popCount(above ^ FULL);
  const danger = Math.max(0, ROWS - top - SAFE_HEIGHT);
  return ROWS_WITH_HOLES * rowsWithHoles + COLUMN_TRANSITIONS * columnTransitions
    + HOLES * holes + HOLE_DEPTH * holeDepth + WELLS * wells + ROW_TRANSITIONS * rowTransitions
    + WELL_CELL * wellCells + DANGER * danger * danger;
}

export class Advisor {
  constructor() {
    // { hold: true }, or { hold: false, rot, x, y } for the spot to drop at; null while thinking.
    this.hint = null;
    this.piece = null; // the game makes a new object for every piece
    this.nodes = null; // boards reached so far, best first; null when done
  }

  // Call once per frame. A search takes several calls, so that no frame gets slow.
  update(game) {
    if (game.phase !== 'falling') {
      this.piece = this.nodes = this.hint = null;
      return;
    }
    if (game.current !== this.piece || this.outOfReach(game)) this.begin(game);
    if (this.nodes) this.look();
  }

  begin({ grid, current, hold, holdUsed, queue }) {
    this.piece = current;
    this.hint = null;
    this.depth = 0;
    this.queue = queue.slice(0, DEPTH);
    this.nodes = [{
      rows: readBoard(grid), id: current.id, start: { ...current }, hold, canHold: !holdUsed,
      next: 0, value: 0, first: null,
    }];
  }

  // True when the piece has sunk or slid to where the advised spot cannot be reached any more.
  outOfReach({ grid, current }) {
    const { hint } = this;
    if (!hint || hint.hold) return false;
    const { rot, x, y } = current;
    if (rot === this.checked.rot && x === this.checked.x && y === this.checked.y) return false;
    this.checked = { rot, x, y };
    return !drops(readBoard(grid), current.id, current).some(({ key }) => key === hint.key);
  }

  // Looks one piece further ahead.
  look() {
    const reached = new Map(); // the best way to each situation
    for (const node of this.nodes) {
      const { id, hold, next, canHold } = node;
      this.expand(reached, node, id, hold, next, false);
      if (!canHold || hold === id) continue;
      if (hold) this.expand(reached, node, hold, id, next, true);
      else this.expand(reached, node, this.queue[next], id, next + 1, true);
    }
    this.nodes = [...reached.values()].sort((a, b) => b.rating - a.rating).slice(0, BEAM);
    this.depth++;
    if (this.nodes.length) this.best = this.nodes[0].first;
    else if (this.depth === 1) this.best = null; // every play loses
    if (this.depth < DEPTH && this.nodes.length) return;
    this.nodes = null;
    this.hint = this.best;
    this.checked = { rot: -1 };
  }

  // Adds all drops of piece id, which leave hold in the slot and queue[next] to come.
  expand(reached, node, id, hold, next, held) {
    const { rows } = node;
    const start = held || !node.start ? spawnPoint(rows, id) : node.start;
    for (const drop of drops(rows, id, start)) {
      const placed = place(rows, id, drop);
      if (!placed) continue;
      const value = node.value + placed.value;
      const rating = value + rate(placed.rows);
      const situation = `${hold} ${next} ${String.fromCharCode(...placed.rows)}`;
      if (reached.get(situation)?.rating >= rating) continue;
      reached.set(situation, {
        rows: placed.rows, id: this.queue[next], start: null, hold, canHold: true,
        next: next + 1, value, rating,
        first: node.first ?? (held ? { hold: true } : { hold: false, ...drop }),
      });
    }
  }
}
