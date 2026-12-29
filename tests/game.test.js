import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, ENTRY_DELAY, CLEAR_DELAY } from '../src/engine/game.js';
import { GARBAGE, I, O, T } from '../src/engine/pieces.js';

function seeded(seed = 1) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const newGame = (options) => new Game({ rng: seeded(), ...options });

function step(game, dt, { press = [], hold = [] } = {}) {
  const flags = (names) => Object.fromEntries(names.map((name) => [name, true]));
  game.step(dt, { pressed: flags(press), held: flags(hold) });
}

function run(game, ms, input) {
  for (let i = 0; i < ms; i++) step(game, 1, input);
}

function fillRow(game, row, ...gaps) {
  for (let x = 0; x < 10; x++) game.grid[row * 10 + x] = gaps.includes(x) ? 0 : I;
}

function setupTetris(game) {
  game.grid.fill(0);
  for (let row = 36; row < 40; row++) fillRow(game, row, 9);
  game.grid[35 * 10] = I;
  game.current = { id: I, rot: 1, x: 7, y: 20 };
}

const eventOf = (game, type) => game.drainEvents().find((event) => event.type === type);

test('deals complete bags', () => {
  const game = newGame();
  const dealt = [game.current.id];
  while (dealt.length < 14) dealt.push(game.nextPiece());
  for (const bag of [dealt.slice(0, 7), dealt.slice(7)]) {
    assert.deepEqual(bag.sort(), [1, 2, 3, 4, 5, 6, 7]);
  }
});

test('rotation kicks off the left wall', () => {
  const game = newGame();
  game.current = { id: T, rot: 1, x: -1, y: 25 };
  step(game, 1, { press: ['rotateCCW'] });
  assert.equal(game.current.rot, 0);
  assert.equal(game.current.x, 0);
});

test('a kick listed as upward in SRS moves the piece up', () => {
  const game = newGame();
  game.current = { id: T, rot: 0, x: 3, y: 30 };
  // Blocks kick tests 1 and 2 of 0->1, leaving test 3: one left, one up.
  game.grid[32 * 10 + 4] = I;
  game.grid[32 * 10 + 3] = I;
  step(game, 1, { press: ['rotateCW'] });
  assert.deepEqual(game.current, { id: T, rot: 1, x: 2, y: 29 });
});

test('Tetris, then back-to-back Tetris with combo', () => {
  const game = newGame();
  setupTetris(game);
  step(game, 1, { press: ['hardDrop'] });
  assert.equal(game.score, 832);
  assert.equal(game.lines, 4);
  assert.equal(game.b2b, true);

  run(game, CLEAR_DELAY);
  assert.equal(game.phase, 'falling');
  assert.equal(game.grid[39 * 10], I, 'the block above the cleared rows falls to the floor');
  assert.equal(game.grid.filter(Boolean).length, 1);

  setupTetris(game);
  step(game, 1, { press: ['hardDrop'] });
  assert.equal(game.score, 832 + 1200 + 50 + 32);
});

test('perfect clear bonus', () => {
  const game = newGame();
  setupTetris(game);
  game.grid[35 * 10] = 0;
  step(game, 1, { press: ['hardDrop'] });
  assert.equal(game.score, 832 + 2000);
  assert.equal(eventOf(game, 'clear').perfect, true);
});

test('T-spin double', () => {
  const game = newGame();
  fillRow(game, 39, 4);
  fillRow(game, 38, 3, 4, 5);
  game.grid[37 * 10 + 3] = I;
  game.current = { id: T, rot: 1, x: 3, y: 37 };
  step(game, 1, { press: ['rotateCW'] });
  assert.equal(eventOf(game, 'rotate').tspin, true);
  step(game, 1, { press: ['hardDrop'] });
  assert.equal(game.score, 1200);
  const clear = eventOf(game, 'clear');
  assert.equal(clear.tspin, 'full');
  assert.equal(clear.lines, 2);
});

test('hold works once per piece', () => {
  const game = newGame();
  const [first, second, third] = [game.current.id, game.queue[0], game.queue[1]];
  step(game, 1, { press: ['hold'] });
  assert.deepEqual([game.hold, game.current.id], [first, second]);
  step(game, 1, { press: ['hold'] });
  assert.deepEqual([game.hold, game.current.id], [first, second]);

  step(game, 1, { press: ['hardDrop'] });
  run(game, ENTRY_DELAY);
  assert.equal(game.current.id, third);
  step(game, 1, { press: ['hold'] });
  assert.deepEqual([game.hold, game.current.id], [third, first]);
});

test('a grounded piece locks after 500 ms', () => {
  const game = newGame();
  game.current = { id: O, rot: 0, x: 4, y: 38 };
  run(game, 499);
  assert.equal(game.phase, 'falling');
  run(game, 1);
  assert.equal(game.phase, 'entry');
});

test('a move while grounded restarts the lock delay', () => {
  const game = newGame();
  game.current = { id: O, rot: 0, x: 4, y: 38 };
  run(game, 400);
  step(game, 0, { press: ['left'] });
  run(game, 499);
  assert.equal(game.phase, 'falling');
  run(game, 1);
  assert.equal(game.phase, 'entry');
});

test('the 15th lock reset locks the piece', () => {
  const game = newGame();
  game.current = { id: O, rot: 0, x: 4, y: 38 };
  step(game, 1);
  for (let i = 0; i < 14; i++) step(game, 1, { press: [i % 2 ? 'left' : 'right'] });
  assert.equal(game.phase, 'falling');
  step(game, 1, { press: ['right'] });
  assert.equal(game.phase, 'entry');
});

test('held direction repeats after DAS at the ARR rate', () => {
  const game = newGame();
  const start = game.current.x;
  const shifted = () => game.current.x - start;
  const hold = ['right'];
  step(game, 1, { press: ['right'], hold });
  assert.equal(shifted(), 1);
  run(game, 165, { hold });
  assert.equal(shifted(), 1);
  run(game, 1, { hold });
  assert.equal(shifted(), 2);
  run(game, 32, { hold });
  assert.equal(shifted(), 2);
  run(game, 1, { hold });
  assert.equal(shifted(), 3);
});

test('releasing the active direction falls back to the other without moving', () => {
  const game = newGame();
  const start = game.current.x;
  step(game, 1, { press: ['left'], hold: ['left'] });
  step(game, 1, { press: ['right'], hold: ['left', 'right'] });
  assert.equal(game.current.x, start);
  run(game, 166, { hold: ['left'] });
  assert.equal(game.current.x, start);
  run(game, 1, { hold: ['left'] });
  assert.equal(game.current.x, start - 1);
});

test('level rises every 10 lines from the starting level', () => {
  const game = newGame({ startLevel: 5 });
  game.lines = 6;
  setupTetris(game);
  step(game, 1, { press: ['hardDrop'] });
  assert.equal(game.lines, 10);
  assert.equal(game.level, 6);
  assert.equal(game.score, 800 * 5 + 32, 'scored at the level before the clear');
});

test('blocked spawn ends the game', () => {
  const game = newGame();
  step(game, 1, { press: ['hardDrop'] });
  fillRow(game, 19, 0);
  run(game, ENTRY_DELAY);
  assert.equal(game.phase, 'over');
  assert.equal(eventOf(game, 'gameOver').reason, 'blockOut');
});

test('locking entirely above the visible rows ends the game', () => {
  const game = newGame();
  fillRow(game, 20, 0);
  game.current = { id: O, rot: 0, x: 4, y: 18 };
  step(game, 1, { press: ['hardDrop'] });
  assert.equal(game.phase, 'over');
  assert.equal(eventOf(game, 'gameOver').reason, 'lockOut');
});

test('between pieces hard drop is ignored and rotation is buffered', () => {
  const game = newGame();
  step(game, 1, { press: ['hardDrop'] });
  assert.equal(game.phase, 'entry');
  step(game, 1, { press: ['hardDrop', 'rotateCW'] });
  run(game, ENTRY_DELAY - 1);
  assert.equal(game.phase, 'falling');
  assert.equal(game.current.rot, 1);
  assert.ok(game.current.y < 20);
});

test('a fixed level survives any number of lines', () => {
  const game = newGame({ startLevel: 5, fixedLevel: true });
  game.lines = 38;
  setupTetris(game);
  step(game, 1, { press: ['hardDrop'] });
  assert.equal(game.lines, 42);
  assert.equal(game.level, 5);
  assert.equal(eventOf(game, 'levelUp'), undefined);
});

test('an endless game clears the board when the next piece has no room', () => {
  const game = newGame({ endless: true });
  step(game, 1, { press: ['hardDrop'] });
  const { score } = game;
  fillRow(game, 19, 0);
  run(game, ENTRY_DELAY);
  assert.equal(game.phase, 'falling');
  assert.ok(game.grid.every((cell) => cell === 0));
  assert.equal(game.score, score);
  assert.equal(eventOf(game, 'wipe').cells.length, 13);
});

test('an endless game clears the board when a piece locks above it', () => {
  const game = newGame({ endless: true });
  fillRow(game, 20, 0);
  game.current = { id: O, rot: 0, x: 4, y: 18 };
  step(game, 1, { press: ['hardDrop'] });
  assert.ok(game.grid.every((cell) => cell === 0));
  run(game, ENTRY_DELAY);
  assert.equal(game.phase, 'falling');
});

test('reaching the line goal ends the game at once', () => {
  const game = newGame({ goalLines: 40 });
  game.lines = 35;
  setupTetris(game);
  step(game, 1, { press: ['hardDrop'] });
  assert.equal(game.left, 1);
  assert.equal(game.phase, 'clearing');
  run(game, CLEAR_DELAY);
  setupTetris(game);
  step(game, 1, { press: ['hardDrop'] });
  assert.equal(game.left, 0);
  assert.equal(game.phase, 'over');
  assert.equal(game.endReason, 'goal');
  assert.equal(game.grid.filter(Boolean).length, 1, 'the cleared rows are gone');
  const { time } = game;
  run(game, 100);
  assert.equal(game.time, time);
});

test('the time limit ends the game, even between pieces', () => {
  for (const press of [[], ['hardDrop']]) {
    const game = newGame({ timeLimit: 1000 });
    run(game, 990);
    step(game, 1, { press });
    run(game, 8);
    assert.notEqual(game.phase, 'over');
    run(game, 1);
    assert.equal(game.phase, 'over');
    assert.equal(game.endReason, 'time');
    assert.equal(game.time, 1000);
  }
});

test('garbage rows have one gap each, never below the previous one', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const game = new Game({ garbageRows: 10, rng: seeded(seed) });
    assert.ok(game.grid.subarray(0, 300).every((cell) => cell === 0));
    let last = -1;
    for (let row = 30; row < 40; row++) {
      const cells = [...game.grid.subarray(row * 10, row * 10 + 10)];
      assert.equal(cells.filter((cell) => cell === GARBAGE).length, 9);
      const gap = cells.indexOf(0);
      assert.notEqual(gap, last);
      last = gap;
    }
  }
});

test('only garbage rows count toward digging out', () => {
  const game = newGame({ garbageRows: 1 });
  game.grid.fill(0);
  for (let row = 36; row < 39; row++) fillRow(game, row, 9);
  game.current = { id: I, rot: 1, x: 7, y: 20 };
  game.grid.fill(GARBAGE, 390, 400);
  game.grid[391] = 0; // the garbage row keeps a gap the piece does not reach
  step(game, 1, { press: ['hardDrop'] });
  assert.equal(game.lines, 3);
  assert.equal(game.left, 1);
  run(game, CLEAR_DELAY);

  game.grid.fill(0);
  game.grid.fill(GARBAGE, 390, 399);
  game.current = { id: I, rot: 1, x: 7, y: 20 };
  step(game, 1, { press: ['hardDrop'] });
  assert.equal(game.left, 0);
  assert.equal(game.endReason, 'goal');
});
