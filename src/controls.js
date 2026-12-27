// Placement and look of the on-screen touch buttons, in virtual coordinates.

const INSET = 5; // gap around the drawn shape; the touch area itself has no gaps
const CYAN = '#22e6ff';
const VIOLET = '#c44dff';
const MAGENTA = '#ff3bd4';
const YELLOW = '#ffd92e';

// Two clusters of 2x2 cells, one per thumb, in the bottom corners of the given area.
export function layoutButtons({ left, right, bottom, keyW, keyH, pause }) {
  const top = bottom - 2 * keyH;
  const middle = bottom - keyH;
  const rightX = right - 2 * keyW;
  const key = (icon, color, action, x, y, w = keyW, slide = false) => ({
    icon, color, actions: [action], slide, x, y, w, h: keyH,
  });
  return [
    key('left', CYAN, 'left', left, top, keyW, true),
    key('right', CYAN, 'right', left + keyW, top, keyW, true),
    key('softDrop', CYAN, 'softDrop', left, middle, 2 * keyW, true),
    key('rotateCCW', VIOLET, 'rotateCCW', rightX, top),
    key('rotateCW', VIOLET, 'rotateCW', rightX + keyW, top),
    key('hold', YELLOW, 'hold', rightX, middle),
    key('hardDrop', MAGENTA, 'hardDrop', rightX + keyW, middle),
    { icon: 'pause', color: '#8b93b8', actions: ['start'], slide: false, ...pause },
  ];
}

function shape(ctx, { x, y, w, h }) {
  ctx.beginPath();
  ctx.roundRect(x + INSET, y + INSET, w - 2 * INSET, h - 2 * INSET, 14);
}

export function drawButton(ctx, button) {
  const { x, y, w, h, icon, color } = button;
  shape(ctx, button);
  ctx.fillStyle = 'rgba(8,10,28,0.72)';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.globalAlpha = 1;

  const r = Math.min(w, h) * 0.2;
  ctx.translate(x + w / 2, y + h / 2);
  ctx.lineWidth = r * 0.28;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  ICONS[icon](ctx, r);
  ctx.stroke();
}

export function drawPressed(ctx, button) {
  shape(ctx, button);
  ctx.globalAlpha = 0.32;
  ctx.fillStyle = button.color;
  ctx.fill();
  ctx.globalAlpha = 1;
}

function lines(ctx, r, ...points) {
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x * r, y * r) : ctx.moveTo(x * r, y * r)));
}

// Clockwise arrow; turn -1 mirrors it.
function rotation(ctx, r, turn) {
  const end = Math.PI * 0.3;
  ctx.scale(turn, 1);
  ctx.arc(0, 0, r, -Math.PI * 0.95, end);
  const x = Math.cos(end);
  const y = Math.sin(end);
  lines(ctx, r, [x + 0.62, y - 0.22], [x, y], [x - 0.1, y - 0.65]);
}

const ICONS = {
  left: (ctx, r) => lines(ctx, r, [0.5, -1], [-0.5, 0], [0.5, 1]),
  right: (ctx, r) => lines(ctx, r, [-0.5, -1], [0.5, 0], [-0.5, 1]),
  softDrop: (ctx, r) => lines(ctx, r, [-1, -0.5], [0, 0.5], [1, -0.5]),
  hardDrop(ctx, r) {
    lines(ctx, r, [-0.9, -0.3], [0, 0.6], [0.9, -0.3]);
    lines(ctx, r, [0, -1.2], [0, 0.6]);
    lines(ctx, r, [-1, 1.2], [1, 1.2]);
  },
  rotateCW: (ctx, r) => rotation(ctx, r, 1),
  rotateCCW: (ctx, r) => rotation(ctx, r, -1),
  hold(ctx, r) { // a piece going into its slot
    lines(ctx, r, [-1.1, 0.2], [-1.1, 1.1], [1.1, 1.1], [1.1, 0.2]);
    lines(ctx, r, [0, -1.2], [0, 0.4]);
    lines(ctx, r, [-0.55, -0.15], [0, 0.4], [0.55, -0.15]);
  },
  pause(ctx, r) {
    lines(ctx, r, [-0.45, -0.8], [-0.45, 0.8]);
    lines(ctx, r, [0.45, -0.8], [0.45, 0.8]);
  },
};
