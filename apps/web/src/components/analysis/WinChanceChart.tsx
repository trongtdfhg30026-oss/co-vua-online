import { useId } from "react";

/**
 * Biểu đồ lợi thế (win% Trắng theo ply). Bấm vào điểm bất kỳ để nhảy
 * tới nước đó. Đường giữa đứt nét là 50% (cân bằng).
 */
export function WinChanceChart({
  values,
  currentPly,
  onSelect,
}: {
  /** Win% Trắng tại ply 0..N. */
  values: readonly number[];
  currentPly: number;
  onSelect: (ply: number) => void;
}): React.JSX.Element {
  const gradientId = useId();
  const width = 600;
  const height = 120;
  const n = values.length - 1;
  if (n <= 0) return <p className="chart-empty">Chưa có dữ liệu biểu đồ.</p>;
  const x = (ply: number): number => (ply / n) * width;
  const y = (winPct: number): number => (1 - winPct) * height;
  const points = values.map((v, ply) => `${x(ply).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `0,${height} ${points} ${width},${height}`;

  function handleClick(event: React.MouseEvent<SVGSVGElement>): void {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / rect.width;
    const ply = Math.round(ratio * n);
    onSelect(Math.min(n, Math.max(0, ply)));
  }

  return (
    <svg
      className="win-chart"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Biểu đồ lợi thế Trắng theo nước đi, đang ở nước ${currentPly} trên ${n}`}
      onClick={handleClick}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.05" />
        </linearGradient>
      </defs>
      <line
        x1={0}
        y1={height / 2}
        x2={width}
        y2={height / 2}
        className="win-chart-mid"
      />
      <polygon points={area} fill={`url(#${gradientId})`} />
      <polyline points={points} className="win-chart-line" />
      {values.map((v, ply) => (
        <circle
          key={ply}
          cx={x(ply)}
          cy={y(v)}
          r={ply === currentPly ? 5 : 2.5}
          className={ply === currentPly ? "win-chart-dot current" : "win-chart-dot"}
        />
      ))}
      <line
        x1={x(currentPly)}
        y1={0}
        x2={x(currentPly)}
        y2={height}
        className="win-chart-cursor"
      />
    </svg>
  );
}
