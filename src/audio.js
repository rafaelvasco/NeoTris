const SFX_GAIN = 0.5;
const MUSIC_GAIN = 0.22;
const SILENCE = 0.0001; // exponential ramps cannot reach 0
const ATTACK = 0.005;

const TICK_MS = 25;
const LOOKAHEAD = 0.1;

const C5 = 72, E5 = 76, G5 = 79, C6 = 84, E6 = 88, A6 = 93;
const freq = (midi) => 440 * 2 ** ((midi - 69) / 12);

const minor = (root) => [root, root + 3, root + 7];
const major = (root) => [root, root + 4, root + 7];
const ARPEGGIO = [0, 1, 2, 3, 2, 1, 2, 3]; // 3 = root an octave up
const LEAD_START = 4 * 16;
const DRUMS_FULL_FROM = 4 * 16;

// chords  one [root, third, fifth] triad per bar
// lead    eighth notes from bar 5; "_" sustains the previous note
// play    name of the Audio method that schedules a sixteenth step
const NEON_LOOP = [minor(57), major(53), major(60), major(55)];
const CALM_LOOP = [major(53), major(46), major(53), major(48)];
const SONGS = {
  neon: {
    bpm: (level) => 120 + 2 * (Math.min(level, 20) - 1),
    chords: [
      ...NEON_LOOP, ...NEON_LOOP, ...NEON_LOOP, minor(50), major(53), major(55), major(52),
    ],
    lead: parseLead(`
      69 _ 72 _ 76 _ 74 72 | 77 _ 76 72 _ _ 69 _ | 67 _ 72 _ 76 _ 79 76 | 74 _ _ 71 74 _ _ _ |
      81 _ 79 76 _ _ 72 76 | 77 _ 76 _ 72 _ 69 72 | 76 _ 74 72 _ _ 67 _ | 71 _ 74 _ 79 _ _ _
    `),
    play: 'playNeon',
  },
  calm: { // F major
    bpm: () => 84,
    chords: [
      ...CALM_LOOP, ...CALM_LOOP, major(46), major(53), minor(55), major(48),
      major(53), major(48), major(46), major(48),
    ],
    lead: parseLead(`
      69 _ 72 _ 77 _ _ _ | 74 _ 77 _ 74 _ _ _ | 72 _ _ 69 72 _ 74 _ | 72 _ _ _ 67 _ _ _ |
      70 _ 74 _ 77 _ 74 _ | 72 _ _ _ 69 _ _ _ | 70 _ 69 _ 67 _ 70 _ | 76 _ 74 _ 72 _ _ _
    `),
    play: 'playCalm',
  },
};

function parseLead(source) {
  const notes = [];
  let last = null;
  for (const token of source.replaceAll('|', ' ').trim().split(/\s+/)) {
    if (token === '_') {
      last.length++;
      notes.push(null);
    } else {
      last = { midi: Number(token), length: 1 };
      notes.push(last);
    }
  }
  return notes;
}

export class Audio {
  constructor() {
    this.ctx = null;
    this.musicOn = true;
    this.sfxOn = true;
    this.timer = 0;
    this.step = 0;
    this.nextTime = 0;
    this.setSong('neon', 1);
  }

  get running() {
    return this.ctx?.state === 'running';
  }

  // Call from user gestures: browsers refuse to start audio otherwise.
  unlock() {
    if (!this.ctx) this.build();
    if (!this.running) this.ctx.resume().catch(() => {});
  }

  build() {
    const ctx = this.ctx = new AudioContext();
    const gain = (value, to) => {
      const node = ctx.createGain();
      node.gain.value = value;
      node.connect(to);
      return node;
    };
    const filter = (type, frequency, to) => {
      const node = ctx.createBiquadFilter();
      node.type = type;
      node.frequency.value = frequency;
      node.connect(to);
      return node;
    };

    const compressor = ctx.createDynamicsCompressor();
    compressor.connect(ctx.destination);
    this.sfx = gain(this.sfxOn ? SFX_GAIN : 0, compressor);
    this.music = gain(this.musicOn ? MUSIC_GAIN : 0, compressor);
    this.musicFade = gain(1, this.music); // cuts ringing notes on stop

    this.thud = filter('lowpass', 900, this.sfx);
    this.bass = filter('lowpass', 500, this.musicFade);
    this.hat = filter('highpass', 7000, this.musicFade);
    this.snare = filter('highpass', 1500, this.musicFade);

    this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }

  setMusic(on) {
    this.musicOn = on;
    if (this.ctx) this.music.gain.value = on ? MUSIC_GAIN : 0;
  }

  setSfx(on) {
    this.sfxOn = on;
    if (this.ctx) this.sfx.gain.value = on ? SFX_GAIN : 0;
  }

  setSong(name, level) {
    this.song = SONGS[name];
    this.setLevel(level);
  }

  setLevel(level) {
    this.stepLength = 60 / this.song.bpm(level) / 4;
  }

  startMusic({ rewind = false } = {}) {
    if (rewind) this.step = 0;
    this.nextTime = 0;
    if (this.ctx) {
      this.musicFade.gain.cancelScheduledValues(0);
      this.musicFade.gain.setValueAtTime(1, this.ctx.currentTime);
    }
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  stopMusic() {
    clearInterval(this.timer);
    if (this.ctx) this.musicFade.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
  }

  // Keeps polling while the context is suspended, so music begins once it is unlocked.
  tick() {
    if (!this.running) return;
    const now = this.ctx.currentTime;
    if (this.nextTime < now) this.nextTime = now + 0.02;
    while (this.nextTime < now + LOOKAHEAD) {
      if (this.musicOn) this[this.song.play](this.step, this.nextTime);
      this.nextTime += this.stepLength;
      this.step = (this.step + 1) % (this.song.chords.length * 16);
    }
  }

  playCalm(step, t) {
    const out = this.musicFade;
    const beat = step % 16;
    const chord = this.song.chords[step >> 4];
    const bar = 16 * this.stepLength;

    if (beat === 0) {
      for (const note of chord) {
        this.tone(out, 'triangle', freq(note + 12), t, bar * 1.2, 0.08, { attack: 0.7, hold: bar * 0.5 });
      }
    }
    if (beat % 8 === 0) {
      this.tone(this.bass, 'triangle', freq(chord[0] - 12), t, bar * 0.48, 0.38, { attack: 0.03 });
    }
    if (beat % 2) return;
    const tone = ARPEGGIO[step / 2 % 8];
    const arp = tone === 3 ? chord[0] + 12 : chord[tone];
    this.tone(out, 'sine', freq(arp + 12), t, this.stepLength * 6, 0.13, { attack: 0.02 });
    const lead = this.song.lead[(step - LEAD_START) / 2];
    if (lead) {
      const length = lead.length * 2 * this.stepLength;
      this.tone(out, 'triangle', freq(lead.midi), t, length * 1.3, 0.25, { attack: 0.05, hold: length * 0.3 });
    }
  }

  playNeon(step, t) {
    const out = this.musicFade;
    const beat = step % 16;
    const chord = this.song.chords[step >> 4];

    const tone = ARPEGGIO[step % 8];
    const arp = tone === 3 ? chord[0] + 12 : chord[tone];
    this.tone(out, 'square', freq(arp + 12), t, this.stepLength * 0.9, 0.09);

    if (beat % 2 === 0) {
      this.tone(this.bass, 'sawtooth', freq(chord[0] - 12), t, this.stepLength * 1.8, 0.55);
      const lead = this.song.lead[(step - LEAD_START) / 2];
      if (lead) this.tone(out, 'triangle', freq(lead.midi), t, lead.length * 2 * this.stepLength, 0.5);
    }
    if (beat % 4 === 0) this.tone(out, 'sine', 120, t, 0.14, 0.9, { to: 45 });
    if (beat % 4 === 2) this.noise(this.hat, t, 0.04, 0.25);
    if (step >= DRUMS_FULL_FROM && beat % 8 === 4) {
      this.noise(this.snare, t, 0.13, 0.35);
      this.tone(out, 'triangle', 180, t, 0.09, 0.4);
    }
  }

  play(name, { lines = 1 } = {}) {
    if (!this.running) return;
    const out = this.sfx;
    const t = this.ctx.currentTime;
    const arpeggio = (type, notes, spacing, peak, options) => {
      notes.forEach((note, i) => {
        this.tone(out, type, freq(note), t + i * spacing, spacing * 1.6, peak, options);
      });
    };
    switch (name) {
      case 'move': return this.tone(out, 'square', 220, t, 0.03, 0.12);
      case 'rotate': return this.tone(out, 'triangle', 440, t, 0.05, 0.4, { to: 520 });
      case 'spin': return this.tone(out, 'triangle', 520, t, 0.14, 0.6, { to: 1040 });
      case 'hold': return this.tone(out, 'sine', 330, t, 0.09, 0.5, { to: 494 });
      case 'adviseHold': return arpeggio('triangle', [E6, A6], 0.08, 0.5);
      case 'lock': return this.tone(out, 'sine', 140, t, 0.07, 0.6, { to: 90 });
      case 'hardDrop':
        this.tone(out, 'sine', 160, t, 0.13, 0.9, { to: 45 });
        return this.noise(this.thud, t, 0.06, 0.5);
      case 'clear': {
        const up = 2 * (lines - 1);
        return arpeggio('sawtooth', [C5 + up, E5 + up, G5 + up], 0.07, 0.3);
      }
      case 'tetris':
        arpeggio('sawtooth', [C5, E5, G5, C6, E6], 0.08, 0.22, { detune: -8 });
        return arpeggio('sawtooth', [C5, E5, G5, C6, E6], 0.08, 0.22, { detune: 8 });
      case 'levelUp': return arpeggio('square', [G5, C6, E6], 0.09, 0.2);
      case 'gameOver': return this.tone(out, 'sawtooth', 440, t, 0.9, 0.4, { to: 55 });
      case 'finish': return arpeggio('square', [C5, G5, C6, E6, C6, E6], 0.11, 0.2);
      case 'wipe': return this.tone(out, 'sine', 330, t, 0.7, 0.5, { to: 110 });
      case 'ui': return this.tone(out, 'square', 660, t, 0.04, 0.2);
    }
  }

  tone(out, type, frequency, t, duration, peak, { to = 0, detune = 0, attack, hold } = {}) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + duration);
    osc.detune.value = detune;
    osc.connect(this.envelope(out, t, duration, peak, attack, hold));
    osc.start(t);
    osc.stop(t + duration);
  }

  noise(out, t, duration, peak) {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.connect(this.envelope(out, t, duration, peak));
    source.start(t);
    source.stop(t + duration);
  }

  envelope(out, t, duration, peak, attack = ATTACK, hold = 0) {
    const node = this.ctx.createGain();
    node.gain.setValueAtTime(SILENCE, t);
    node.gain.linearRampToValueAtTime(peak, t + attack);
    if (hold) node.gain.setValueAtTime(peak, t + attack + hold);
    node.gain.exponentialRampToValueAtTime(SILENCE, t + duration);
    node.connect(out);
    return node;
  }
}
