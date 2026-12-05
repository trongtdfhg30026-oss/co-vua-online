import { epdKey } from "@co-vua/shared";

/**
 * Tra cứu khai cuộc từ bộ dữ liệu lichess-org/chess-openings (CC0 1.0),
 * file `public/openings.json` (EPD -> tên khai cuộc, 3.756 vị trí ply
 * <= 20). Fetch lazy khi bắt đầu phân tích, không import vào bundle
 * chính. Lỗi fetch (mất mạng, file thiếu) thì trả null — ván vẫn phân
 * tích bình thường, chỉ không có nhãn Lý thuyết.
 */

export type OpeningTable = Record<string, string>;

let cached: OpeningTable | null = null;
let loading: Promise<OpeningTable | null> | null = null;

export async function loadOpenings(): Promise<OpeningTable | null> {
  if (cached) return cached;
  if (loading) return loading;
  loading = (async () => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}openings.json`);
      if (!res.ok) return null;
      const data = (await res.json()) as unknown;
      if (typeof data !== "object" || data === null) return null;
      cached = data as OpeningTable;
      return cached;
    } catch {
      return null;
    }
  })();
  return loading;
}

/** Tên khai cuộc tại vị trí `fen`, null nếu không có trong sách. */
export function lookupOpening(fen: string, table: OpeningTable | null): string | null {
  if (!table) return null;
  return table[epdKey(fen)] ?? null;
}

/** Chỉ dùng cho test: đặt lại cache để test fetch lại từ đầu. */
export function resetOpeningsCache(): void {
  cached = null;
  loading = null;
}
