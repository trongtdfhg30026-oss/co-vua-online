/**
 * Thanh đánh giá dọc cạnh bàn cờ: phần trắng (dưới) tỉ lệ theo win%
 * của Trắng, số centipawn/mate hiển thị bên dưới theo góc nhìn Trắng.
 */
export function EvalBar({
  winPctWhite,
  scoreText,
}: {
  winPctWhite: number;
  scoreText: string;
}): React.JSX.Element {
  const pct = Math.min(1, Math.max(0, winPctWhite));
  return (
    <div className="eval-bar-wrap" aria-label="Thanh đánh giá">
      <div
        className="eval-bar"
        role="img"
        aria-label={`Lợi thế Trắng ${Math.round(pct * 100)} phần trăm, ${scoreText}`}
      >
        <div
          className="eval-bar-black"
          style={{ height: `${(1 - pct) * 100}%` }}
        />
        <div
          className="eval-bar-white"
          style={{ height: `${pct * 100}%` }}
        />
      </div>
      <span className="eval-bar-score" aria-live="polite">
        {scoreText}
      </span>
    </div>
  );
}
