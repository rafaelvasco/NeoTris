// Touch and pen input: on-screen buttons, gestures on the board, and taps for menus.
// Distances are in virtual pixels, times in ms.

const SLOP = 20; // travel that turns a tap into a drag
const TAP_MS = 300;
const TURN_CELLS = 1.5; // sideways travel that switches a drag between moving and dropping
const HOLD_CELLS = 2;
const FLICK_CELLS = 1.5;
const FLICK_SPEED = 0.03; // cells per ms
const FLICK_WINDOW = 100; // the speed is measured over the last part of the drag
const EDGE = 8; // how far a thumb must leave a button before it slides off

export const NO_BUTTONS = [];

const contains = (rect, x, y, margin = 0) =>
  x >= rect.x - margin && x < rect.x + rect.w + margin
  && y >= rect.y - margin && y < rect.y + rect.h + margin;

export class Touch {
  // project turns client coordinates into the virtual ones that scenes draw in.
  constructor(target, project) {
    this.project = project;
    this.buttons = NO_BUTTONS; // { x, y, w, h, actions, slide }
    this.board = null; // { x, y, w, h, cell }, the gesture area
    this.ready = true; // false makes gestures wait for the next piece
    this.tap = null; // { x, y } of a tap outside buttons and board since the last poll

    this.pointers = new Map();
    this.latched = new Set(); // actions of buttons pressed since the last poll
    this.queue = []; // gesture actions, handed out one per poll
    this.nextTap = null;
    this.used = false;

    target.addEventListener('pointerdown', (e) => this.onDown(e));
    target.addEventListener('pointermove', (e) => this.onMove(e));
    target.addEventListener('pointerup', (e) => this.onUp(e));
    target.addEventListener('pointercancel', (e) => this.pointers.delete(e.pointerId));
  }

  // Sets what can be touched. A change drops touches in progress, so lifting a finger
  // never activates something that appeared under it.
  use(buttons, board) {
    if (buttons === this.buttons && board === this.board) return;
    this.buttons = buttons;
    this.board = board;
    this.clear();
  }

  clear() {
    this.pointers.clear();
    this.latched.clear();
    this.queue.length = 0;
    this.tap = this.nextTap = null;
  }

  isDown(button) {
    for (const pointer of this.pointers.values()) {
      if (pointer.button === button) return true;
    }
    return false;
  }

  // Adds the active actions; returns whether the screen was touched since the last poll.
  poll(held, pressed) {
    for (const action of this.latched) pressed[action] = true;
    this.latched.clear();
    for (const { button, drag } of this.pointers.values()) {
      if (button) for (const action of button.actions) held[action] = true;
      if (drag === 'down') held.softDrop = true;
    }

    if (this.queue.length) {
      if (this.ready) pressed[this.queue.shift()] = true;
      // A drop meant for the previous piece must not hit the next one.
      else this.queue = this.queue.filter((action) => action !== 'hardDrop');
    }

    this.tap = this.nextTap;
    this.nextTap = null;
    const { used } = this;
    this.used = false;
    return used;
  }

  press(button) {
    for (const action of button.actions) this.latched.add(action);
  }

  buttonAt(x, y) {
    return this.buttons.find((button) => contains(button, x, y)) ?? null;
  }

  onDown(e) {
    if (e.pointerType === 'mouse') return;
    this.used = true;
    const { x, y } = this.project(e.clientX, e.clientY);
    const button = this.buttonAt(x, y);
    if (button) this.press(button);
    this.pointers.set(e.pointerId, {
      button,
      kind: button ? (button.slide ? 'slide' : 'button')
        : this.board && contains(this.board, x, y) ? 'gesture' : 'tap',
      startX: x, startY: y, startTime: e.timeStamp,
      moved: false,
      drag: '', // '', 'side', 'down', 'up' or 'done'
      anchorX: x, anchorY: y, // where the last handled part of the drag ended
      trail: [{ y, time: e.timeStamp }],
    });
  }

  onMove(e) {
    const pointer = this.pointers.get(e.pointerId);
    if (!pointer || pointer.kind === 'button') return;
    const { x, y } = this.project(e.clientX, e.clientY);
    if (pointer.kind === 'slide') return this.slide(pointer, x, y);

    const dx = x - pointer.startX;
    const dy = y - pointer.startY;
    if (!pointer.moved && Math.hypot(dx, dy) >= SLOP) {
      pointer.moved = true;
      pointer.drag = Math.abs(dx) > Math.abs(dy) ? 'side' : dy > 0 ? 'down' : 'up';
    }
    if (pointer.kind !== 'gesture') return;
    pointer.trail.push({ y, time: e.timeStamp });
    while (e.timeStamp - pointer.trail[0].time > FLICK_WINDOW) pointer.trail.shift();
    if (pointer.moved) this.drag(pointer, x, y);
  }

  // A thumb may roll between the direction buttons without lifting.
  slide(pointer, x, y) {
    if (pointer.button && contains(pointer.button, x, y, EDGE)) return;
    const target = this.buttonAt(x, y);
    const next = target?.slide ? target : null;
    if (next === pointer.button) return;
    pointer.button = next;
    if (next) this.press(next);
  }

  drag(pointer, x, y) {
    const { cell } = this.board;
    const dx = x - pointer.anchorX;
    const dy = y - pointer.anchorY;
    const anchor = (ax, ay) => {
      pointer.anchorX = ax;
      pointer.anchorY = ay;
    };

    if (pointer.drag === 'side') {
      const steps = Math.trunc(dx / cell);
      if (steps) {
        for (let i = Math.abs(steps); i > 0; i--) this.queue.push(steps > 0 ? 'right' : 'left');
        anchor(pointer.anchorX + steps * cell, y);
      } else if (dy >= TURN_CELLS * cell) {
        pointer.drag = 'down';
        anchor(x, y);
      }
    } else if (pointer.drag === 'down') {
      if (Math.abs(dx) >= TURN_CELLS * cell) {
        pointer.drag = 'side';
        this.queue.push(dx > 0 ? 'right' : 'left');
        anchor(x, y);
      } else if (dy <= -cell) { // moving back up stops the soft drop
        pointer.drag = 'side';
        anchor(x, y);
      } else if (dy >= cell) {
        anchor(x, y);
      }
    } else if (pointer.drag === 'up' && dy <= -HOLD_CELLS * cell) {
      pointer.drag = 'done';
      this.queue.push('hold');
    }
  }

  onUp(e) {
    this.onMove(e);
    const pointer = this.pointers.get(e.pointerId);
    if (!pointer) return;
    this.pointers.delete(e.pointerId);
    const { kind, drag, moved, startY, startTime, trail } = pointer;
    const { x, y } = this.project(e.clientX, e.clientY);
    if (kind === 'tap') {
      if (!moved) this.nextTap = { x, y };
    } else if (kind === 'gesture') {
      const { cell } = this.board;
      if (!moved) {
        if (e.timeStamp - startTime < TAP_MS) this.queue.push('rotateCW');
      } else if (drag === 'down' && y - startY >= FLICK_CELLS * cell) {
        const speed = (y - trail[0].y) / (e.timeStamp - trail[0].time);
        if (speed >= FLICK_SPEED * cell) this.queue.push('hardDrop');
      }
    }
  }
}
