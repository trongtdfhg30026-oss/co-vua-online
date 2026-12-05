import type { Color } from "@co-vua/shared";
import { formatClock } from "../../lib/format";
import { PieceIcon } from "../board/PieceIcon";

/* Ngưỡng đồng hồ thấp: dưới 20 giây chuyển sang đỏ (theo mẫu đã duyệt). */
const LOW_TIME_MS = 20000;

export function ClockPanel({
  label,
  sub,
  ms,
  active,
  color,
  captured,
  capturedLabel,
  side,
}: {
  label: string;
  sub?: string;
  ms: number;
  active: boolean;
  color: Color;
  captured?: { pieces: string[]; score: number };
  capturedLabel?: string;
  side: "opp" | "own";
}): React.JSX.Element {
  const low = ms <= LOW_TIME_MS;
  return (
    <div
      className={`clock clock-row ${side}${active ? " clock-active" : ""}${
        low ? " clock-low" : ""
      }`}
    >
      <div className="clock-player">
        <span className={`color-dot ${color === "w" ? "white" : "black"}`} aria-hidden="true" />
        <span className="clock-name-col">
          <span className="clock-name">{label}</span>
          {sub ? <span className="clock-sub">{sub}</span> : null}
        </span>
        {captured && captured.pieces.length > 0 ? (
          <CapturedRow
            pieces={captured.pieces}
            score={captured.score}
            label={capturedLabel ?? ""}
          />
        ) : null}
      </div>
      <span
        className="clock-time"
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
