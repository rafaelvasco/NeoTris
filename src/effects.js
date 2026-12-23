import { COLORS, SHAPES } from './engine/pieces.js';
import { BOARD_X, BOARD_W, BOARD_Y, CELL, cellX, cellY, drawText } from './render.js';

const POOL = 400;
const GRAVITY = 0.0009; // virtual px per ms^2
const TRAIL_MS = 180;
const POPUP_MS = 900;
const POPUP_RISE = 46;

export class Effects {
  constructor() {
    this.particles = Array.from({ length: POOL }, () => ({
      x: 0, y: 0, vx: 0, vy: 0, life: 0, duration: 1, color: '',
    }));
    this.nextParticle = 0;
    this.clear();
  }

  clear() {
    for (const p of this.particles) p.life = 0;
    this.trails = [];
    this.popup = null;
    this.shakeTime = 0;
    this.shakeDuration = 1;
    this.shakeSize = 0;
    this.shakeSideways = false;
  }

  burst(cells, perCell) {
    for (const { x, y, id } of cells) {
      for (let i = 0; i < perCell; i++) {
        const p = this.particles[this.nextParticle];
        this.nextParticle = (this.nextParticle + 1) % POOL;
        const angle = Math.random() * Math.PI * 2;
        const speed = 0.05 + Math.random() * 0.28;
        p.x = cellX(x + Math.random());
        p.y = cellY(y + Math.random());
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed - 0.12;
        p.life = p.duration = 450 + Math.random() * 450;
        p.color = COLORS[id];
      }
    }
  }

  trail({ id, rot, x, fromY, toY }) {
    if (toY === fromY) return;
    const tops = new Map(); // column -> topmost cell
    for (const [cx, cy] of SHAPES[id][rot]) tops.set(cx, Math.min(cy, tops.get(cx) ?? cy));
    const columns = [...tops].map(([cx, cy]) => ({
      x: cellX(x + cx),
      top: Math.max(BOARD_Y, cellY(fromY + cy)),
      bottom: Math.max(BOARD_Y, cellY(toY + cy)),
    }));
    this.trails.push({ columns, color: COLORS[id], life: TRAIL_MS });
  }

  shake(size, duration, sideways) {
    this.shakeSize = size;
    this.shakeDuration = this.shakeTime = duration;
    this.shakeSideways = sideways;
  }

  // lines: [{ text, size, color }], stacked top to bottom.
  showPopup(lines) {
    this.popup = { lines, life: POPUP_MS };
  }

  update(dt) {
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.vy += GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (const trail of this.trails) trail.life -= dt;
    while (this.trails.length && this.trails[0].life <= 0) this.trails.shift();
    this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (this.popup && (this.popup.life -= dt) <= 0) this.popup = null;
  }

  applyShake(ctx) {
    if (!this.shakeTime) return;
    const size = this.shakeSize * this.shakeTime / this.shakeDuration;
    if (this.shakeSideways) {
      ctx.translate(Math.sin(this.shakeTime * 0.11) * size, Math.cos(this.shakeTime * 0.17) * size);
    } else {
      ctx.translate(0, size);
    }
  }

  render(ctx) {
    ctx.globalCompositeOperation = 'lighter';
    for (const { columns, color, life } of this.trails) {
      ctx.globalAlpha = 0.55 * life / TRAIL_MS;
      for (const { x, top, bottom } of columns) {
        const fade = ctx.createLinearGradient(0, top, 0, bottom);
        fade.addColorStop(0, `${color}00`);
        fade.addColorStop(1, color);
        ctx.fillStyle = fade;
        ctx.fillRect(x + 2, top, CELL - 4, bottom - top);
      }
    }
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      const t = p.life / p.duration;
      const size = 2 + 4 * t;
      ctx.globalAlpha = t;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - size / 2, p.y - size / 2, size, size);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    if (this.popup) this.renderPopup(ctx);
  }

  renderPopup(ctx) {
    const { lines, life } = this.popup;
    const age = 1 - life / POPUP_MS;
    ctx.globalAlpha = Math.min(1, life / 350);
    let y = BOARD_Y + 230 - POPUP_RISE * age * (2 - age);
    for (const { text, size, color } of lines) {
      y += size * 0.65;
      drawText(ctx, text, BOARD_X + BOARD_W / 2, y, size, {
        color, weight: 800, glow: 14, maxWidth: BOARD_W - 20,
      });
      y += size * 0.65;
    }
    ctx.globalAlpha = 1;
  }
}
