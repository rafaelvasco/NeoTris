import { Touch } from './touch.js';

const KEYS = {
  KeyA: ['left'],
  KeyD: ['right'],
  KeyS: ['softDrop', 'down'],
  KeyW: ['hold', 'up'],
  KeyJ: ['hardDrop', 'confirm'],
  KeyK: ['rotateCCW'],
  KeyL: ['rotateCW'],
  Enter: ['start'],
  NumpadEnter: ['start'],
};

// Standard gamepad layout indexes.
const BUTTONS = {
  0: ['rotateCW', 'confirm'],
  2: ['rotateCCW'],
  4: ['hold'],
  5: ['hardDrop'],
  9: ['start'],
  12: ['hardDrop', 'up'],
  13: ['softDrop', 'down'],
  14: ['left'],
  15: ['right'],
};

// Stick up is menu-only: an imprecise stick must never trigger a hard drop.
const STICK = {
  stickLeft: ['left'],
  stickRight: ['right'],
  stickDown: ['softDrop', 'down'],
  stickUp: ['up'],
};
const STICK_ENGAGE = 0.5;
const STICK_RELEASE = 0.35;

const ACTIONS = [
  'left', 'right', 'up', 'down', 'softDrop', 'hardDrop',
  'rotateCW', 'rotateCCW', 'hold', 'confirm', 'start',
];
const noActions = () => Object.fromEntries(ACTIONS.map((action) => [action, false]));

export class Input {
  constructor(target = window, nav = navigator, project = (x, y) => ({ x, y })) {
    this.nav = nav;
    this.held = noActions();
    this.pressed = noActions();
    this.lastDevice = 'keyboard'; // or 'gamepad', 'touch'
    this.touch = new Touch(target, project);
    this.gamepadPressed = false; // any mapped gamepad control went down this poll

    this.keysDown = new Set();
    this.latched = new Set(); // actions pressed since the last poll
    this.pads = new Map(); // pad index -> set of controls down at the last poll

    target.addEventListener('keydown', (e) => this.onKeyDown(e));
    target.addEventListener('keyup', (e) => this.keysDown.delete(e.code));
    target.addEventListener('blur', () => this.clear());
  }

  onKeyDown(e) {
    if (e.metaKey) this.clear(); // macOS drops keyups while Command is down
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const actions = KEYS[e.code];
    if (!actions) return;
    e.preventDefault();
    if (e.repeat) return;
    this.keysDown.add(e.code);
    for (const action of actions) this.latched.add(action);
    this.lastDevice = 'keyboard';
  }

  clear() {
    this.keysDown.clear();
    this.latched.clear();
    this.touch.clear();
    for (const action of ACTIONS) this.held[action] = this.pressed[action] = false;
  }

  poll() {
    for (const action of ACTIONS) {
      this.held[action] = false;
      this.pressed[action] = this.latched.has(action);
    }
    this.latched.clear();
    for (const code of this.keysDown) {
      for (const action of KEYS[code]) this.held[action] = true;
    }
    if (this.touch.poll(this.held, this.pressed)) this.lastDevice = 'touch';
    this.pollGamepads();
  }

  pollGamepads() {
    this.gamepadPressed = false;
    if (!this.nav.getGamepads) return;
    const seen = new Set();
    for (const pad of this.nav.getGamepads()) {
      if (!pad) continue;
      seen.add(pad.index);
      const before = this.pads.get(pad.index) ?? new Set();
      const now = new Set();
      for (const button in BUTTONS) {
        if (pad.buttons[button]?.pressed) this.engage(button, BUTTONS[button], before, now);
      }
      this.pollStick(pad.axes[0] ?? 0, pad.axes[1] ?? 0, before, now);
      this.pads.set(pad.index, now);
    }
    for (const index of this.pads.keys()) {
      if (!seen.has(index)) this.pads.delete(index);
    }
  }

  pollStick(x, y, before, now) {
    const check = (control, value, canEngage) => {
      const active = before.has(control)
        ? value > STICK_RELEASE
        : canEngage && value >= STICK_ENGAGE;
      if (active) this.engage(control, STICK[control], before, now);
    };
    const vertical = Math.abs(y) > Math.abs(x);
    check('stickLeft', -x, true);
    check('stickRight', x, true);
    check('stickUp', -y, vertical);
    check('stickDown', y, vertical);
  }

  engage(control, actions, before, now) {
    now.add(control);
    const fresh = !before.has(control);
    for (const action of actions) {
      this.held[action] = true;
      if (fresh) this.pressed[action] = true;
    }
    if (fresh) {
      this.lastDevice = 'gamepad';
      this.gamepadPressed = true;
    }
  }
}
