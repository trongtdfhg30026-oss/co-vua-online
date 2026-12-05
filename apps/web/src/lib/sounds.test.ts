import { describe, expect, it } from "vitest";
import { SoundEngine } from "./sounds";

describe("SoundEngine", () => {
  it("không ném lỗi khi không có AudioContext và khi đang tắt", () => {
    const engine = new SoundEngine(false);
    expect(() => engine.play("move")).not.toThrow();
    engine.enabled = true;
    expect(() => engine.play("check")).not.toThrow();
    expect(() => engine.play("timeout")).not.toThrow();
  });
});
