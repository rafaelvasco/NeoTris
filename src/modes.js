// rules    options for the Game constructor
// levels   whether the player picks the level; otherwise it is 1, to keep records comparable
// record   where storage keeps the best result, and whether that is a time or a score
// advisor  whether the best play is marked
// panels   numbers shown during play, results those after it; ids as in PlayScene.stat
export const MODES = [
  {
    id: 'marathon', name: 'MARATHON', hint: 'Gets faster every 10 lines',
    rules: {}, levels: true, song: 'neon', record: { key: 'best', timed: false },
    panels: ['score', 'best', 'level', 'lines'], results: ['score', 'level', 'lines'],
  },
  {
    id: 'zen', name: 'ZEN', hint: 'Never gets faster, never ends',
    rules: { fixedLevel: true, endless: true }, levels: true, song: 'calm', record: null,
    panels: ['score', 'level', 'lines'], results: ['score', 'level', 'lines'],
  },
  {
    id: 'training', name: 'TRAINING', hint: 'Shows where to drop, or when to hold',
    rules: { fixedLevel: true }, levels: true, song: 'neon', record: null, advisor: true,
    panels: ['score', 'level', 'lines'], results: ['score', 'level', 'lines'],
  },
  {
    id: 'sprint', name: 'SPRINT', hint: 'Clear 40 lines as fast as you can',
    rules: { fixedLevel: true, goalLines: 40 }, levels: false, song: 'neon',
    record: { key: 'bestSprint', timed: true },
    panels: ['time', 'best', 'left'], results: ['time', 'left', 'score'],
  },
  {
    id: 'ultra', name: 'ULTRA', hint: 'Score as much as you can in 2 minutes',
    rules: { fixedLevel: true, timeLimit: 120_000 }, levels: false, song: 'neon',
    record: { key: 'bestUltra', timed: false },
    panels: ['time', 'score', 'best', 'lines'], results: ['score', 'best', 'lines'],
  },
  {
    id: 'dig', name: 'DIG', hint: 'Clear the 10 gray rows as fast as you can',
    rules: { fixedLevel: true, garbageRows: 10 }, levels: false, song: 'neon',
    record: { key: 'bestDig', timed: true },
    panels: ['time', 'best', 'left'], results: ['time', 'left', 'score'],
  },
];

export const modeById = (id) => MODES.find((mode) => mode.id === id);
