import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  // Stockfish WASM: thiếu MIME này thì trình duyệt báo "Incorrect
  // response MIME type" và engine chết 100% khi serve qua server.
  ".wasm": "application/wasm",
  ".map": "application/json; charset=utf-8",
};

function safeDecode(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

/**
 * Phục vụ file tĩnh của web đã build (apps/web/dist) ngay từ server game,
 * để một service duy nhất phục vụ cả web lẫn API/socket trên cùng origin
 * (deploy Render free không cần thẻ: web và server cùng một web service).
 * Chỉ bật khi thư mục dist có index.html; deploy Oracle dùng Caddy phục
 * vụ web nên server không cần bật tính năng này.
 *
 * Trả true nếu đã phục vụ xong (kể cả trường hợp đã ghi 404 cho file
 * tĩnh), false nếu đường này không thuộc về file tĩnh (để caller xử lý
 * tiếp, ví dụ trả 404 JSON). Đường không có đuôi file thì fallback về
 * index.html cho router của SPA; file có đuôi mà không tồn tại thì 404.
 */
export async function serveStaticFile(
  req: IncomingMessage,
  res: ServerResponse,
  webDistDir: string,
): Promise<boolean> {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  const rawUrl = req.url ?? "/";
  const pathname = rawUrl.split("?")[0] ?? "/";
  const decoded = safeDecode(pathname);
  if (decoded === null) return false;
  const root = resolve(webDistDir);
  const target =
    decoded === "/" ? join(root, "index.html") : resolve(join(root, decoded));
  if (target !== root && !target.startsWith(root + sep)) return false;
  // SPA fallback: đường không có đuôi file thì trả index.html.
  const filePath = extname(target) === "" ? join(root, "index.html") : target;
  let data: Buffer;
  try {
    data = await readFile(filePath);
  } catch {
    return false;
  }
  const isIndex = filePath.endsWith(`${sep}index.html`);
  res.writeHead(200, {
    "Content-Type":
      CONTENT_TYPES[extname(filePath)] ?? "application/octet-stream",
    "Cache-Control": isIndex
      ? "no-cache"
      : "public, max-age=31536000, immutable",
  });
  res.end(req.method === "HEAD" ? undefined : data);
  return true;
}
