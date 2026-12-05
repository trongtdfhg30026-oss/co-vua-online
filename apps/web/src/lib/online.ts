import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import type { Color } from "@co-vua/shared";

const envServerUrl: unknown = import.meta.env["VITE_SERVER_URL"];

/**
 * Mặc định: chạy dev trên máy cá nhân (localhost) thì server ở
 * 127.0.0.1:3001; khi web đã deploy thì web và server cùng một origin
 * (Render/Oracle phục vụ cả hai) nên lấy luôn origin của trang — khỏi
 * cần build lại với VITE_SERVER_URL cho từng tên miền.
 */
function defaultServerUrl(): string {
  const host = window.location.hostname;
  if (host === "localhost" || host === "127.0.0.1") return "http://127.0.0.1:3001";
  return window.location.origin;
}

export const SERVER_URL: string =
  typeof envServerUrl === "string" && envServerUrl.length > 0
    ? envServerUrl
    : defaultServerUrl();

const GUEST_KEY = "co-vua-guest-id";
const TOKENS_KEY = "co-vua-tokens";

export function getGuestId(): string {
  try {
    const existing = localStorage.getItem(GUEST_KEY);
    if (existing) return existing;
    const id = crypto.randomUUID();
    localStorage.setItem(GUEST_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

interface StoredToken {
  color: Color;
  token: string;
}

function readTokens(): Record<string, StoredToken> {
  try {
    const raw = localStorage.getItem(TOKENS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, StoredToken>;
  } catch {
    return {};
  }
}

export function getStoredToken(gameId: string): StoredToken | null {
  return readTokens()[gameId] ?? null;
}

export function storeToken(gameId: string, color: Color, token: string): void {
  try {
    const tokens = readTokens();
    tokens[gameId] = { color, token };
    localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
  } catch {
    // Bỏ qua khi trình duyệt chặn localStorage.
  }
}

export function createOnlineSocket(): Socket {
  return io(SERVER_URL, {
    autoConnect: false,
    reconnection: true,
    withCredentials: true,
  });
}

export interface CreateGameResponse {
  ok: boolean;
  gameId?: string;
  color?: Color | null;
  token?: string;
  timeControlId?: string;
  error?: string;
}

/** Tạo phòng qua một socket ngắn hạn, dùng ở trang chủ. */
export function createOnlineGame(
  guestId: string,
  timeControlId: string,
  colorChoice: "w" | "b" | "random",
): Promise<CreateGameResponse> {
  return new Promise((resolve) => {
    const socket = createOnlineSocket();
    const timeout = window.setTimeout(() => {
      socket.disconnect();
      resolve({ ok: false, error: "timeout" });
    }, 10000);
    socket.on("connect", () => {
      socket.emit(
        "createGame",
        { guestId, timeControlId, colorChoice },
        (res: CreateGameResponse) => {
          window.clearTimeout(timeout);
          socket.disconnect();
          resolve(res);
        },
      );
    });
    socket.on("connect_error", () => {
      window.clearTimeout(timeout);
      socket.disconnect();
      resolve({ ok: false, error: "connect-error" });
    });
    socket.connect();
  });
}
