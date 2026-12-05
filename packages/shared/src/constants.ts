import type { TimeControl } from "./types.js";

export const TIME_CONTROLS: readonly TimeControl[] = [
  { id: "1+0", label: "1+0", baseMinutes: 1, incrementSeconds: 0, category: "bullet" },
  { id: "3+2", label: "3+2", baseMinutes: 3, incrementSeconds: 2, category: "blitz" },
  { id: "5+0", label: "5+0", baseMinutes: 5, incrementSeconds: 0, category: "blitz" },
  { id: "10+0", label: "10+0", baseMinutes: 10, incrementSeconds: 0, category: "rapid" },
  { id: "15+10", label: "15+10", baseMinutes: 15, incrementSeconds: 10, category: "rapid" },
] as const;

export function getTimeControl(id: string): TimeControl {
  const found = TIME_CONTROLS.find((tc) => tc.id === id);
  if (!found) {
    throw new Error(`Thể thức không hợp lệ: ${id}`);
  }
  return found;
}

export const PIECE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};
