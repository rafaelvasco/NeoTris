import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Advisor } from '../src/engine/advisor.js';
import { Game } from '../src/engine/game.js';
import { I, O, S, SHAPES } from '../src/engine/pieces.js';

function seeded(seed) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

const newGame = (seed = 1) => new Game({ fixedLevel: true, rng: seeded(seed) });
const press = (game, name) => game.step(0, { held: {}, pressed: name ? { [name]: true } : {} });

function think(game, advisor = new Advisor()) {
  advisor.update(game);
  for (let i = 0; i < 10 && !advisor.hint; i++) advisor.update(game);
  return advisor.hint;
}

const covered = (id, { rot, x, y }) =>
  SHAPES[id][rot].map(([cx, cy]) => (y + cy) * 10 + x + cx).sort((a, b) => a - b).join();

// Four rows that only miss the right column.
function setupWell(game) {
  game.grid.fill(0);
  for (let row = 36; row < 40; row++) game.grid.fill(S, row * 10, row * 10 + 9);
}

// Searches for key presses that lead to the hint, on copies of the game, then plays them.
function follow(game, hint) {
  if (hint.hold) return press(game, 'hold');
  const { id } = game.current;
  const target = covered(id, hint);
  const paths = [[]];
  const seen = new Set();
  for (const path of paths) {
    const copy = Object.assign(Object.create(Game.prototype), game, {
      grid: game.grid.slice(), events: [], current: { ...game.current },
    });
    for (const name of path) press(copy, name);
    const { rot, x, y } = copy.current;
    if (seen.has(`${rot} ${x} ${y}`)) continue;
    seen.add(`${rot} ${x} ${y}`);
    if (covered(id, { rot, x, y: copy.ghostY() }) === target) {
      for (const name of path) press(game, name);
      return press(game, 'hardDrop');
    }
    for (const name of ['left', 'right', 'rotateCW', 'rotateCCW']) paths.push([...path, name]);
  }
  throw new Error(`no key presses lead to ${JSON.stringify(hint)}`);
}

test('marks the Tetris', () => {
  const game = newGame();
  setupWell(game);
  game.current = { id: I, rot: 0, x: 3, y: 19 };
  assert.equal(covered(I, think(game)), '369,379,389,399');
});

test('advises holding when the held piece makes the Tetris', () => {
  const game = newGame();
  setupWell(game);
  game.current = { id: O, rot: 0, x: 4, y: 19 };
  game.hold = I;
  const advisor = new Advisor();
  assert.deepEqual(think(game, advisor), { hold: true });
  press(game, 'hold');
  advisor.update(game);
  assert.notDeepEqual(advisor.hint, { hold: true });
  assert.equal(covered(I, think(game, advisor)), '369,379,389,399');
});

test('never advises a second hold', () => {
  const game = newGame();
  setupWell(game);
  game.current = { id: O, rot: 0, x: 4, y: 19 };
  game.hold = I;
  game.holdUsed = true;
  assert.equal(think(game).hold, false);
});

test('finds a new spot once the piece has sunk too low for the old one', () => {
  const game = newGame();
  setupWell(game);
  for (let row = 25; row < 40; row++) game.grid[row * 10 + 6] = S; // a wall in between
  game.current = { id: I, rot: 1, x: 0, y: 19 };
  game.holdUsed = true;
  const advisor = new Advisor();
  assert.equal(covered(I, think(game, advisor)), '369,379,389,399');
  game.current.y = 30;
  advisor.update(game);
  const hint = think(game, advisor);
  assert.ok(SHAPES[I][hint.rot].every(([cx]) => hint.x + cx < 6));
});

test('keeps quiet between pieces and gives up without a safe play', () => {
  const game = newGame();
  const advisor = new Advisor();
  assert.ok(think(game, advisor));
  press(game, 'hardDrop');
  advisor.update(game);
  assert.equal(advisor.hint, null);

  const full = newGame();
  for (let row = 20; row < 40; row++) full.grid.fill(S, row * 10 + 1, row * 10 + 10);
  full.current = { id: O, rot: 0, x: 4, y: 18 };
  full.hold = O;
  assert.equal(think(full), null);
});

test('advice for pieces already on the stack, as at top speed, keeps the game alive', () => {
  const game = new Game({ startLevel: 20, rng: seeded(7) });
  const advisor = new Advisor();
  for (let n = 0; n < 120; n++) {
    game.step(20, { held: {}, pressed: {} });
    assert.ok(game.grounded());
    const hint = think(game, advisor);
    assert.ok(hint);
    follow(game, hint);
    if (!hint.hold) game.step(1000, { held: {}, pressed: {} });
    assert.notEqual(game.phase, 'over');
  }
});

test('every hint can be played with moves, rotations and a hard drop, and keeps the game alive', () => {
  for (const messy of [false, true]) {
    const game = newGame(7);
    if (messy) {
      const rng = seeded(99);
      for (let i = 300; i < 400; i++) game.grid[i] = rng() < 0.7 ? S : 0;
      for (let row = 30; row < 40; row++) game.grid[row * 10 + Math.floor(rng() * 10)] = 0;
    }
    const advisor = new Advisor();
    for (let n = 0; n < 120; n++) {
      const hint = think(game, advisor);
      assert.ok(hint);
      follow(game, hint);
      if (!hint.hold) game.step(1000, { held: {}, pressed: {} });
      assert.notEqual(game.phase, 'over');
    }
  }
});
