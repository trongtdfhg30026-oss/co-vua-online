export type SoundKind = "move" | "capture" | "check" | "timeout" | "end" | "start";

const STORAGE_KEY = "co-vua-sound-enabled";

export function loadSoundEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // Bỏ qua khi trình duyệt chặn localStorage, âm thanh vẫn chạy trong phiên.
  }
}

function tone(
  ctx: AudioContext,
  frequency: number,
  startAt: number,
  duration: number,
  type: OscillatorType,
  gainValue: number,
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(gainValue, startAt);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + duration);
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  enabled = true;

  constructor(enabled: boolean) {
    this.enabled = enabled;
  }

  private context(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  play(kind: SoundKind): void {
    if (!this.enabled) return;
    const ctx = this.context();
    if (!ctx) return;
    const now = ctx.currentTime;
    switch (kind) {
      case "move":
        tone(ctx, 520, now, 0.07, "triangle", 0.12);
        break;
      case "capture":
        tone(ctx, 320, now, 0.09, "triangle", 0.16);
        tone(ctx, 180, now + 0.02, 0.1, "sawtooth", 0.05);
        break;
      case "check":
        tone(ctx, 740, now, 0.09, "sine", 0.14);
        tone(ctx, 740, now + 0.12, 0.09, "sine", 0.14);
        break;
      case "timeout":
        tone(ctx, 160, now, 0.3, "sine", 0.16);
        break;
      case "end":
        tone(ctx, 440, now, 0.12, "triangle", 0.12);
        tone(ctx, 660, now + 0.14, 0.16, "triangle", 0.12);
        break;
      case "start":
        tone(ctx, 440, now, 0.08, "triangle", 0.1);
        tone(ctx, 587, now + 0.09, 0.1, "triangle", 0.1);
        break;
    }
  }
}

export const soundEngine = new SoundEngine(loadSoundEnabled());
