import { describe, expect, it } from "vitest";
import { checkChatMessage } from "./chatFilter.js";

describe("checkChatMessage", () => {
  it("tin nhắn thường thì qua", () => {
    expect(checkChatMessage("Chào bạn, chúc vui vẻ").ok).toBe(true);
  });

  it("tin nhắn trống bị từ chối", () => {
    expect(checkChatMessage("   ").ok).toBe(false);
  });

  it("quá 200 ký tự bị từ chối", () => {
    expect(checkChatMessage("a".repeat(201)).ok).toBe(false);
  });

  it("link bị từ chối", () => {
    expect(checkChatMessage("xem https://example.com này").ok).toBe(false);
    expect(checkChatMessage("vào www.example.com đi").ok).toBe(false);
  });

  it("từ cấm bị từ chối", () => {
    expect(checkChatMessage("đồ đéo gì vậy").ok).toBe(false);
  });

  it("từ cấm viết hoa vẫn bị từ chối (không phân biệt hoa thường)", () => {
    expect(checkChatMessage("FUCK you").ok).toBe(false);
  });

  it("đúng 200 ký tự thì qua, 201 thì không", () => {
    expect(checkChatMessage("a".repeat(200)).ok).toBe(true);
    expect(checkChatMessage("a".repeat(201)).ok).toBe(false);
  });
});
