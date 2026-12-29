import { drawButton, drawPressed, layoutButtons } from './controls.js';
import { COLORS, GARBAGE, SHAPES } from './engine/pieces.js';
import {
  COLS, ROWS, FIRST_VISIBLE_ROW, CLEAR_DELAY, LOCK_DELAY, PREVIEW,
} from './engine/game.js';

// Everything is drawn in one virtual space, scaled uniformly. Landscape windows show a
// 1280x720 frame of it, portrait ones a narrow frame with room for touch buttons below
// the board. Whatever the window has beyond the frame is in View.bounds.
export const WIDTH = 1280;
export const HEIGHT = 720;
export const CENTER_X = WIDTH / 2;
export const CELL = 32;
export const BOARD_X = 480;
export const BOARD_Y = 64;
export const BOARD_W = COLS * CELL;
export const BOARD_H = (ROWS - FIRST_VISIBLE_ROW) * CELL;
export const CYAN = '#22e6ff';
export const MAGENTA = '#ff3bd4';
export const DIM = '#8b93b8';
export const YELLOW = '#ffd92e';

const FONT = '"Avenir Next","Segoe UI",system-ui,sans-serif';
const NUMBER = new Intl.NumberFormat('en-US');
export const formatNumber = (n) => NUMBER.format(n);

// 83450 ms -> 1:23, or 1:23.45 with hundredths.
export function formatTime(ms, hundredths = false) {
  const seconds = Math.floor(ms / 1000);
  const text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return hundredths ? `${text}.${String(Math.floor(ms / 10) % 100).padStart(2, '0')}` : text;
}

export function formatRecord({ timed }, value) {
  if (!value) return '–';
  return timed ? formatTime(value, true) : formatNumber(value);
}

export const cellX = (col) => BOARD_X + col * CELL;
export const cellY = (row) => BOARD_Y + (row - FIRST_VISIBLE_ROW) * CELL;

const GLOW_PAD = 14;

const LANDSCAPE = { x: 0, y: 0, w: WIDTH, h: HEIGHT, panelW: 128, panelGap: 16, preview: 24 };
const PORTRAIT = { x: 370, y: 46, w: 540, h: 880, panelW: 96, panelGap: 10, preview: 20 };

const BUTTON_W = 104; // largest touch button, in CSS pixels
const BUTTON_H = 84;
const BUTTON_MARGIN = 8;
const PAUSE_Y = 508;
const PAUSE_H = 88;

const HOLD_H = 112;
const ALERT_Y = BOARD_Y + 146; // below a spawning piece, above the popups of Effects
const ALERT_H = 72;
const ALERT_IN_MS = 160;
const ALERT_FLASH_MS = 280;
const NEXT_H = 432;
const STATS_Y = 200;
const STAT_H = 76;

// Bounding box of each piece in spawn rotation, for centering previews.
const BOUNDS = SHAPES.map((rotations) => {
  if (!rotations) return null;
  const xs = rotations[0].map(([x]) => x);
  const ys = rotations[0].map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x + 1, h: Math.max(...ys) - y + 1 };
});

export function drawText(ctx, str, x, y, size, {
  color = '#fff', align = 'center', weight = 600, glow = 0, maxWidth,
} = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  if (glow) {
    ctx.shadowColor = color;
    ctx.shadowBlur = glow * ctx.getTransform().a; // shadows ignore the transform
  }
  ctx.fillText(str, x, y, maxWidth);
  ctx.shadowBlur = 0;
}

export function drawPanel(ctx, x, y, w, h) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fillStyle = 'rgba(8,10,28,0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,140,255,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

// Vertical menu at list { x, y, gap, size }; the selected entry is bright and bracketed.
export function drawItems(ctx, items, selected, { x, y, gap, size }) {
  items.forEach((item, i) => {
    const active = i === selected;
    drawText(ctx, active ? `›  ${item}  ‹` : item, x, y + i * gap, size, {
      color: active ? CYAN : DIM,
      weight: active ? 700 : 600,
      glow: active ? 12 : 0,
    });
  });
}

// Index of the menu entry at a tapped point, or -1.
export function itemAt(point, count, { x, y, gap }) {
  if (!point || Math.abs(point.x - x) > 150) return -1;
  const i = Math.round((point.y - y) / gap);
  return i >= 0 && i < count ? i : -1;
}

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.layers = new Map();
    this.scale = 0;
    this.resize();
  }

  // Called every frame: rotating a phone, collapsing browser bars or moving the window to
  // another display do not all send a resize event.
  fit() {
    const { canvas } = this;
    if (canvas.clientWidth !== this.cssW || canvas.clientHeight !== this.cssH
      || devicePixelRatio !== this.dpr) this.resize();
  }

  resize() {
    this.dpr = devicePixelRatio;
    this.cssW = this.canvas.clientWidth;
    this.cssH = this.canvas.clientHeight;
    const w = this.canvas.width = Math.max(1, Math.round(this.cssW * this.dpr));
    const h = this.canvas.height = Math.max(1, Math.round(this.cssH * this.dpr));

    const style = getComputedStyle(document.documentElement);
    const inset = (side) => (parseFloat(style.getPropertyValue(`--inset-${side}`)) || 0) * this.dpr;
    const left = inset('left');
    const top = inset('top');
    const safeW = Math.max(1, w - left - inset('right'));
    const safeH = Math.max(1, h - top - inset('bottom'));

    this.portrait = w < h;
    const frame = this.portrait ? PORTRAIT : LANDSCAPE;
    const scale = Math.min(safeW / frame.w, safeH / frame.h);
    this.offsetX = Math.round(left + (safeW - frame.w * scale) / 2 - frame.x * scale);
    this.offsetY = Math.round(top + (safeH - frame.h * scale) / 2 - frame.y * scale);
    // The visible part of the virtual space, without notches.
    this.bounds = {
      left: (left - this.offsetX) / scale,
      top: (top - this.offsetY) / scale,
      right: (left + safeW - this.offsetX) / scale,
      bottom: (top + safeH - this.offsetY) / scale,
    };
    this.side = {
      w: frame.panelW,
      left: BOARD_X - frame.panelGap - frame.panelW,
      right: BOARD_X + BOARD_W + frame.panelGap,
      preview: frame.preview,
    };
    this.buttons = this.placeButtons(scale / this.dpr);

    this.sky = this.ctx.createLinearGradient(0, 0, 0, h);
    this.sky.addColorStop(0, '#05060f');
    this.sky.addColorStop(1, '#120a2a');
    this.horizon = h * 0.6;
    this.floor = this.ctx.createLinearGradient(0, this.horizon, 0, h);
    this.floor.addColorStop(0, 'rgba(140,70,255,0)');
    this.floor.addColorStop(1, 'rgba(140,70,255,0.32)');

    this.layers.clear();
    if (scale === this.scale) return;
    this.scale = scale;
    this.glows = COLORS.map((color) => color && this.sprite(color, drawGlow));
    this.bodies = COLORS.map((color) => color && this.sprite(color, drawBody));
  }

  // cssScale: CSS pixels per virtual pixel.
  placeButtons(cssScale) {
    const { bounds, portrait, side } = this;
    const left = bounds.left + BUTTON_MARGIN;
    const right = bounds.right - BUTTON_MARGIN;
    const bottom = bounds.bottom - BUTTON_MARGIN;
    const roomX = (portrait ? CENTER_X : side.left - BUTTON_MARGIN) - left;
    const roomY = bottom - (portrait ? BOARD_Y + BOARD_H + BUTTON_MARGIN : bounds.top);
    return layoutButtons({
      left,
      right,
      bottom,
      keyW: Math.min(roomX / 2, BUTTON_W / cssScale),
      keyH: Math.min(roomY / 2, BUTTON_H / cssScale),
      pause: { x: side.right, y: PAUSE_Y, w: side.w, h: PAUSE_H },
    });
  }

  toVirtual(clientX, clientY) {
    return {
      x: (clientX * this.dpr - this.offsetX) / this.scale,
      y: (clientY * this.dpr - this.offsetY) / this.scale,
    };
  }

  // Offscreen canvas whose virtual (x, y) is its top-left corner.
  offscreen(x, y, w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(w * this.scale);
    canvas.height = Math.ceil(h * this.scale);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(this.scale, 0, 0, this.scale, -x * this.scale, -y * this.scale);
    return { canvas, ctx };
  }

  sprite(color, draw) {
    const size = CELL + 2 * GLOW_PAD;
    const { canvas, ctx } = this.offscreen(-GLOW_PAD, -GLOW_PAD, size, size);
    draw(ctx, color, this.scale);
    return canvas;
  }

  // Draws static content from a cache that lasts until the window changes.
  layer(key, x, y, w, h, draw) {
    let layer = this.layers.get(key);
    if (!layer) {
      // Snap to whole device pixels so text in the layer stays sharp.
      const left = Math.floor(x * this.scale) / this.scale;
      const top = Math.floor(y * this.scale) / this.scale;
      const { canvas, ctx } = this.offscreen(left, top, w + 1, h + 1);
      draw(ctx, this.scale);
      layer = { canvas, left, top };
      this.layers.set(key, layer);
    }
    const { canvas, left, top } = layer;
    this.ctx.drawImage(canvas, left, top, canvas.width / this.scale, canvas.height / this.scale);
  }

  // Paints the full-window background and leaves the virtual transform active.
  begin(time) {
    this.pulse = 0.5 + 0.5 * Math.sin(time / 170); // for things that ask for attention
    const { ctx, horizon } = this;
    const { width: w, height: h } = this.canvas;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = this.sky;
    ctx.fillRect(0, 0, w, h);

    ctx.beginPath();
    for (let i = -16; i <= 16; i++) {
      ctx.moveTo(w / 2 + i * w * 0.035, horizon);
      ctx.lineTo(w / 2 + i * w * 0.2, h);
    }
    const drift = (time / 4000) % 1;
    for (let i = 0; i < 12; i++) {
      const y = horizon + (h - horizon) * ((i + drift) / 12) ** 2.2;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.strokeStyle = this.floor;
    ctx.lineWidth = this.dpr;
    ctx.stroke();

    ctx.setTransform(this.scale, 0, 0, this.scale, this.offsetX, this.offsetY);
  }

  stamp(sprite, x, y, size) {
    const k = size / CELL;
    const full = (CELL + 2 * GLOW_PAD) * k;
    this.ctx.drawImage(sprite, x - GLOW_PAD * k, y - GLOW_PAD * k, full, full);
  }

  // Glows go below all bodies so neighboring blocks do not tint each other.
  drawPiece(id, rot, x, y, size) {
    const cells = SHAPES[id][rot];
    for (const [cx, cy] of cells) this.stamp(this.glows[id], x + cx * size, y + cy * size, size);
    for (const [cx, cy] of cells) this.stamp(this.bodies[id], x + cx * size, y + cy * size, size);
  }

  drawPreview(id, centerX, centerY, size) {
    const box = BOUNDS[id];
    this.drawPiece(
      id, 0,
      centerX - (box.x + box.w / 2) * size,
      centerY - (box.y + box.h / 2) * size,
      size,
    );
  }

  drawBoardFrame() {
    this.layer('board', BOARD_X - 30, BOARD_Y - 30, BOARD_W + 60, BOARD_H + 60, drawFrame);
  }

  // Lasts until the caller restores the context state.
  clipToBoard() {
    this.ctx.beginPath();
    this.ctx.rect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H);
    this.ctx.clip();
  }

  // grayRows: how many rows from the bottom show the game-over color.
  drawStack(game, grayRows) {
    const { grid, clearRows } = game;
    for (const sprites of [this.glows, this.bodies]) {
      for (let row = FIRST_VISIBLE_ROW; row < ROWS; row++) {
        if (clearRows.includes(row)) continue;
        const gray = row >= ROWS - grayRows;
        for (let col = 0; col < COLS; col++) {
          const id = grid[row * COLS + col];
          if (id) this.stamp(sprites[gray ? GARBAGE : id], cellX(col), cellY(row), CELL);
        }
      }
    }
    if (game.phase === 'clearing') this.drawClearingRows(game);
  }

  drawClearingRows({ clearRows, phaseTimer }) {
    const { ctx } = this;
    const left = Math.max(0, phaseTimer / CLEAR_DELAY); // 1 -> 0
    const w = BOARD_W * left * (2 - left);
    const h = CELL * (0.25 + 0.75 * left);
    ctx.fillStyle = '#fff';
    ctx.globalAlpha = 0.35 + 0.65 * left;
    for (const row of clearRows) {
      ctx.fillRect(BOARD_X + (BOARD_W - w) / 2, cellY(row) + (CELL - h) / 2, w, h);
    }
    ctx.globalAlpha = 1;
  }

  // Marks the advised spot: a faint tint of the whole shape. Without edges or separate
  // cells it reads neither as the ghost nor as landed blocks.
  drawTarget(id, { rot, x, y }) {
    const { ctx, pulse } = this;
    ctx.beginPath();
    for (const [cx, cy] of SHAPES[id][rot]) {
      ctx.rect(cellX(x + cx), cellY(y + cy), CELL, CELL);
    }
    ctx.globalAlpha = 0.24 + 0.06 * pulse;
    ctx.fillStyle = COLORS[id];
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Advice to hold: a solid band that snaps in over the stack, so it reads on any pile, and the
  // lit hold panel. age: ms since the advice appeared.
  drawHoldAlert(age) {
    const { ctx, pulse } = this;
    if (age < ALERT_FLASH_MS) {
      ctx.globalAlpha = 0.4 * (1 - age / ALERT_FLASH_MS);
      ctx.fillStyle = YELLOW;
      ctx.fillRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H);
      ctx.globalAlpha = 1;
    }
    const left = 1 - Math.min(1, age / ALERT_IN_MS); // 1 -> 0
    const h = ALERT_H * (1 - left ** 3);
    ctx.fillStyle = '#05060f';
    ctx.fillRect(BOARD_X, ALERT_Y - h / 2 - 5, BOARD_W, h + 10);
    ctx.fillStyle = YELLOW;
    ctx.fillRect(BOARD_X, ALERT_Y - h / 2, BOARD_W, h);
    ctx.fillStyle = `rgba(255,255,255,${0.4 * pulse})`;
    ctx.fillRect(BOARD_X, ALERT_Y - h / 2, BOARD_W, h);

    ctx.save();
    ctx.translate(CENTER_X, ALERT_Y);
    ctx.scale(1 + 0.8 * left, 1 + 0.8 * left);
    drawText(ctx, 'HOLD', 0, 7, 60, { color: '#05060f', weight: 800 }); // 7: capitals sit high
    ctx.restore();
  }

  drawHoldFrame() {
    const { ctx, pulse, side } = this;
    ctx.beginPath();
    ctx.roundRect(side.left, BOARD_Y, side.w, HOLD_H, 8);
    ctx.globalAlpha = 0.12 + 0.16 * pulse;
    ctx.fillStyle = YELLOW;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = YELLOW;
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  drawActivePiece(game) {
    const { ctx } = this;
    const { id, rot, x, y } = game.current;
    const ghostY = game.ghostY();
    const cells = SHAPES[id][rot];

    if (ghostY !== y) {
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = COLORS[id];
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const [cx, cy] of cells) {
        ctx.roundRect(cellX(x + cx) + 3, cellY(ghostY + cy) + 3, CELL - 6, CELL - 6, 4);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    this.drawPiece(id, rot, cellX(x), cellY(y), CELL);

    if (game.lockTimer > 0) {
      ctx.fillStyle = `rgba(5,6,15,${0.4 * Math.min(1, game.lockTimer / LOCK_DELAY)})`;
      for (const [cx, cy] of cells) {
        ctx.fillRect(cellX(x + cx) + 1, cellY(y + cy) + 1, CELL - 2, CELL - 2);
      }
    }
  }

  // stats: [label, value] pairs, top to bottom.
  drawSidePanels(game, stats, showPieces) {
    const { ctx, side } = this;
    const leftX = side.left + side.w / 2;
    const rightX = side.right + side.w / 2;
    const labels = stats.map(([label]) => label);
    this.layer(
      `panels ${labels}`,
      side.left - 2, BOARD_Y - 2, side.right + side.w - side.left + 4, BOARD_H,
      (layer) => drawPanels(layer, side, labels),
    );

    stats.forEach(([, value], i) => {
      drawText(ctx, value, leftX, STATS_Y + i * STAT_H + 42, 24, {
        weight: 700, maxWidth: side.w - 16,
      });
    });

    if (!showPieces) return;
    if (game.hold) {
      ctx.globalAlpha = game.holdUsed ? 0.35 : 1;
      this.drawPreview(game.hold, leftX, BOARD_Y + 68, side.preview);
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < PREVIEW; i++) {
      this.drawPreview(game.queue[i], rightX, BOARD_Y + 74 + i * 78, side.preview);
    }
  }

  // advised: icon of a button to light up, if any.
  drawButtons(touch, advised) {
    for (const button of this.buttons) {
      const { icon, x, y, w, h } = button;
      this.layer(`button ${icon}`, x, y, w, h, (layer) => drawButton(layer, button));
      if (icon === advised || touch.isDown(button)) drawPressed(this.ctx, button);
    }
  }

  // Darkens the board behind overlay text.
  dimBoard(alpha) {
    this.ctx.fillStyle = `rgba(5,6,15,${alpha})`;
    this.ctx.fillRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H);
  }
}

function drawGlow(ctx, color, scale) {
  ctx.shadowColor = color;
  ctx.shadowBlur = 11 * scale;
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(2, 2, CELL - 4, CELL - 4, 5);
  ctx.fill();
}

function drawBody(ctx, color) {
  ctx.beginPath();
  ctx.roundRect(1, 1, CELL - 2, CELL - 2, 5);
  ctx.fillStyle = color;
  ctx.fill();
  const shade = ctx.createLinearGradient(0, 0, 0, CELL);
  shade.addColorStop(0, 'rgba(255,255,255,0.38)');
  shade.addColorStop(0.45, 'rgba(255,255,255,0)');
  shade.addColorStop(1, 'rgba(0,0,20,0.42)');
  ctx.fillStyle = shade;
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(3, 3, CELL - 6, CELL - 6, 3.5);
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawFrame(ctx, scale) {
  ctx.fillStyle = 'rgba(6,8,22,0.82)';
  ctx.fillRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H);

  ctx.beginPath();
  for (let col = 1; col < COLS; col++) {
    ctx.moveTo(BOARD_X + col * CELL, BOARD_Y);
    ctx.lineTo(BOARD_X + col * CELL, BOARD_Y + BOARD_H);
  }
  for (let y = CELL; y < BOARD_H; y += CELL) {
    ctx.moveTo(BOARD_X, BOARD_Y + y);
    ctx.lineTo(BOARD_X + BOARD_W, BOARD_Y + y);
  }
  ctx.strokeStyle = 'rgba(130,150,255,0.09)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const edge = ctx.createLinearGradient(BOARD_X, BOARD_Y, BOARD_X + BOARD_W, BOARD_Y + BOARD_H);
  edge.addColorStop(0, CYAN);
  edge.addColorStop(1, MAGENTA);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 3;
  ctx.shadowBlur = 16 * scale;
  for (const glow of [CYAN, MAGENTA]) {
    ctx.shadowColor = glow;
    ctx.beginPath();
    ctx.roundRect(BOARD_X - 2.5, BOARD_Y - 2.5, BOARD_W + 5, BOARD_H + 5, 5);
    ctx.stroke();
  }
}

function drawPanels(ctx, { left, right, w }, stats) {
  const label = (str, x, y) => drawText(ctx, str, x + w / 2, y, 13, { color: DIM, weight: 700 });
  drawPanel(ctx, left, BOARD_Y, w, HOLD_H);
  label('HOLD', left, BOARD_Y + 18);
  drawPanel(ctx, right, BOARD_Y, w, NEXT_H);
  label('NEXT', right, BOARD_Y + 18);
  stats.forEach((name, i) => {
    const y = STATS_Y + i * STAT_H;
    drawPanel(ctx, left, y, w, STAT_H - 12);
    label(name, left, y + 17);
  });
}
