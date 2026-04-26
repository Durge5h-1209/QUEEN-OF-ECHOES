let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor = (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
    if (!Ctor) return null;
    ctx = new Ctor();
    masterGain = ctx.createGain();
    masterGain.gain.value = 0.5;
    masterGain.connect(ctx.destination);
  }
  return ctx;
}

export function unlockAudio() {
  const c = getCtx();
  if (c && c.state === "suspended") {
    c.resume().catch(() => {});
  }
}

type ToneOpts = {
  freq: number;
  endFreq?: number;
  duration: number;
  type?: OscillatorType;
  volume?: number;
  attack?: number;
  delay?: number;
};

function tone(o: ToneOpts) {
  const c = getCtx();
  if (!c || !masterGain) return;
  const start = c.currentTime + (o.delay ?? 0);
  const dur = o.duration;
  const vol = o.volume ?? 0.3;

  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? "square";
  osc.frequency.setValueAtTime(o.freq, start);
  if (o.endFreq != null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.endFreq), start + dur);
  }
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(vol, start + (o.attack ?? 0.005));
  g.gain.exponentialRampToValueAtTime(0.001, start + dur);
  osc.connect(g).connect(masterGain);
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

function noiseBurst(opts: { duration: number; volume?: number; lowpass?: number; delay?: number }) {
  const c = getCtx();
  if (!c || !masterGain) return;
  const start = c.currentTime + (opts.delay ?? 0);
  const dur = opts.duration;
  const sampleRate = c.sampleRate;
  const buf = c.createBuffer(1, Math.max(1, Math.floor(sampleRate * dur)), sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    // Decaying noise
    const env = 1 - i / data.length;
    data[i] = (Math.random() * 2 - 1) * env;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = opts.lowpass ?? 1200;
  const g = c.createGain();
  g.gain.value = opts.volume ?? 0.25;
  src.connect(filter).connect(g).connect(masterGain);
  src.start(start);
  src.stop(start + dur + 0.05);
}

// ===== Game-specific sound effects =====
export const sfx = {
  // Queen taking damage: deep wet thump + low growl
  queenHit() {
    tone({ freq: 240, endFreq: 70, duration: 0.18, type: "sawtooth", volume: 0.28 });
    noiseBurst({ duration: 0.12, volume: 0.18, lowpass: 600 });
  },
  // Knight taking damage: bright metallic clang
  knightHit() {
    tone({ freq: 1100, endFreq: 600, duration: 0.08, type: "square", volume: 0.18 });
    tone({ freq: 1700, endFreq: 900, duration: 0.06, type: "triangle", volume: 0.12, delay: 0.005 });
  },
  // Queen dies: long bass groan + crackle
  queenDeath() {
    tone({ freq: 180, endFreq: 40, duration: 1.1, type: "sawtooth", volume: 0.35 });
    tone({ freq: 90, endFreq: 30, duration: 1.1, type: "triangle", volume: 0.25 });
    noiseBurst({ duration: 0.7, volume: 0.18, lowpass: 500 });
  },
  // Knight dies: heavy armor clatter
  knightDeath() {
    tone({ freq: 600, endFreq: 200, duration: 0.4, type: "square", volume: 0.25 });
    tone({ freq: 320, endFreq: 90, duration: 0.5, type: "sawtooth", volume: 0.2, delay: 0.05 });
    noiseBurst({ duration: 0.4, volume: 0.22, lowpass: 1500, delay: 0.02 });
  },
  // Player attack swings (subtle whooshes for feedback)
  swing() {
    noiseBurst({ duration: 0.12, volume: 0.1, lowpass: 2200 });
  },
  thrust() {
    tone({ freq: 320, endFreq: 80, duration: 0.18, type: "sawtooth", volume: 0.15 });
    noiseBurst({ duration: 0.15, volume: 0.08, lowpass: 1500 });
  },
  slam() {
    tone({ freq: 140, endFreq: 35, duration: 0.45, type: "sawtooth", volume: 0.32 });
    noiseBurst({ duration: 0.35, volume: 0.28, lowpass: 400 });
    tone({ freq: 80, endFreq: 30, duration: 0.5, type: "triangle", volume: 0.22, delay: 0.02 });
  },
  // Knight ranged
  bow() {
    tone({ freq: 600, endFreq: 200, duration: 0.12, type: "triangle", volume: 0.12 });
  },
  fireball() {
    noiseBurst({ duration: 0.3, volume: 0.18, lowpass: 900 });
    tone({ freq: 200, endFreq: 80, duration: 0.3, type: "sawtooth", volume: 0.15 });
  },
  // Dialogue / level transition cue
  blip() {
    tone({ freq: 800, duration: 0.06, type: "sine", volume: 0.1 });
    tone({ freq: 1200, duration: 0.06, type: "sine", volume: 0.08, delay: 0.07 });
  },
};
