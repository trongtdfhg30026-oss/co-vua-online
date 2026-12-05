import { createHash, randomBytes } from "node:crypto";

/** Token người chơi: chỉ trả gốc một lần cho client, DB chỉ lưu sha256. */
export function generatePlayerToken(): string {
  return randomBytes(32).toString("hex");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function tokenMatches(token: string, hash: string | null): boolean {
  if (!hash) return false;
  return hashToken(token) === hash;
}
