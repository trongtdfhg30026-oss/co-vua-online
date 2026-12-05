const BANNED_WORDS = [
  "địt",
  "đm",
  "đéo",
  "cặc",
  "lồn",
  "buồi",
  "fuck",
  "shit",
  "bitch",
  "asshole",
];

const LINK_PATTERN = /(https?:\/\/|www\.)/i;

export interface ChatCheck {
  ok: boolean;
  error?: string;
}

/** Lọc chat: tối đa 200 ký tự, cấm link, cấm từ tục. */
export function checkChatMessage(text: string): ChatCheck {
  const trimmed = text.trim();
  if (trimmed.length === 0) return { ok: false, error: "Tin nhắn trống." };
  if (trimmed.length > 200) {
    return { ok: false, error: "Tin nhắn dài quá 200 ký tự." };
  }
  if (LINK_PATTERN.test(trimmed)) {
    return { ok: false, error: "Không được gửi link trong chat." };
  }
  const lower = trimmed.toLowerCase();
  if (BANNED_WORDS.some((w) => lower.includes(w))) {
    return { ok: false, error: "Tin nhắn chứa từ không phù hợp." };
  }
  return { ok: true };
}
