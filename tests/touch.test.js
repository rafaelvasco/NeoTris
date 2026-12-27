import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../src/input.js';
import { layoutButtons } from '../src/controls.js';
import { NO_BUTTONS } from '../src/touch.js';

const CELL = 32;
const BOARD = { x: 0, y: 0, w: 320, h: 640, cell: CELL };
const BUTTONS = layoutButtons({
  left: 0, right: 600, bottom: 900, keyW: 100, keyH: 100,
  pause: { x: 400, y: 500, w: 100, h: 80 },
});

function setup() {
  const target = new EventTarget();
  const input = new Input(target, {});
  input.touch.use(BUTTONS, BOARD);
  const point = (type, x, y, time, extra = {}) => {
    const event = Object.assign(new Event(type), {
      pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, ...extra,
    });
    Object.defineProperty(event, 'timeStamp', { value: time });
    target.dispatchEvent(event);
  };
  // Moves from one point to another in 10 ms steps.
  const drag = ([x0, y0], [x1, y1], start, duration) => {
    for (let t = 10; t <= duration; t += 10) {
      const k = t / duration;
      point('pointermove', x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, start + t);
    }
  };
  // Everything pressed over the next polls, in order.
  const presses = () => {
    const all = [];
    for (let i = 0; i < 12; i++) {
      input.poll();
      all.push(...active(input.pressed));
    }
    return all;
  };
  return { target, input, point, drag, presses };
}

const active = (flags) => Object.keys(flags).filter((name) => flags[name]).sort();
const center = (icon) => {
  const { x, y, w, h } = BUTTONS.find((button) => button.icon === icon);
  return [x + w / 2, y + h / 2];
};

for (const [icon, action] of Object.entries({
  left: 'left', right: 'right', softDrop: 'softDrop', hardDrop: 'hardDrop',
  rotateCW: 'rotateCW', rotateCCW: 'rotateCCW', hold: 'hold', pause: 'start',
})) {
  test(`button ${icon} -> ${action}`, () => {
    const { input, point } = setup();
    point('pointerdown', ...center(icon), 0);
    input.poll();
    assert.deepEqual(active(input.pressed), [action]);
    assert.deepEqual(active(input.held), [action]);
    assert.equal(input.lastDevice, 'touch');
    input.poll();
    assert.deepEqual(active(input.pressed), [], 'holding presses only once');
    assert.deepEqual(active(input.held), [action]);
    point('pointerup', ...center(icon), 500);
    input.poll();
    assert.deepEqual(active(input.held), []);
  });
}

test('a button tap shorter than a frame still registers', () => {
  const { point, presses } = setup();
  point('pointerdown', ...center('hardDrop'), 0);
  point('pointerup', ...center('hardDrop'), 5);
  assert.deepEqual(presses(), ['hardDrop']);
});

test('two thumbs work at once', () => {
  const { input, point } = setup();
  point('pointerdown', ...center('left'), 0);
  point('pointerdown', ...center('rotateCW'), 0, { pointerId: 2 });
  input.poll();
  assert.deepEqual(active(input.held), ['left', 'rotateCW']);
  point('pointerup', ...center('rotateCW'), 50, { pointerId: 2 });
  input.poll();
  assert.deepEqual(active(input.held), ['left']);
});

test('a thumb slides between direction buttons but not onto others', () => {
  const { input, point } = setup();
  point('pointerdown', ...center('left'), 0);
  input.poll();
  point('pointermove', ...center('right'), 50);
  input.poll();
  assert.deepEqual(active(input.pressed), ['right']);
  assert.deepEqual(active(input.held), ['right']);
  point('pointermove', ...center('hardDrop'), 100);
  input.poll();
  assert.deepEqual(active(input.pressed), []);
  assert.deepEqual(active(input.held), []);
});

test('tapping the board rotates right; a long press does nothing', () => {
  const { point, presses } = setup();
  point('pointerdown', 100, 100, 0);
  point('pointermove', 106, 104, 40);
  point('pointerup', 106, 104, 80);
  assert.deepEqual(presses(), ['rotateCW']);
  point('pointerdown', 100, 100, 1000);
  point('pointerup', 100, 100, 1600);
  assert.deepEqual(presses(), []);
});

test('dragging sideways moves one cell per cell of travel, and back', () => {
  const { input, point, drag, presses } = setup();
  point('pointerdown', 100, 100, 0);
  drag([100, 100], [100 + 3.2 * CELL, 110], 0, 200);
  assert.deepEqual(presses(), ['right', 'right', 'right']);
  assert.deepEqual(active(input.held), [], 'no auto-repeat');
  drag([100 + 3.2 * CELL, 110], [100 + 0.9 * CELL, 110], 200, 200);
  assert.deepEqual(presses(), ['left', 'left']);
  point('pointerup', 100 + 0.9 * CELL, 110, 410);
  assert.deepEqual(presses(), []);
});

test('dragging down soft drops until the finger lifts or goes back up', () => {
  const { input, point, drag, presses } = setup();
  point('pointerdown', 100, 100, 0);
  drag([100, 100], [105, 260], 0, 800);
  input.poll();
  assert.deepEqual(active(input.held), ['softDrop']);
  drag([105, 260], [105, 200], 800, 200);
  input.poll();
  assert.deepEqual(active(input.held), []);
  drag([105, 200], [105, 300], 1000, 500);
  input.poll();
  assert.deepEqual(active(input.held), ['softDrop']);
  point('pointerup', 105, 300, 1510);
  assert.deepEqual(presses(), [], 'a slow release is not a hard drop');
  assert.deepEqual(active(input.held), []);
});

test('flicking down hard drops, unless the finger rests before lifting', () => {
  const { point, drag, presses } = setup();
  point('pointerdown', 100, 100, 0);
  drag([100, 100], [110, 260], 0, 100);
  point('pointerup', 110, 260, 105);
  assert.deepEqual(presses(), ['hardDrop']);
  point('pointerdown', 100, 100, 1000);
  drag([100, 100], [110, 260], 1000, 100);
  point('pointerup', 110, 260, 1400);
  assert.deepEqual(presses(), []);
});

test('one drag can move and then drop, in that order', () => {
  const { point, drag, presses } = setup();
  point('pointerdown', 100, 100, 0);
  drag([100, 100], [100 + 2.2 * CELL, 100], 0, 100);
  drag([100 + 2.2 * CELL, 100], [100 + 2.2 * CELL, 300], 100, 100);
  point('pointerup', 100 + 2.2 * CELL, 300, 205);
  assert.deepEqual(presses(), ['right', 'right', 'hardDrop']);
});

test('swiping up holds once', () => {
  const { point, drag, presses } = setup();
  point('pointerdown', 100, 300, 0);
  drag([100, 300], [105, 100], 0, 150);
  point('pointerup', 105, 100, 155);
  assert.deepEqual(presses(), ['hold']);
});

test('between pieces moves wait but hard drops are discarded', () => {
  const { input, point, drag, presses } = setup();
  input.touch.ready = false;
  point('pointerdown', 100, 100, 0);
  drag([100, 100], [100 + 2.2 * CELL, 100], 0, 100);
  drag([100 + 2.2 * CELL, 100], [100 + 2.2 * CELL, 300], 100, 100);
  point('pointerup', 100 + 2.2 * CELL, 300, 205);
  assert.deepEqual(presses(), []);
  input.touch.ready = true;
  assert.deepEqual(presses(), ['right', 'right']);
});

test('menus get taps, not drags', () => {
  const { input, point } = setup();
  input.touch.use(NO_BUTTONS, null);
  point('pointerdown', 100, 100, 0);
  point('pointerup', 104, 100, 60);
  input.poll();
  assert.deepEqual(input.touch.tap, { x: 104, y: 100 });
  assert.deepEqual(active(input.pressed), []);
  input.poll();
  assert.equal(input.touch.tap, null);
  point('pointerdown', 100, 100, 100);
  point('pointermove', 200, 100, 150);
  point('pointerup', 200, 100, 160);
  input.poll();
  assert.equal(input.touch.tap, null);
});

test('a touch does not carry over to a different screen', () => {
  const { input, point } = setup();
  point('pointerdown', ...center('pause'), 0);
  input.poll();
  input.touch.use(NO_BUTTONS, null);
  point('pointerup', ...center('pause'), 80);
  input.poll();
  assert.equal(input.touch.tap, null);
  assert.deepEqual(active(input.held), []);
});

test('blur and pointercancel release touches; the mouse is ignored', () => {
  const { target, input, point } = setup();
  point('pointerdown', ...center('left'), 0);
  point('pointercancel', ...center('left'), 10);
  input.poll();
  assert.deepEqual(active(input.held), []);
  point('pointerdown', ...center('left'), 20);
  target.dispatchEvent(new Event('blur'));
  input.poll();
  assert.deepEqual(active(input.held), []);
  input.lastDevice = 'keyboard';
  point('pointerdown', ...center('left'), 30, { pointerType: 'mouse' });
  input.poll();
  assert.deepEqual(active(input.pressed), []);
  assert.equal(input.lastDevice, 'keyboard');
});
