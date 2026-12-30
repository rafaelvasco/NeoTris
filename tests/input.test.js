import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../src/input.js';

function setup() {
  const target = new EventTarget();
  const pad = {
    index: 0,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
  };
  const input = new Input(target, { getGamepads: () => [null, pad] });
  const key = (type, code, extra = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { code, ...extra });
    target.dispatchEvent(event);
    return event;
  };
  return { target, pad, input, key };
}

const active = (flags) => Object.keys(flags).filter((name) => flags[name]).sort();

const KEYS = {
  KeyA: ['left'],
  KeyD: ['right'],
  KeyS: ['down', 'softDrop'],
  KeyW: ['hold', 'up'],
  KeyJ: ['confirm', 'hardDrop'],
  KeyK: ['rotateCCW'],
  KeyL: ['rotateCW'],
  Enter: ['start'],
  NumpadEnter: ['start'],
};
for (const [code, actions] of Object.entries(KEYS)) {
  test(`key ${code} -> ${actions}`, () => {
    const { input, key } = setup();
    assert.equal(key('keydown', code).defaultPrevented, true);
    input.poll();
    assert.deepEqual(active(input.pressed), actions);
    assert.deepEqual(active(input.held), actions);
    assert.equal(input.lastDevice, 'keyboard');

    key('keydown', code, { repeat: true });
    input.poll();
    assert.deepEqual(active(input.pressed), [], 'holding presses only once');
    assert.deepEqual(active(input.held), actions);

    key('keyup', code);
    input.poll();
    assert.deepEqual(active(input.held), []);
  });
}

const BUTTONS = {
  0: ['confirm', 'rotateCW'],
  2: ['rotateCCW'],
  4: ['hold'],
  5: ['hardDrop'],
  9: ['start'],
  12: ['hardDrop', 'up'],
  13: ['down', 'softDrop'],
  14: ['left'],
  15: ['right'],
};
for (const [button, actions] of Object.entries(BUTTONS)) {
  test(`gamepad button ${button} -> ${actions}`, () => {
    const { input, pad } = setup();
    pad.buttons[button].pressed = true;
    input.poll();
    assert.deepEqual(active(input.pressed), actions);
    assert.deepEqual(active(input.held), actions);
    assert.equal(input.lastDevice, 'gamepad');
    input.poll();
    assert.deepEqual(active(input.pressed), [], 'holding presses only once');
    assert.deepEqual(active(input.held), actions);
    pad.buttons[button].pressed = false;
    input.poll();
    assert.deepEqual(active(input.held), []);
  });
}

test('a tap shorter than a frame still registers once', () => {
  const { input, key } = setup();
  key('keydown', 'KeyJ');
  key('keyup', 'KeyJ');
  input.poll();
  assert.deepEqual(active(input.pressed), ['confirm', 'hardDrop']);
  assert.deepEqual(active(input.held), []);
  input.poll();
  assert.deepEqual(active(input.pressed), []);
});

test('right shoulder registers while D-pad up is held', () => {
  const { input, pad } = setup();
  pad.buttons[12].pressed = true;
  input.poll();
  pad.buttons[5].pressed = true;
  input.poll();
  assert.deepEqual(active(input.pressed), ['hardDrop']);
});

test('left stick directions, with up limited to menus', () => {
  const { input, pad } = setup();
  const push = (x, y) => {
    pad.axes[0] = x;
    pad.axes[1] = y;
    input.poll();
    return active(input.held);
  };
  assert.deepEqual(push(-0.6, 0), ['left']);
  assert.deepEqual(push(0.6, 0), ['right']);
  assert.deepEqual(push(0, 0.6), ['down', 'softDrop']);
  assert.deepEqual(push(0, -0.9), ['up']);
  assert.deepEqual(push(0, 0), []);
  assert.deepEqual(push(0.8, 0.6), ['right'], 'vertical needs to dominate');
});

test('stick hysteresis', () => {
  const { input, pad } = setup();
  const pushRight = (x) => {
    pad.axes[0] = x;
    input.poll();
    return input.held.right;
  };
  assert.deepEqual([0.45, 0.5, 0.4, 0.3, 0.45].map(pushRight), [false, true, true, false, false]);
});

test('modifier combinations are left to the browser', () => {
  const { input, key } = setup();
  key('keydown', 'KeyA');
  assert.equal(key('keydown', 'KeyL', { ctrlKey: true }).defaultPrevented, false);
  input.poll();
  assert.deepEqual(active(input.held), ['left']);
  key('keydown', 'KeyS', { metaKey: true });
  input.poll();
  assert.deepEqual(active(input.held), [], 'Command releases everything');
});

test('blur releases held keys', () => {
  const { target, input, key } = setup();
  key('keydown', 'KeyA');
  target.dispatchEvent(new Event('blur'));
  input.poll();
  assert.deepEqual(active(input.held), []);
  assert.deepEqual(active(input.pressed), []);
});

test('works without the Gamepad API', () => {
  const target = new EventTarget();
  const input = new Input(target, {});
  target.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyD' }));
  input.poll();
  assert.deepEqual(active(input.pressed), ['right']);
});
