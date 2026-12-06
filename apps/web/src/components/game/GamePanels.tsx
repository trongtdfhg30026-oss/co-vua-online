import type { Color } from "@co-vua/shared";
import { formatClock } from "../../lib/format";
import { PieceIcon } from "../board/PieceIcon";

/* Ngưỡng đồng hồ thấp: dưới 20 giây chuyển sang đỏ (theo mẫu đã duyệt). */
const LOW_TIME_MS = 20000;

/**
 * Thanh kỳ thủ trên/dưới bàn cờ (kiểu chess.com): chấm màu + tên (+ Elo
 * nếu có) + quân đã ăn, đồng hồ căn phải. Thanh của bên đang tới lượt
 * có viền trái xanh lá; dưới 20 giây đồng hồ đỏ.
 */
export function ClockPanel({
  label,
  sub,
  ms,
  active,
  color,
  captured,
  capturedLabel,
  side,
  rating,
}: {
  label: string;
  sub?: string;
  ms: number;
  active: boolean;
  color: Color;
  captured?: { pieces: string[]; score: number };
  capturedLabel?: string;
  side: "opp" | "own";
  rating?: number | null;
}): React.JSX.Element {
  const low = ms <= LOW_TIME_MS;
  return (
    <div
      className={`player-bar ${side}${active ? " player-bar-active" : ""}${
        low ? " player-bar-low" : ""
      }`}
    >
      <span className={`color-dot ${color === "w" ? "white" : "black"}`} aria-hidden="true" />
      <span className="player-bar-name-col">
        <span className="player-bar-name">
          {label}
          {rating != null ? (
            <span className="player-bar-rating"> ({Math.round(rating)})</span>
          ) : null}
          {sub ? <span className="player-bar-sub"> · {sub}</span> : null}
        </span>
      </span>
      {captured && captured.pieces.length > 0 ? (
        <CapturedRow
          pieces={captured.pieces}
          score={captured.score}
          label={capturedLabel ?? ""}
        />
      ) : null}
      <span
        className="player-bar-clock"
        aria-label={`Đồng hồ ${label}: ${formatClock(ms)}`}
      >
        {formatClock(ms)}
      </span>
    </div>
  );
}

/* Hàng quân đã ăn: chỉ hiện khi có quân bị ăn, bao trong chip nền trung
   tính + viền mỏng để tốt trắng rõ trên nền sáng, tốt đen rõ trên nền tối. */
export function CapturedRow({
  pieces,
  score,
  label,
}: {
  pieces: string[];
  score: number;
  label: string;
}): React.JSX.Element | null {
  if (pieces.length === 0) return null;
  return (
    <span className="captured-row" aria-label={label}>
      <span className="captured-chip">
        {pieces.map((code, index) => (
          <PieceIcon
            key={`${code}-${index}`}
            type={code[1] ?? "p"}
            color={code[0] === "w" ? "w" : "b"}
          />
        ))}
        {score > 0 ? <span className="captured-score">+{score}</span> : null}
      </span>
    </span>
  );
}
