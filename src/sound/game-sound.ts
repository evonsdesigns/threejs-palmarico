import type { GameSnapshot } from "../logic/game";
import { ambience, calls, closeness, cuesBetween, loops, type Cue, type Loop, type Surroundings } from "./cues";
import { advice, speak } from "./advisor";
import { playCue, startLoop, whiteNoise } from "./synth";

const storageKey = "palmarico-sound";
const defaultVolume = 60;
/** Shortest time between two of the same sound, so crowds of hammers and rifles stay clear. */
const gaps: Partial<Record<Cue, number>> = { hammer: 0.07, shot: 0.05, place: 0.08, crumble: 0.15, built: 0.3, drum: 0.3, notice: 1.5 };
const recordings: Partial<Record<Cue, string>> = { openAlmanac: "open-almanac.mp3", closeAlmanac: "close-almanac.mp3" };
/** Sounds of the interface, which play on while the island is paused. */
const interfaceCues = new Set<Cue>(["click", "notice", "place", "crumble", "alarm", "fanfare", "dirge", "built", "openAlmanac", "closeAlmanac"]);

function storedVolume() {
  try {
    const stored = localStorage.getItem(storageKey);
    const value = Number(stored);
    return stored !== null && value >= 0 && value <= 100 ? value : defaultVolume;
  } catch {
    return defaultVolume;
  }
}

/** Plays the island's sounds. Browsers allow none before the first click or key. */
class GameSound {
  volume = storedVolume();
  private context: AudioContext | null = null;
  private noise!: AudioBuffer;
  private master!: GainNode;
  private world!: GainNode;
  private menus!: GainNode;
  private levels!: Record<Loop, GainNode>;
  private readonly clips = new Map<Cue, AudioBuffer>();
  private readonly last = new Map<Cue, number>();
  private before: GameSnapshot | null = null;
  private flash = 0;

  constructor() {
    if (typeof document === "undefined") return;
    const unlock = () => this.unlock();
    document.addEventListener("pointerdown", unlock, true);
    document.addEventListener("keydown", unlock, true);
    document.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("button")) this.play("click");
    }, true);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) void this.context?.suspend();
      else void this.context?.resume();
    });
  }

  setVolume(volume: number) {
    this.volume = volume;
    if (this.context) this.master.gain.setTargetAtTime(this.gain, this.context.currentTime, 0.03);
    localStorage.setItem(storageKey, String(volume));
  }

  /** Plays a sound, from `pan` −1 left to 1 right, if anything is to be heard of it. */
  play(cue: Cue, loudness = 1, pan = 0) {
    const { context } = this;
    if (!context || context.state !== "running" || loudness < 0.02 || !this.volume) return;
    const now = context.currentTime;
    if (now - (this.last.get(cue) ?? -Infinity) < (gaps[cue] ?? 0)) return;
    this.last.set(cue, now);
    const level = context.createGain();
    level.gain.value = loudness;
    const side = context.createStereoPanner();
    side.pan.value = Math.max(-1, Math.min(1, pan));
    level.connect(side).connect(interfaceCues.has(cue) ? this.menus : this.world);
    const clip = this.clips.get(cue);
    if (clip) {
      const source = context.createBufferSource();
      source.buffer = clip;
      source.connect(level);
      source.start();
    } else playCue(cue, context, this.noise, level, now);
    // Longer than any effect; without this the finished ones would pile up.
    setTimeout(() => side.disconnect(), 8000);
  }

  /** Forgets the last state seen, so that loading an island is not heard as changes to it. */
  forget() {
    this.before = null;
  }

  /** Called every frame; `hear` gives the loudness and side of a place on the island. */
  update(state: GameSnapshot, delta: number, running: boolean, flash: number, around: Surroundings, hear: (x: number, z: number) => { loudness: number; pan: number }) {
    const { before } = this;
    this.before = state;
    const struck = flash > this.flash;
    this.flash = flash;
    const { context } = this;
    if (!context) return;
    const now = context.currentTime;
    this.world.gain.setTargetAtTime(running ? 1 : 0, now, 0.15);
    const line = before && !document.hidden ? advice(before, state) : null;
    if (line) speak(line, this.volume / 100);
    const strength = ambience(around);
    for (const loop of loops) this.levels[loop].gain.setTargetAtTime(strength[loop], now, 0.3);
    if (before) for (const { cue, x, z } of cuesBetween(before, state)) {
      const place = x === undefined || z === undefined ? { loudness: 1, pan: 0 } : hear(x, z);
      this.play(cue, place.loudness, place.pan);
    }
    if (!running) return;
    if (struck) setTimeout(() => this.play("thunder", 0.6 + Math.random() * 0.4, Math.random() - 0.5), 300 + Math.random() * 1200);
    for (const [cue, rate] of Object.entries(calls(around)) as [Cue, number][]) {
      if (cue === "drum") { if (rate) this.play("drum", closeness(around.zoom) * 0.8); }
      else if (Math.random() < rate * delta) this.play(cue, 0.4 + Math.random() * 0.6, Math.random() * 1.6 - 0.8);
    }
  }

  private get gain() {
    // Loudness is heard roughly as the square of the slider.
    return (this.volume / 100) ** 2 * 1.6;
  }

  private unlock() {
    if (this.context) {
      if (this.context.state === "suspended" && !document.hidden) void this.context.resume();
      return;
    }
    const context = new AudioContext();
    this.noise = whiteNoise(context);
    this.master = context.createGain();
    this.master.gain.value = this.gain;
    // Holds a battle in a hurricane below the point of distortion.
    const limiter = context.createDynamicsCompressor();
    this.master.connect(limiter).connect(context.destination);
    this.world = context.createGain();
    this.menus = context.createGain();
    this.world.connect(this.master);
    this.menus.connect(this.master);
    this.levels = Object.fromEntries(loops.map((loop) => [loop, startLoop(loop, context, this.noise, this.world)])) as Record<Loop, GainNode>;
    this.context = context;
    for (const [cue, file] of Object.entries(recordings) as [Cue, string][]) void this.load(context, cue, file);
  }

  /** Without its recording a sound is synthesized. */
  private async load(context: AudioContext, cue: Cue, file: string) {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}sounds/fx/${file}`);
      if (response.ok && response.headers.get("content-type")?.startsWith("audio")) this.clips.set(cue, await context.decodeAudioData(await response.arrayBuffer()));
    } catch (error) {
      console.warn(`Unable to load ${file}:`, error);
    }
  }
}

export const sound = new GameSound();
