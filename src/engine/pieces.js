// Coordinates: x right, y down. A piece id doubles as its grid cell value (0 = empty).
export const I = 1, O = 2, T = 3, S = 4, Z = 5, J = 6, L = 7;

export const GARBAGE = 8; // a cell that never was part of a piece

export const COLORS = [
  null, '#22e6ff', '#ffd92e', '#c44dff', '#3dff7a', '#ff3b5c', '#3d6bff', '#ff9a2e', '#5b6078',
];

const SPAWN = {
  [I]: [4, [[0, 1], [1, 1], [2, 1], [3, 1]]],
  [O]: [2, [[0, 0], [1, 0], [0, 1], [1, 1]]],
  [T]: [3, [[1, 0], [0, 1], [1, 1], [2, 1]]],
  [S]: [3, [[1, 0], [2, 0], [0, 1], [1, 1]]],
  [Z]: [3, [[0, 0], [1, 0], [1, 1], [2, 1]]],
  [J]: [3, [[0, 0], [0, 1], [1, 1], [2, 1]]],
  [L]: [3, [[2, 0], [0, 1], [1, 1], [2, 1]]],
};

// SHAPES[id][rot]: rot 0 = spawn, 1 = clockwise, 2 = half turn, 3 = counterclockwise.
export const SHAPES = [null];
for (let id = I; id <= L; id++) {
  const [size, spawn] = SPAWN[id];
  const rotations = [spawn];
  for (let rot = 1; rot < 4; rot++) {
    rotations.push(rotations[rot - 1].map(([x, y]) => [size - 1 - y, x]));
  }
  SHAPES.push(rotations);
}

// Published SRS tables are y-up; this is the only place they are flipped to y-down.
const flip = (tests) => tests.map(([x, y]) => [x, y === 0 ? 0 : -y]);

const JLSTZ = {
  toR: flip([[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]]),
  fromR: flip([[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]]),
  toL: flip([[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]]),
  fromL: flip([[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]]),
};
const JLSTZ_KICKS = {
  '01': JLSTZ.toR, '21': JLSTZ.toR,
  '10': JLSTZ.fromR, '12': JLSTZ.fromR,
  '23': JLSTZ.toL, '03': JLSTZ.toL,
  '32': JLSTZ.fromL, '30': JLSTZ.fromL,
};

const I_A = flip([[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]]);
const I_B = flip([[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]]);
const I_C = flip([[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]]);
const I_D = flip([[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]]);
const I_KICKS = {
  '01': I_A, '32': I_A,
  '10': I_B, '23': I_B,
  '12': I_C, '03': I_C,
  '21': I_D, '30': I_D,
};

const NO_KICK = [[0, 0]];

export function kicks(id, from, to) {
  if (id === O) return NO_KICK;
  return (id === I ? I_KICKS : JLSTZ_KICKS)[`${from}${to}`];
}
