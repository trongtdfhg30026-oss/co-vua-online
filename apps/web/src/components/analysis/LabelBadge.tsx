import type { PrimaryLabel } from "@co-vua/shared";

/**
 * Huy hiệu nhãn nước đi dùng chung ở 3 chỗ: bảng thống kê, danh sách
 * nước đi và huy hiệu trên ô đích của bàn cờ.
 *
 * Map nhãn -> màu và nhãn -> ký hiệu nằm ở MỘT chỗ duy nhất là file này;
 * không định nghĩa lại màu nhãn ở file CSS hay component khác.
 * Bảng màu + ký hiệu đúng chuẩn chess.com (user chốt vòng 3, dự án chỉ
 * dùng cá nhân): Thiên tài xanh ngọc, Tuyệt vời xanh dương, Tốt nhất
 * sao xanh lá, Xuất sắc tick xanh lá nhạt, Tốt tick xanh nhạt, Lý
 * thuyết sách nâu, Thiếu chính xác vàng, Sai lầm cam, Bỏ lỡ đỏ cam,
 * Sai lầm nghiêm trọng đỏ. Ký hiệu vẽ bằng SVG <text>/<path> (không
 * phải emoji) để textContent() của huy hiệu trên bàn cờ vẫn đọc được,
 * ví dụ "??". Tương phản ký hiệu tối #1F1F1F trên từng màu nhãn đo
 * bằng script WCAG, ghi ở ARCHITECTURE.md mục 0.12: cả 11 nhãn đều
 * >= 4.5:1 (thấp nhất great 4.53:1); chỉ ngôi sao trắng trên xanh lá
 * là 2.41:1 vì sao là ký hiệu đồ họa, không phải chữ.
 */

/** Màu đặc trưng từng nhãn, đúng chuẩn chess.com. */
export const LABEL_COLORS: Record<PrimaryLabel, string> = {
  brilliant: "#26c2a3",
  great: "#5c8bb0",
  theory: "#d5a47d",
  best: "#81b64c",
  excellent: "#96bc4b",
  good: "#96af8b",
  forced: "#8a9ba8",
  inaccuracy: "#f7c631",
  mistake: "#ffa459",
  missed: "#ff7769",
  blunder: "#fa412d",
};

/**
 * Ký hiệu dạng đường vẽ trong SVG <path>: sao Tốt nhất (ngôi sao
 * trắng trên nền xanh lá, như BestMoveStar cũ), tick Xuất sắc/Tốt
 * (dấu tick tối), sách Lý thuyết (quyển sách mở kiểu Lucide
 * book-open), gạch chéo Bỏ lỡ. Vẽ bằng path để hiện giống nhau ở mọi
 * font, không phụ thuộc glyph ★/✓/✕ của font hệ thống.
 */
const STAR_PATH =
  "M12 5.2 L14.1 10.1 L19.4 10.3 L15.4 13.5 L16.9 18.6 L12 15.9 L7.1 18.6 L8.6 13.5 L4.6 10.3 L9.9 10.1 Z";
const CHECK_PATH = "M6 12.5 L10 16.5 L18 7.5";
const CROSS_PATH = "M6.5 6.5 L17.5 17.5 M17.5 6.5 L6.5 17.5";
const BOOK_PATHS = [
  "M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z",
  "M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z",
];

type Glyph =
  | { kind: "text"; symbol: string }
  | { kind: "star" }
  | { kind: "check" }
  | { kind: "book" }
  | { kind: "cross" };

const LABEL_GLYPHS: Record<PrimaryLabel, Glyph> = {
  brilliant: { kind: "text", symbol: "!!" },
  great: { kind: "text", symbol: "!" },
  theory: { kind: "book" },
  best: { kind: "star" },
  excellent: { kind: "check" },
  good: { kind: "check" },
  forced: { kind: "text", symbol: "1" },
  inaccuracy: { kind: "text", symbol: "?!" },
  mistake: { kind: "text", symbol: "?" },
  missed: { kind: "cross" },
  blunder: { kind: "text", symbol: "??" },
};

/** Các nhãn được chấm màu nổi trên biểu đồ lợi thế. */
export const CHART_SPECIAL_LABELS: ReadonlySet<PrimaryLabel> = new Set([
  "brilliant",
  "great",
  "best",
  "mistake",
  "missed",
  "blunder",
]);

export function LabelBadge({
  label,
  size = 20,
}: {
  label: PrimaryLabel;
  size?: number;
}): React.JSX.Element {
  const glyph = LABEL_GLYPHS[label];
  const textSymbol = glyph.kind === "text" ? glyph.symbol : "";
  const fontSize = textSymbol.length >= 2 ? 10 : 12;
  return (
    <svg
      className="label-badge"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={label}
    >
      <circle cx="12" cy="12" r="11" fill={LABEL_COLORS[label]} />
      {glyph.kind === "text" ? (
        <text
          x="12"
          y="12"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={fontSize}
          fontWeight="700"
          /* Chữ tối trên mọi màu nhãn: đo WCAG, chữ tối đạt >= 4.5:1 ở
             cả 11 nhãn với bảng màu chess.com (thấp nhất great 4.53:1,
             blunder 4.60:1; cao nhất inaccuracy 10.26:1), trong khi chữ
             trắng chỉ 1.61–3.64:1. Sao trắng trên xanh lá #81b64c chỉ
             2.41:1 — ngôi sao là ký hiệu đồ họa, không phải chữ. */
          fill="#1f1f1f"
        >
          {textSymbol}
        </text>
      ) : glyph.kind === "star" ? (
        <path d={STAR_PATH} fill="#ffffff" />
      ) : glyph.kind === "check" ? (
        <path
          d={CHECK_PATH}
          fill="none"
          stroke="#1f1f1f"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : glyph.kind === "cross" ? (
        <path
          d={CROSS_PATH}
          fill="none"
          stroke="#1f1f1f"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      ) : (
        <g
          fill="none"
          stroke="#1f1f1f"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {BOOK_PATHS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      )}
    </svg>
  );
}

/**
 * Huy hiệu sao xanh lá gắn ở góc trên-phải ô đích của nước tốt nhất
 * trên bàn cờ (theo màn Xem lại ván đấu trong video tham chiếu: vòng
 * tròn xanh lá #81b64c chuẩn chess.com + sao trắng). Từ vòng 3, đây
 * chỉ là bí danh của LabelBadge nhãn "best" để Chessboard/AnalysisView
 * cũ không phải sửa — ký hiệu sao giờ vẽ trong LabelBadge.
 */
export function BestMoveStar({ size = 20 }: { size?: number }): React.JSX.Element {
  return <LabelBadge label="best" size={size} />;
}
