import type { Cue, Loop } from "./cues";

/**
 * Palmarico's sound effects, made from noise and oscillators, so there are no recordings to
 * load or license. Each function schedules one sound on `out` starting at `at`.
 */
type Shape = { type?: OscillatorType; from: number; to?: number; attack?: number; length: number; gain: number; delay?: number };

const rand = (low: number, high: number) => low + Math.random() * (high - low);

export function whiteNoise(context: BaseAudioContext, seconds = 3) {
  const buffer = context.createBuffer(1, Math.round(context.sampleRate * seconds), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;
  return buffer;
}

function envelope(context: BaseAudioContext, out: AudioNode, at: number, { attack = 0.005, length, gain }: Pick<Shape, "attack" | "length" | "gain">) {
  const level = context.createGain();
  level.gain.setValueAtTime(0.0001, at);
  level.gain.exponentialRampToValueAtTime(gain, at + attack);
  level.gain.exponentialRampToValueAtTime(0.0001, at + length);
  level.connect(out);
  return level;
}

function tone(context: BaseAudioContext, out: AudioNode, start: number, shape: Shape) {
  const at = start + (shape.delay ?? 0);
  const oscillator = context.createOscillator();
  oscillator.type = shape.type ?? "sine";
  oscillator.frequency.setValueAtTime(shape.from, at);
  if (shape.to) oscillator.frequency.exponentialRampToValueAtTime(shape.to, at + shape.length);
  oscillator.connect(envelope(context, out, at, shape));
  oscillator.start(at);
  oscillator.stop(at + shape.length + 0.05);
}

function burst(context: BaseAudioContext, noise: AudioBuffer, out: AudioNode, start: number, shape: Shape & { filter: BiquadFilterType; q?: number }) {
  const at = start + (shape.delay ?? 0);
  const source = context.createBufferSource();
  source.buffer = noise;
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = shape.filter;
  filter.Q.value = shape.q ?? 0.7;
  filter.frequency.setValueAtTime(shape.from, at);
  if (shape.to) filter.frequency.exponentialRampToValueAtTime(shape.to, at + shape.length);
  source.connect(filter).connect(envelope(context, out, at, shape));
  source.start(at, Math.random() * noise.duration);
  source.stop(at + shape.length + 0.05);
}

export function playCue(cue: Cue, context: BaseAudioContext, noise: AudioBuffer, out: AudioNode, at: number) {
  const note = (shape: Shape) => tone(context, out, at, shape);
  const hiss = (shape: Shape & { filter: BiquadFilterType; q?: number }) => burst(context, noise, out, at, shape);
  switch (cue) {
    case "click":
      note({ type: "triangle", from: 420, to: 180, length: 0.05, gain: 0.16 });
      hiss({ filter: "bandpass", from: 1800, length: 0.025, gain: 0.1 });
      break;
    case "notice":
      note({ from: 880, length: 0.5, gain: 0.09 });
      note({ from: 1320, length: 0.6, gain: 0.05, delay: 0.09 });
      break;
    case "place":
      note({ from: 130, to: 48, length: 0.22, gain: 0.55 });
      hiss({ filter: "lowpass", from: 900, to: 200, length: 0.2, gain: 0.35 });
      break;
    case "built":
      for (const [index, from] of [523, 659, 784].entries()) note({ type: "triangle", from, length: 0.45, gain: 0.13, delay: index * 0.1 });
      break;
    case "crumble":
      hiss({ filter: "lowpass", from: 1400, to: 160, attack: 0.03, length: 1.1, gain: 0.5 });
      for (let index = 0; index < 7; index++) hiss({ filter: "bandpass", from: rand(300, 1400), q: 3, length: rand(0.04, 0.12), gain: rand(0.15, 0.4), delay: rand(0, 0.7) });
      break;
    case "hammer": {
      const pitch = rand(0.9, 1.12);
      note({ type: "triangle", from: 620 * pitch, to: 330 * pitch, attack: 0.002, length: 0.07, gain: 0.22 });
      hiss({ filter: "bandpass", from: 2300 * pitch, q: 2, attack: 0.001, length: 0.045, gain: 0.3 });
      break;
    }
    case "shot":
      hiss({ filter: "lowpass", from: rand(4200, 6000), to: 350, attack: 0.001, length: 0.22, gain: 0.55 });
      note({ from: 170, to: 45, attack: 0.001, length: 0.12, gain: 0.35 });
      // The echo off the hills.
      hiss({ filter: "lowpass", from: 900, to: 180, attack: 0.03, length: 0.7, gain: 0.09, delay: 0.13 });
      break;
    case "horn":
      for (const from of [98, 123.5, 147]) note({ type: "sawtooth", from, to: from * 0.985, attack: 0.18, length: 2.4, gain: 0.07 });
      break;
    case "thunder":
      hiss({ filter: "lowpass", from: 700, to: 60, attack: 0.05, length: 3.6, gain: 0.9 });
      for (let index = 0; index < 4; index++) hiss({ filter: "lowpass", from: rand(120, 320), attack: 0.12, length: rand(0.7, 1.6), gain: rand(0.3, 0.6), delay: rand(0.2, 1.8) });
      break;
    case "bird": {
      const base = rand(2300, 3900);
      const count = Math.floor(rand(2, 6));
      const rising = Math.random() < 0.5;
      for (let index = 0; index < count; index++) note({ from: base * (rising ? 0.85 : 1.15), to: base * (rising ? 1.15 : 0.85), attack: 0.015, length: 0.09, gain: 0.045, delay: index * rand(0.11, 0.16) });
      break;
    }
    case "gull":
      for (let index = 0; index < 3; index++) note({ type: "triangle", from: 1500, to: 850, attack: 0.03, length: 0.3 - index * 0.04, gain: 0.05, delay: index * 0.33 });
      break;
    case "coqui": {
      const pitch = rand(0.95, 1.06);
      note({ from: 1160 * pitch, attack: 0.01, length: 0.11, gain: 0.035 });
      note({ from: 2050 * pitch, to: 2400 * pitch, attack: 0.02, length: 0.2, gain: 0.05, delay: 0.15 });
      break;
    }
    case "cricket": {
      const from = rand(4100, 4700);
      for (let index = 0; index < 4; index++) note({ from, attack: 0.008, length: 0.035, gain: 0.02, delay: index * 0.05 });
      break;
    }
    case "drum":
      note({ from: 150, to: 70, attack: 0.002, length: 0.24, gain: 0.35 });
      break;
    case "alarm":
      for (let index = 0; index < 4; index++) {
        note({ type: "triangle", from: 740, attack: 0.004, length: 0.4, gain: 0.2, delay: index * 0.24 });
        note({ from: 1998, attack: 0.002, length: 0.2, gain: 0.05, delay: index * 0.24 });
      }
      break;
    case "fanfare":
      for (const [from, delay, length] of [[392, 0, 0.2], [523, 0.16, 0.2], [659, 0.32, 0.2], [784, 0.48, 1.1], [523, 0.48, 1.1], [659, 0.48, 1.1]]) {
        note({ type: "sawtooth", from, delay, length, attack: 0.02, gain: 0.07 });
      }
      break;
    case "dirge":
      for (const [index, from] of [392, 370, 349, 262].entries()) note({ type: "triangle", from, attack: 0.04, length: index === 3 ? 1.8 : 0.5, gain: 0.16, delay: index * 0.42 });
      break;
    // Turning pages, should the recordings be missing.
    case "openAlmanac":
    case "closeAlmanac":
      hiss({ filter: "bandpass", from: cue === "openAlmanac" ? 1500 : 3600, to: cue === "openAlmanac" ? 3600 : 1300, attack: 0.08, length: 0.3, gain: 0.2 });
      break;
  }
}

/** Eight people talking at once in no language, to loop. */
function murmur(context: BaseAudioContext) {
  const rate = 11025;
  const length = rate * 7;
  const buffer = context.createBuffer(1, length, rate);
  const data = buffer.getChannelData(0);
  for (let voice = 0; voice < 8; voice++) {
    const pitch = rand(95, 230);
    for (let start = Math.floor(rand(0, rate)); start < length - rate * 0.4;) {
      const span = Math.floor(rate * rand(0.09, 0.24));
      const base = pitch * rand(0.88, 1.18);
      const formant = rand(380, 1100);
      for (let harmonic = 1; harmonic <= 6; harmonic++) {
        const weight = Math.exp(-(((harmonic * base - formant) / 320) ** 2)) * 0.03 + 0.0025 / harmonic;
        const step = 2 * Math.PI * base * harmonic / rate;
        for (let index = 0; index < span; index++) data[start + index] += Math.sin(step * index) * Math.sin(Math.PI * index / span) * weight;
      }
      start += span + Math.floor(rate * (Math.random() < 0.2 ? rand(0.4, 1.2) : rand(0.02, 0.08)));
    }
  }
  return buffer;
}

/** Starts a steady sound, silent until its gain is raised. */
export function startLoop(loop: Loop, context: BaseAudioContext, noise: AudioBuffer, out: AudioNode): GainNode {
  const level = context.createGain();
  level.gain.value = 0;
  level.connect(out);
  const filtered = (type: BiquadFilterType, frequency: number, gain: number, q = 0.7) => {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    // Slightly different speeds keep layers of the same noise from beating together.
    source.playbackRate.value = rand(0.9, 1.1);
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const volume = context.createGain();
    volume.gain.value = gain;
    source.connect(filter).connect(volume).connect(level);
    source.start();
    return { filter, volume };
  };
  const sway = (target: AudioParam, rate: number, depth: number) => {
    const slow = context.createOscillator();
    slow.frequency.value = rate;
    const amount = context.createGain();
    amount.gain.value = depth;
    slow.connect(amount).connect(target);
    slow.start();
  };
  switch (loop) {
    case "sea": {
      const roll = filtered("lowpass", 420, 0.16);
      sway(roll.volume.gain, 0.11, 0.08);
      const wash = filtered("bandpass", 1300, 0.035, 0.5);
      sway(wash.volume.gain, 0.17, 0.03);
      break;
    }
    case "rain":
      filtered("highpass", 2600, 0.07);
      filtered("bandpass", 900, 0.05, 0.4);
      break;
    case "wind": {
      const gust = filtered("bandpass", 420, 0.4, 2.2);
      sway(gust.filter.frequency, 0.13, 190);
      sway(gust.volume.gain, 0.23, 0.15);
      filtered("lowpass", 180, 0.3);
      break;
    }
    case "crowd": {
      const source = context.createBufferSource();
      source.buffer = murmur(context);
      source.loop = true;
      source.connect(level);
      source.start();
      break;
    }
    case "plane": {
      const muffle = context.createBiquadFilter();
      muffle.type = "lowpass";
      muffle.frequency.value = 520;
      const volume = context.createGain();
      volume.gain.value = 0.09;
      muffle.connect(volume).connect(level);
      for (const frequency of [88, 91.5, 176]) {
        const oscillator = context.createOscillator();
        oscillator.type = "sawtooth";
        oscillator.frequency.value = frequency;
        oscillator.connect(muffle);
        oscillator.start();
      }
      break;
    }
  }
  return level;
}
