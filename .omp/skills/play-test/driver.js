// Helpers for omp's JavaScript eval kernel; load with %load. See SKILL.md.

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Runs fn in the page with one JSON-serializable argument.
function inPage(tab, fn, arg = null) {
  return tab.evaluate(`(${fn})(${JSON.stringify(arg)})`);
}

async function openGame({
  url = 'http://localhost:5173/', width = 1280, height = 720, keepSettings = false, touch = false,
} = {}) {
  const tab = await browser.open({
    name: 'neotris', url, app: 'chromium', viewport: { width, height },
  });
  if (touch) await phone(tab, width, height);
  if (!keepSettings) await inPage(tab, () => localStorage.removeItem('neotris'));
  // The user's controller reaches this browser too, even while they play elsewhere.
  await tab.addInitScript('navigator.getGamepads = () => [];');
  await tab.reload();
  await waitFor(tab, (s) => s.scene === 'MenuScene');
  return tab;
}

async function key(tab, name, ms = 40) {
  await tab.keyDown(name);
  await sleep(ms);
  await tab.keyUp(name);
  await sleep(50);
}

function state(tab) {
  return inPage(tab, () => {
    const { audio, scene, settings } = window.neotris ?? {};
    const game = scene?.game;
    return {
      scene: scene?.constructor.name,
      state: scene?.state,
      mode: settings?.mode,
      time: game?.time,
      left: game?.left,
      hint: scene?.advisor?.hint ?? null,
      phase: game?.phase,
      piece: game?.current && { ...game.current },
      hold: game?.hold,
      score: game?.score,
      level: game?.level,
      lines: game?.lines,
      best: settings?.best,
      audio: audio?.ctx?.state ?? null,
    };
  });
}

async function waitFor(tab, predicate, ms = 5000) {
  const deadline = Date.now() + ms;
  let current;
  do {
    current = await state(tab);
    if (predicate(current)) return current;
    await sleep(30);
  } while (Date.now() < deadline);
  throw new Error(`waitFor timed out at ${JSON.stringify(current)}`);
}

// mode: an id from src/modes.js; without it the mode selected in the menu.
async function startGame(tab, mode = null) {
  if (mode) await inPage(tab, (mode) => { window.neotris.settings.mode = mode; }, mode);
  await key(tab, 'Enter');
  return waitFor(tab, (s) => s.state === 'playing');
}

// rows: bottom rows as 10-character strings, or null to keep the board.
function stage(tab, rows, piece = null) {
  return inPage(tab, ({ rows, piece }) => {
    const { game } = window.neotris.scene;
    if (game.phase !== 'falling') throw new Error(`cannot stage while ${game.phase}`);
    if (rows) {
      const cells = rows.join('');
      if (cells.length !== rows.length * 10) throw new Error('every row needs 10 characters');
      game.grid.fill(0);
      game.grid.set([...cells].map((c) => (c === '.' ? 0 : Number(c))), 400 - cells.length);
    }
    if (piece) game.current = piece;
  }, { rows, piece });
}

// Greedy bot that keeps the right column open for Tetrises.
async function autoplay(tab, pieces) {
  await inPage(tab, (pieces) => {
    const { scene } = window.neotris;
    const { game } = scene;
    const idle = { held: {}, pressed: {} };

    const cost = (grid) => {
      const tops = Array(10).fill(40);
      let holes = 0;
      for (let x = 0; x < 10; x++) {
        for (let y = 0; y < 40; y++) {
          if (grid[y * 10 + x]) tops[x] = Math.min(tops[x], y);
          else if (tops[x] < 40) holes++;
        }
      }
      let height = 0;
      let bumps = 0;
      for (let x = 0; x < 9; x++) {
        height += 40 - tops[x];
        if (x < 8) bumps += Math.abs(tops[x] - tops[x + 1]);
      }
      return holes * 40 + bumps * 3 + height + (40 - tops[9]) * 12;
    };

    // Locks the piece in a copy of the game and scores the resulting board.
    const tryPlacement = (piece) => {
      const copy = Object.assign(Object.create(Object.getPrototypeOf(game)), game, {
        grid: game.grid.slice(), events: [], clearRows: [], current: { ...piece },
      });
      copy.current.y = copy.ghostY();
      copy.lock();
      if (copy.phase === 'clearing') copy.removeRows();
      return cost(copy.grid) - (copy.lines - game.lines === 4 ? 300 : 0);
    };

    for (let n = 0; n < pieces && game.phase === 'falling'; n++) {
      const { id, y } = game.current;
      let best = null;
      for (let rot = 0; rot < 4; rot++) {
        for (let x = -2; x < 10; x++) {
          if (game.collides(id, rot, x, y)) continue;
          const score = tryPlacement({ id, rot, x, y });
          if (!best || score < best.score) best = { score, rot, x };
        }
      }
      game.current = { id, rot: best.rot, x: best.x, y };
      game.step(1, { held: {}, pressed: { hardDrop: true } });
      while (game.phase === 'clearing' || game.phase === 'entry') game.step(10, idle);
    }
    // Skipped frames would otherwise replay every sound and effect at once.
    if (game.phase !== 'over') game.drainEvents();
    scene.effects.clear();
  }, pieces);
  return state(tab);
}

// Emulates a touch screen of this size in CSS pixels.
function phone(tab, width, height, deviceScaleFactor = 3) {
  return tab.emulate({ viewport: { width, height, deviceScaleFactor, isMobile: true, hasTouch: true } });
}

// Drags one finger along virtual points [x, y], ms for each leg; a single point is a tap.
async function finger(tab, points, ms = 50) {
  const path = await inPage(tab, (points) => {
    const { view } = window.neotris;
    return points.map(([x, y]) => [
      (x * view.scale + view.offsetX) / view.dpr, (y * view.scale + view.offsetY) / view.dpr,
    ]);
  }, points);
  await tab.run(async ({ page }, path, ms) => {
    const pause = (time) => new Promise((resolve) => setTimeout(resolve, time));
    const { touchscreen } = page;
    await touchscreen.touchStart(...path[0]);
    if (path.length === 1) await pause(ms);
    for (let leg = 1; leg < path.length; leg++) {
      const [[x0, y0], [x1, y1]] = [path[leg - 1], path[leg]];
      const start = performance.now();
      for (let k = 0; k < 1;) {
        await pause(8);
        k = Math.min(1, (performance.now() - start) / ms);
        await touchscreen.touchMove(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k);
      }
    }
    await touchscreen.touchEnd();
  }, { args: [path, ms] });
  await sleep(50);
}

// Touches an on-screen button: left, right, softDrop, hardDrop, rotateCW, rotateCCW, hold, pause.
async function thumb(tab, icon, ms = 50) {
  const point = await inPage(tab, (icon) => {
    const { x, y, w, h } = window.neotris.view.buttons.find((button) => button.icon === icon);
    return [x + w / 2, y + h / 2];
  }, icon);
  await finger(tab, [point], ms);
}

function connectPad(tab) {
  return inPage(tab, () => {
    window.testPad = {
      index: 0, id: 'test pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    navigator.getGamepads = () => [window.testPad, null, null, null];
  });
}

async function button(tab, index, ms = 50) {
  await inPage(tab, (i) => { window.testPad.buttons[i].pressed = true; }, index);
  await sleep(ms);
  await inPage(tab, (i) => { window.testPad.buttons[i].pressed = false; }, index);
  await sleep(50);
}
