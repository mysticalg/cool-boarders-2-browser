function stored(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {}
}
export const musicSettings = {
  muted: stored("cb2-music-muted", "false") === "true",
  volume: Number(stored("cb2-music-volume", ".35")),
};
// These are original decoded AS1-bank samples. Event assignment is provisional;
// it must be replaced with recovered game event IDs, not treated as original logic.
const events = { start: 0, jump: 1, land: 2, trick: 3, crash: 4, finish: 5 };
export class OriginalEffects {
  constructor() {
    this.enabled = stored("cb2-effects-muted", "false") !== "true";
    this.volume = Math.max(
      0,
      Math.min(1, Number(stored("cb2-effects-volume", ".65"))),
    );
    this.bytes = [];
    this.buffers = [];
    this.active = new Set();
    this.started = 0;
    this.lastEvent = "";
  }
  async load() {
    this.bytes = await Promise.all(
      Array.from({ length: 6 }, async (_, i) => {
        const r = await fetch(`assets/effect-${i}.wav`);
        if (!r.ok) throw Error("Could not load original sound effect");
        return r.arrayBuffer();
      }),
    );
  }
  async unlock() {
    if (!this.context) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      this.context = new Audio();
      this.gain = this.context.createGain();
      this.gain.connect(this.context.destination);
      this.applyVolume();
      this.decoding = Promise.all(
        this.bytes.map((b) => this.context.decodeAudioData(b.slice(0))),
      ).then((b) => (this.buffers = b));
    }
    await this.context.resume();
    await this.decoding;
  }
  applyVolume() {
    if (this.gain) this.gain.gain.value = this.enabled ? this.volume : 0;
  }
  setVolume(volume) {
    this.volume = Math.max(0, Math.min(1, volume));
    save("cb2-effects-volume", this.volume);
    this.applyVolume();
  }
  toggle() {
    this.enabled = !this.enabled;
    save("cb2-effects-muted", !this.enabled);
    this.applyVolume();
    return this.enabled;
  }
  play(event) {
    const index = events[event];
    if (
      !this.enabled ||
      !this.context ||
      this.context.state !== "running" ||
      !this.buffers[index]
    )
      return;
    const source = this.context.createBufferSource();
    source.buffer = this.buffers[index];
    source.connect(this.gain);
    this.active.add(source);
    source.onended = () => {
      this.active.delete(source);
      source.disconnect();
    };
    source.start();
    this.started++;
    this.lastEvent = event;
  }
  stop() {
    for (const source of this.active) {
      try {
        source.stop();
      } catch {}
    }
    this.active.clear();
  }
  get status() {
    return {
      enabled: this.enabled,
      volume: this.volume,
      state: this.context?.state || "locked",
      decoded: this.buffers.length,
      started: this.started,
      lastEvent: this.lastEvent,
      gain: this.gain?.gain.value || 0,
    };
  }
}
export function storeMusic(music) {
  save("cb2-music-muted", music.muted);
  save("cb2-music-volume", music.volume);
}
