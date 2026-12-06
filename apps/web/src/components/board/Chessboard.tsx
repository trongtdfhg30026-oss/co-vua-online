import { useEffect, useRef, useState } from "react";
import type { Move } from "@co-vua/shared";
import type { ChessGame } from "@co-vua/shared";
import type { Color } from "@co-vua/shared";
import type { PrimaryLabel } from "@co-vua/shared";
import { LabelBadge } from "../analysis/LabelBadge";
import { FILES, squareIsLight } from "../../lib/board";
import { pieceNameVi } from "../../lib/format";
import { Dialog } from "../ui/Dialog";
import { PieceIcon, pieceImageSrc } from "./PieceIcon";

interface Arrow {
  from: string;
  to: string;
}

interface PromotionPending {
  from: string;
  to: string;
}

interface DragState {
  from: string;
  x: number;
  y: number;
  active: boolean;
}

export interface Premove {
  from: string;
  to: string;
  promotion?: "q" | "r" | "b" | "n" | undefined;
}

interface ChessboardProps {
  game: ChessGame;
  orientation: Color;
  interactive: boolean;
  lastMove: { from: string; to: string } | null;
  onMove: (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => boolean;
  /** Premove chỉ dùng ở ván online: đặt nước đi khi chưa tới lượt. */
  premoveEnabled?: boolean;
  myColor?: Color | null;
  premove?: Premove | null;
  onPremove?: (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => void;
  /** Hủy premove: bấm lại quân đã đặt premove (kiểu chess.com). */
  onCancelPremove?: () => void;
  /** Mũi tên do trang phân tích vẽ (nước tốt nhất), khác mũi tên người dùng tự vẽ. */
  externalArrows?: Arrow[];
  /** Huy hiệu nhãn nước đi gắn trên một ô (vẽ bằng LabelBadge). */
  squareBadge?: { square: string; label: PrimaryLabel } | null;
  /**
   * Màu highlight nước cuối: "blue" ở ván đang chơi (đo từ frame-20:
   * ô sáng (120,145,160), ô tối (102,127,142)); "green" ở màn Xem lại/
   * Phân tích (đo từ frame-360: cả hai ô (120,151,93) = #78975D).
   */
  lastMoveHighlight?: "blue" | "green";
}

function squareCenter(square: string, orientation: Color): { x: number; y: number } {
  const fileIndex = FILES.indexOf(square[0] ?? "a");
  const rank = Number(square[1] ?? "1");
  const displayFile = orientation === "w" ? fileIndex : 7 - fileIndex;
  const displayRank = orientation === "w" ? 8 - rank : rank - 1;
  return { x: (displayFile + 0.5) * 100, y: (displayRank + 0.5) * 100 };
}

/** Vị trí hiển thị của một ô, tính theo số ô (0-7) từ góc trên-trái. */
function squareDisplayPos(square: string, orientation: Color): { file: number; rank: number } {
  const fileIndex = FILES.indexOf(square[0] ?? "a");
  const rank = Number(square[1] ?? "1");
  return {
    file: orientation === "w" ? fileIndex : 7 - fileIndex,
    rank: orientation === "w" ? 8 - rank : rank - 1,
  };
}

/**
 * Hình học mũi tên đo từ frame video chess.com (frame-360, bàn cờ 65px/ô):
 * thân rộng ~29% cạnh ô, đầu rộng ~45% cạnh ô, đầu dài ~55% cạnh ô.
 * Từ vòng 3, mũi tên nước tốt nhất đổi vàng (242,167,8) opacity 0.65
 * sang XANH LÁ #81b64c opacity 0.75 (đúng chuẩn chess.com: chỉ vẽ khi
 * nước vừa đi chưa tối ưu, xem AnalysisView.bestArrow). Mũi tên người
 * dùng tự vẽ giữ xanh lá đậm #3D9E63 opacity 0.65, premove giữ cam
 * #E8590C opacity 0.65 — ba loại phân biệt bằng sắc độ.
 * Trong viewBox 800 (1 ô = 100 đơn vị): thân 28, đầu rộng 44, đầu
 * dài 52. Trước đây marker dùng markerUnits mặc định (= strokeWidth)
 * nên markerWidth 10 x strokeWidth 16 = 160 đơn vị = 1.6 ô — tam giác
 * khổng lồ che mất quân (lỗi user báo ở Nc3). Sửa: markerUnits=
 * "userSpaceOnUse" để kích thước marker là đơn vị viewBox thật; đường
 * thân ngắn lại 50 đơn vị ở đầu đích để thân không chồng lên đầu mũi
 * tên (2 lớp 0.75 sẽ tối gấp đôi).
 */
const ARROW_SHAFT_WIDTH = 28;
const ARROW_HEAD_LENGTH = 52;
const ARROW_HEAD_WIDTH = 44;

/** Đầu mút đường thân, rút ngắn để đầu mũi tên không bị chồng lấn. */
function arrowLineEnds(
  from: string,
  to: string,
  orientation: Color,
): { x1: number; y1: number; x2: number; y2: number } {
  const a = squareCenter(from, orientation);
  const b = squareCenter(to, orientation);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  const shorten = Math.min(ARROW_HEAD_LENGTH - 2, dist * 0.4);
  const ux = dx / dist;
  const uy = dy / dist;
  return { x1: a.x, y1: a.y, x2: b.x - ux * shorten, y2: b.y - uy * shorten };
}

export function Chessboard({
  game,
  orientation,
  interactive,
  lastMove,
  onMove,
  premoveEnabled = false,
  myColor = null,
  premove = null,
  onPremove,
  onCancelPremove,
  externalArrows = [],
  squareBadge = null,
  lastMoveHighlight = "blue",
}: ChessboardProps): React.JSX.Element {
  const [selected, setSelected] = useState<string | null>(null);
  const [promotionPending, setPromotionPending] = useState<PromotionPending | null>(null);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [highlighted, setHighlighted] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<DragState | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ from: string; x: number; y: number } | null>(null);
  // Kéo thả chỉ vẽ lại tối đa 1 lần/frame (rAF), không setState theo mỗi
  // pixel pointermove — trước đây mỗi pixel re-render cả 64 ô.
  const dragPosRef = useRef<{ x: number; y: number } | null>(null);
  const dragRafRef = useRef(0);
  const dragActiveRef = useRef(false);
  const arrowStartRef = useRef<string | null>(null);
  const lastPointerDownAtRef = useRef(0);
  const lastPointerUpAtRef = useRef(0);
  // Animation nước đi: quân vừa đi trượt từ ô đầu tới ô đích (~140ms).
  const [anim, setAnim] = useState<{ from: string; to: string; type: string; color: Color } | null>(null);
  const [animStarted, setAnimStarted] = useState(false);
  const prevLastMoveRef = useRef<string | null>(null);
  // Ô vừa thả kéo bằng tay: không chạy lại animation cho nước đó.
  const lastDropRef = useRef<{ to: string; at: number } | null>(null);

  const boardMap = new Map<string, { type: string; color: Color }>();
  for (const row of game.board()) {
    for (const piece of row) {
      if (piece) boardMap.set(piece.square, { type: piece.type, color: piece.color });
    }
  }

  const turn = game.turn();
  const inCheck = game.isCheck();
  const checkSquare = inCheck ? game.kingSquare(turn) : null;
  const legalTargets: Move[] = selected ? game.legalMoves(selected) : [];
  const targetSquares: Set<string> = new Set(legalTargets.map((m) => m.to));

  const displayFiles = orientation === "w" ? FILES : [...FILES].reverse();
  const displayRanks = orientation === "w" ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];

  // Quân vừa đi trượt từ ô đầu tới ô đích trong ~140ms (bấm ô để đi hoặc
  // đối thủ vừa đi). Bàn xem lại (interactive=false) không chạy animation.
  // Lưu ý: effect CHỈ phụ thuộc lastMoveKey/interactive — đừng thêm `game`
  // hay `lastMove` (object) vào deps: cả hai đều là object mới mỗi lần
  // render (đồng hồ tick), effect chạy lại sẽ hủy timer xóa anim trong khi
  // guard chặn đặt lại timer mới, khiến quân kẹt ở dạng bóng ma (alt="")
  // và hasPiece/test không thấy quân ở ô đích.
  const gameRef = useRef(game);
  gameRef.current = game;
  const lastMoveRef = useRef(lastMove);
  lastMoveRef.current = lastMove;
  const lastMoveKey = lastMove === null ? "" : `${lastMove.from}-${lastMove.to}`;
  useEffect(() => {
    const mv = lastMoveRef.current;
    if (!interactive || mv === null) {
      setAnim(null);
      return;
    }
    const key = `${mv.from}-${mv.to}`;
    if (prevLastMoveRef.current === key) return;
    prevLastMoveRef.current = key;
    const drop = lastDropRef.current;
    if (drop && drop.to === mv.to && Date.now() - drop.at < 400) return;
    const piece = gameRef.current
      .board()
      .flat()
      .find((p) => p !== null && p.square === mv.to);
    if (!piece) return;
    setAnim({ from: mv.from, to: mv.to, type: piece.type, color: piece.color });
    setAnimStarted(false);
    const raf = requestAnimationFrame(() => setAnimStarted(true));
    const timer = window.setTimeout(() => setAnim(null), 170);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [lastMoveKey, interactive]);

  function clearSelection(): void {
    setSelected(null);
  }

  // Đóng hộp phong cấp là hủy cả nước đi: phải bỏ chọn tốt luôn, nếu
  // không lần bấm tiếp theo vào tốt sẽ chỉ bỏ chọn thay vì mở lại hộp.
  function closePromotion(): void {
    setPromotionPending(null);
    setSelected(null);
  }

  function attemptMove(from: string, to: string, promotion?: "q" | "r" | "b" | "n"): boolean {
    const piece = boardMap.get(from);
    // Premove: quân của mình nhưng chưa tới lượt thì đặt nước chờ, server
    // kiểm tra tính hợp lệ khi tới lượt. Không kiểm tra luật ở client vì
    // chess.js chỉ sinh nước đi cho bên đang đến lượt.
    if (
      premoveEnabled &&
      myColor !== null &&
      piece?.color === myColor &&
      piece.color !== turn &&
      onPremove
    ) {
      const needsPromotion =
        piece.type === "p" && (to[1] === "8" || to[1] === "1") && promotion === undefined;
      if (needsPromotion) {
        setPromotionPending({ from, to });
        return false;
      }
      onPremove(from, to, promotion);
      clearSelection();
      setPromotionPending(null);
      return true;
    }
    const candidates = game.legalMoves(from).filter((m) => m.to === to);
    if (candidates.length === 0) return false;
    const needsPromotion =
      piece?.type === "p" && (to[1] === "8" || to[1] === "1") && promotion === undefined;
    if (needsPromotion) {
      setPromotionPending({ from, to });
      return false;
    }
    const ok = onMove(from, to, promotion);
    if (ok) {
      clearSelection();
      setPromotionPending(null);
    }
    return ok;
  }

  function handleSquareActivate(square: string): void {
    if (!interactive || promotionPending) return;
    // Bấm lại quân đã đặt premove thì hủy premove (kiểu chess.com) rồi
    // chọn lại quân đó để đặt premove mới chỉ cần thêm một lần bấm.
    if (premove !== null && square === premove.from && selected === null && onCancelPremove) {
      onCancelPremove();
      setSelected(square);
      return;
    }
    if (selected) {
      if (square === selected) {
        clearSelection();
        return;
      }
      if (targetSquares.has(square)) {
        attemptMove(selected, square);
        return;
      }
      const selectedPiece = boardMap.get(selected);
      if (
        premoveEnabled &&
        myColor !== null &&
        selectedPiece?.color === myColor &&
        selectedPiece.color !== turn
      ) {
        attemptMove(selected, square);
        return;
      }
    }
    const piece = boardMap.get(square);
    // Chỉ được chọn quân của mình. Ở chế độ tại chỗ (myColor null) thì
    // "quân của mình" là bên đang tới lượt; ở ván online (myColor có giá
    // trị) thì chỉ quân mang màu của mình, kể cả khi chưa tới lượt (để
    // đặt premove). Chọn quân đối thủ sẽ chỉ làm hiện gợi ý nước đi rồi
    // bị từ chối, gây nhầm lẫn.
    const selectable =
      piece !== undefined &&
      (piece.color === myColor || (myColor === null && piece.color === turn));
    if (selectable) {
      setSelected(square);
    } else {
      clearSelection();
    }
  }

  function squareFromPoint(x: number, y: number): string | null {
    const el = document.elementFromPoint(x, y);
    const target = el?.closest("[data-square]") as HTMLElement | null;
    return target?.dataset["square"] ?? null;
  }

  function handleDown(button: number, clientX: number, clientY: number, square: string): void {
    if (button === 2) {
      arrowStartRef.current = square;
      return;
    }
    if (button !== 0 || !interactive || promotionPending) return;
    dragStartRef.current = { from: square, x: clientX, y: clientY };
  }

  function handlePointerDown(event: React.PointerEvent, square: string): void {
    lastPointerDownAtRef.current = Date.now();
    handleDown(event.button, event.clientX, event.clientY, square);
    // Giữ pointer trên ô đang kéo: pointermove/up vẫn về bàn cờ dù con trỏ
    // đã ra ngoài ô, tránh mất nước khi kéo nhanh.
    if (event.button === 0 && interactive && !promotionPending) {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Trình duyệt không hỗ trợ capture: kéo thả vẫn chạy qua board-wrap.
      }
    }
  }

  function handleMouseDown(event: React.MouseEvent, square: string): void {
    if (Date.now() - lastPointerDownAtRef.current < 200) return;
    handleDown(event.button, event.clientX, event.clientY, square);
  }

  function handlePointerMove(event: React.PointerEvent): void {
    const start = dragStartRef.current;
    if (!start) return;
    const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    if (moved > 8) {
      dragActiveRef.current = true;
      dragPosRef.current = { x: event.clientX, y: event.clientY };
      // Gom nhiều pointermove về tối đa 1 lần setState mỗi frame.
      if (!dragRafRef.current) {
        dragRafRef.current = requestAnimationFrame(() => {
          dragRafRef.current = 0;
          // Ngón/chuột có thể đã nhấc lên trước khi frame chạy.
          if (!dragStartRef.current || !dragPosRef.current) return;
          setDrag({
            from: dragStartRef.current.from,
            x: dragPosRef.current.x,
            y: dragPosRef.current.y,
            active: true,
          });
        });
      }
    }
  }

  function handleUp(button: number, clientX: number, clientY: number): void {
    if (button === 2) {
      const start = arrowStartRef.current;
      arrowStartRef.current = null;
      if (!start) return;
      const target = squareFromPoint(clientX, clientY) ?? start;
      if (target === start) {
        setHighlighted((prev) => {
          const next = new Set(prev);
          if (next.has(start)) next.delete(start);
          else next.add(start);
          return next;
        });
      } else {
        setArrows((prev) => {
          const exists = prev.some((a) => a.from === start && a.to === target);
          if (exists) return prev.filter((a) => !(a.from === start && a.to === target));
          return [...prev, { from: start, to: target }];
        });
      }
      return;
    }
    const start = dragStartRef.current;
    dragStartRef.current = null;
    const wasDragging = dragActiveRef.current;
    dragActiveRef.current = false;
    dragPosRef.current = null;
    if (dragRafRef.current) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = 0;
    }
    setDrag(null);
    if (!start) return;
    if (wasDragging) {
      const target = squareFromPoint(clientX, clientY);
      if (target && target !== start.from) {
        // Không gọi handleSquareActivate(start.from) trước: nếu đang chọn
        // sẵn một quân khác mà ô kéo tới lại là đích hợp lệ của nó thì
        // quân đó sẽ đi thay quân đang kéo.
        if (attemptMove(start.from, target)) {
          lastDropRef.current = { to: target, at: Date.now() };
        }
      } else {
        handleSquareActivate(start.from);
      }
    } else {
      handleSquareActivate(start.from);
    }
  }

  function handlePointerUp(event: React.PointerEvent): void {
    lastPointerUpAtRef.current = Date.now();
    handleUp(event.button, event.clientX, event.clientY);
  }

  function handleMouseUp(event: React.MouseEvent): void {
    if (Date.now() - lastPointerUpAtRef.current < 200) return;
    handleUp(event.button, event.clientX, event.clientY);
  }

  function handleKeyDown(event: React.KeyboardEvent, square: string): void {
    const fileIndex = FILES.indexOf(square[0] ?? "a");
    const rank = Number(square[1] ?? "1");
    let next: string | null = null;
    if (event.key === "ArrowUp") next = `${FILES[fileIndex] ?? "a"}${rank + 1}`;
    if (event.key === "ArrowDown") next = `${FILES[fileIndex] ?? "a"}${rank - 1}`;
    if (event.key === "ArrowLeft") next = `${FILES[fileIndex - 1] ?? ""}${rank}`;
    if (event.key === "ArrowRight") next = `${FILES[fileIndex + 1] ?? ""}${rank}`;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleSquareActivate(square);
      return;
    }
    if (next && next.length === 2 && fileIndex >= 0 && rank >= 1 && rank <= 8) {
      const fileOk = next[0] !== undefined && FILES.includes(next[0]);
      const rankNum = Number(next[1]);
      if (fileOk && rankNum >= 1 && rankNum <= 8) {
        event.preventDefault();
        const el = boardRef.current?.querySelector<HTMLElement>(`[data-square="${next}"]`);
        el?.focus();
      }
    }
  }

  const dragPiece = drag && drag.active ? boardMap.get(drag.from) : null;
  const promotionColor = promotionPending ? boardMap.get(promotionPending.from)?.color : null;
  const premoveLine = premove ? arrowLineEnds(premove.from, premove.to, orientation) : null;

  return (
    <div
      className={`board-wrap${lastMoveHighlight === "green" ? " board-highlight-green" : ""}`}
      ref={boardRef}
      onContextMenu={(event) => event.preventDefault()}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onMouseUp={handleMouseUp}
      role="group"
      aria-label="Bàn cờ"
    >
      <div className="board">
        {displayRanks.map((rank) =>
          displayFiles.map((file) => {
            const square = `${file}${rank}`;
            const piece = boardMap.get(square);
            const isLight = squareIsLight(square);
            const isLastMove = lastMove !== null && (lastMove.from === square || lastMove.to === square);
            const isCheckSquare = checkSquare === square;
            const isSelectedSquare = selected === square;
            const isHighlighted = highlighted.has(square);
            const target = legalTargets.find((m) => m.to === square);
            const isCapture = target !== undefined && boardMap.has(square);
            const showFile = rank === (orientation === "w" ? 1 : 8);
            const showRank = file === (orientation === "w" ? "a" : "h");
            const isPremoveSquare =
              premove !== null && (premove.from === square || premove.to === square);
            const classes = [
              "square",
              isLight ? "square-light" : "square-dark",
              isLastMove ? "square-last-move" : "",
              isCheckSquare ? "square-check" : "",
              isSelectedSquare ? "square-selected" : "",
              isHighlighted ? "square-arrow-highlight" : "",
              isPremoveSquare ? "square-premove" : "",
            ]
              .filter(Boolean)
              .join(" ");
            const label = piece
              ? `Ô ${square}, ${pieceNameVi(piece.type, piece.color)}`
              : `Ô ${square}, trống`;
            return (
              <button
                key={square}
                type="button"
                data-square={square}
                className={classes}
                aria-label={label}
                aria-pressed={isSelectedSquare}
                disabled={!interactive}
                onPointerDown={(event) => handlePointerDown(event, square)}
                onMouseDown={(event) => handleMouseDown(event, square)}
                onKeyDown={(event) => handleKeyDown(event, square)}
              >
                {piece && !(drag?.active && drag.from === square) && !(anim && anim.to === square) ? (
                  <PieceIcon type={piece.type} color={piece.color} className="piece-img" />
                ) : null}
                {target ? (
                  <span
                    className={isCapture ? "move-dot move-dot-capture" : "move-dot"}
                    aria-hidden="true"
                  />
                ) : null}
                {squareBadge && squareBadge.square === square ? (
                  <span className="square-badge" aria-hidden="true">
                    <LabelBadge label={squareBadge.label} size={28} />
                  </span>
                ) : null}
                {showFile ? (
                  <span className="coord coord-file" aria-hidden="true">
                    {file}
                  </span>
                ) : null}
                {showRank ? (
                  <span className="coord coord-rank" aria-hidden="true">
                    {rank}
                  </span>
                ) : null}
              </button>
            );
          }),
        )}
      </div>
      <svg className="board-arrow-layer" viewBox="0 0 800 800" aria-hidden="true">
        <defs>
          <marker
            id="arrow-head"
            markerWidth={ARROW_HEAD_LENGTH}
            markerHeight={ARROW_HEAD_WIDTH}
            markerUnits="userSpaceOnUse"
            refX={ARROW_HEAD_LENGTH}
            refY={ARROW_HEAD_WIDTH / 2}
            orient="auto"
          >
            <path
              d={`M0 0 L${ARROW_HEAD_LENGTH} ${ARROW_HEAD_WIDTH / 2} L0 ${ARROW_HEAD_WIDTH} Z`}
              fill="rgba(61, 158, 99, 0.65)"
            />
          </marker>
          <marker
            id="arrow-head-best"
            markerWidth={ARROW_HEAD_LENGTH}
            markerHeight={ARROW_HEAD_WIDTH}
            markerUnits="userSpaceOnUse"
            refX={ARROW_HEAD_LENGTH}
            refY={ARROW_HEAD_WIDTH / 2}
            orient="auto"
          >
            <path
              d={`M0 0 L${ARROW_HEAD_LENGTH} ${ARROW_HEAD_WIDTH / 2} L0 ${ARROW_HEAD_WIDTH} Z`}
              fill="rgba(129, 182, 76, 0.75)"
            />
          </marker>
          <marker
            id="arrow-head-premove"
            markerWidth={ARROW_HEAD_LENGTH}
            markerHeight={ARROW_HEAD_WIDTH}
            markerUnits="userSpaceOnUse"
            refX={ARROW_HEAD_LENGTH}
            refY={ARROW_HEAD_WIDTH / 2}
            orient="auto"
          >
            <path
              d={`M0 0 L${ARROW_HEAD_LENGTH} ${ARROW_HEAD_WIDTH / 2} L0 ${ARROW_HEAD_WIDTH} Z`}
              fill="rgba(232, 89, 12, 0.65)"
            />
          </marker>
        </defs>
        {arrows.map((arrow) => {
          const line = arrowLineEnds(arrow.from, arrow.to, orientation);
          return (
            <line
              key={`${arrow.from}-${arrow.to}`}
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke="rgba(61, 158, 99, 0.65)"
              strokeWidth={ARROW_SHAFT_WIDTH}
              strokeLinecap="butt"
              markerEnd="url(#arrow-head)"
            />
          );
        })}
        {premove && premoveLine ? (
          <line
            key={`premove-${premove.from}-${premove.to}`}
            x1={premoveLine.x1}
            y1={premoveLine.y1}
            x2={premoveLine.x2}
            y2={premoveLine.y2}
            stroke="rgba(232, 89, 12, 0.65)"
            strokeWidth={ARROW_SHAFT_WIDTH}
            strokeLinecap="butt"
            markerEnd="url(#arrow-head-premove)"
          />
        ) : null}
        {externalArrows.map((arrow) => {
          const line = arrowLineEnds(arrow.from, arrow.to, orientation);
          return (
            <line
              key={`best-${arrow.from}-${arrow.to}`}
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke="rgba(129, 182, 76, 0.75)"
              strokeWidth={ARROW_SHAFT_WIDTH}
              strokeLinecap="butt"
              markerEnd="url(#arrow-head-best)"
            />
          );
        })}
      </svg>
      {dragPiece && drag ? (
        <div
          className="drag-piece"
          style={{ transform: `translate3d(${drag.x}px, ${drag.y}px, 0) translate(-50%, -50%)` }}
          aria-hidden="true"
        >
          <img src={pieceImageSrc(dragPiece.type, dragPiece.color)} alt="" draggable={false} />
        </div>
      ) : null}
      {anim ? (
        <div
          className="move-anim-piece"
          aria-hidden="true"
          style={{
            left: `${squareDisplayPos(anim.from, orientation).file * 12.5}%`,
            top: `${squareDisplayPos(anim.from, orientation).rank * 12.5}%`,
            transform: animStarted
              ? `translate3d(${(squareDisplayPos(anim.to, orientation).file - squareDisplayPos(anim.from, orientation).file) * 100}%, ${(squareDisplayPos(anim.to, orientation).rank - squareDisplayPos(anim.from, orientation).rank) * 100}%, 0)`
              : "translate3d(0, 0, 0)",
          }}
        >
          <img src={pieceImageSrc(anim.type, anim.color)} alt="" draggable={false} />
        </div>
      ) : null}
      {promotionPending && promotionColor ? (
        <Dialog title="Chọn quân phong cấp" onClose={closePromotion}>
          <p>Chọn quân để tốt phong cấp thành. Không tự chọn Hậu thay bạn.</p>
          <div className="promotion-grid">
            {(["q", "r", "b", "n"] as const).map((piece) => (
              <button
                key={piece}
                type="button"
                className="promotion-btn"
                onClick={() => attemptMove(promotionPending.from, promotionPending.to, piece)}
              >
                <PieceIcon type={piece} color={promotionColor} />
                {piece === "q" ? "Hậu" : piece === "r" ? "Xe" : piece === "b" ? "Tượng" : "Mã"}
              </button>
            ))}
          </div>
          <div className="dialog-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={closePromotion}
            >
              Hủy
            </button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
