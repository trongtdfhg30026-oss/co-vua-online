import { useState } from "react";
import type { PrimaryLabel } from "@co-vua/shared";
import { CHART_SPECIAL_LABELS, LABEL_COLORS } from "./LabelBadge";

/**
 * Biểu đồ lợi thế (win% Trắng theo ply), kiểu frame-360: area chart
 * 2 tông — phần TRÊN đường là tối #484645 (lợi thế Đen), phần DƯỚI
 * đường là trắng #FDFDFD (lợi thế Trắng); đường ranh là đường tối
 * mỏng. Nước đặc biệt (Thiên tài, Tuyệt vời, Tốt nhất, Sai lầm,
 * Bỏ lỡ, Sai lầm nghiêm trọng) có chấm màu theo nhãn; nước thường
 * chấm nhỏ trung tính. Bấm vào điểm bất kỳ để nhảy tới nước đó; rê
 * chuột hiện chú thích "Nước N. SAN" kiểu tooltip "Nước đi tiếp theo"
 * trong video tham chiếu.
 */
export function WinChanceChart({
  values,
  currentPly,
  onSelect,
  labels,
  sans,
}: {
  /** Win% Trắng tại ply 0..N. */
  values: readonly number[];
  currentPly: number;
  onSelect: (ply: number) => void;
  /** Nhãn từng nước, căn theo ply (labels[0] = null, đầu ván). */
  labels?: readonly (PrimaryLabel | null)[] | undefined;
  /** SAN từng nước, căn theo ply (sans[ply - 1], để hiện tooltip). */
  sans?: readonly string[] | undefined;
}): React.JSX.Element {
  const width = 600;
  const height = 160;
  const n = values.length - 1;
  const [hover, setHover] = useState<{ ply: number; ratio: number } | null>(null);
  if (n <= 0) return <p className="chart-empty">Chưa có dữ liệu biểu đồ.</p>;
  const x = (ply: number): number => (ply / n) * width;
  const y = (winPct: number): number => (1 - winPct) * height;
  const points = values.map((v, ply) => `${x(ply).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const areaAbove = `0,0 ${points} ${width},0`;
  const areaBelow = `0,${height} ${points} ${width},${height}`;

  function plyFromClientX(clientX: number, rect: DOMRect): number {
    const ratio = (clientX - rect.left) / rect.width;
    return Math.min(n, Math.max(0, Math.round(ratio * n)));
  }

  function handleClick(event: React.MouseEvent<SVGSVGElement>): void {
    const rect = event.currentTarget.getBoundingClientRect();
    onSelect(plyFromClientX(event.clientX, rect));
  }

  function handleHover(event: React.MouseEvent<SVGSVGElement>): void {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    setHover({ ply: plyFromClientX(event.clientX, rect), ratio });
  }

  const hoverSan = hover !== null && hover.ply > 0 ? (sans?.[hover.ply - 1] ?? null) : null;

  return (
    <div className="win-chart-wrap">
      <svg
        className="win-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Biểu đồ lợi thế Trắng theo nước đi, đang ở nước ${currentPly} trên ${n}`}
        onClick={handleClick}
        onMouseMove={handleHover}
        onMouseLeave={() => setHover(null)}
      >
        <polygon points={areaAbove} fill="#484645" />
        <polygon points={areaBelow} fill="#fdfdfd" />
        <line
          x1={0}
          y1={height / 2}
          x2={width}
          y2={height / 2}
          className="win-chart-mid"
        />
        <polyline points={points} className="win-chart-line" />
        {values.map((v, ply) => {
          const label = labels?.[ply] ?? null;
          const special = label !== null && CHART_SPECIAL_LABELS.has(label);
          const color = special ? LABEL_COLORS[label] : undefined;
          return (
            <circle
              key={ply}
              cx={x(ply)}
              cy={y(v)}
              r={ply === currentPly ? 5 : special ? 4 : 2.5}
              className={ply === currentPly ? "win-chart-dot current" : "win-chart-dot"}
              style={color ? { fill: color, stroke: color } : undefined}
            />
          );
        })}
        <line
          x1={x(currentPly)}
          y1={0}
          x2={x(currentPly)}
          y2={height}
          className="win-chart-cursor"
        />
      </svg>
      {hover !== null && hoverSan !== null ? (
        <span
          className="win-chart-tip"
          style={{ left: `${Math.min(0.92, Math.max(0.08, hover.ratio)) * 100}%` }}
        >
          Nước {hover.ply}. {hoverSan}
        </span>
      ) : null}
    </div>
  );
}
