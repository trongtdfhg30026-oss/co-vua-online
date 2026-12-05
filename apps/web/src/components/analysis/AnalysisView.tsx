import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChessGame,
  PRIMARY_LABEL_VI,
  flipScore,
  formatEvalScore,
  winPctFromScore,
  type AnalyzedMove,
  type Color,
  type EvalScore,
  type GameAnalysis,
  type PrimaryLabel,
} from "@co-vua/shared";
import { Chessboard } from "../board/Chessboard";
import { MoveList } from "../game/MoveList";
import { Icon } from "../ui/Icon";
import {
  AnalysisCancelledError,
  analyzeGameMoves,
  evaluateSinglePosition,
  type AnalysisProgress,
} from "../../engine/analyzeGame";
import type { EngineEval } from "../../engine/stockfish";
import { EvalBar } from "./EvalBar";
import { WinChanceChart } from "./WinChanceChart";

/**
 * Trang phân tích sau ván: chạy Stockfish 19 Lite ngay trên trình duyệt
 * (chỉ khi người dùng bấm phân tích, không chạy trong ván đang diễn
 * ra), hiện eval bar, mũi tên nước tốt nhất, nhãn từng nước, biểu đồ
 * lợi thế, bảng tổng kết và chế độ "Thử lại".
 *
 * Bố cục: vùng bàn cờ + eval bar + danh sách nước vừa 1440x900 không
 * cuộn trang (cột phụ cuộn nội bộ); bảng tổng kết + biểu đồ nằm bên
 * dưới, cuộn dọc được (đây là trang xem lại, không phải ván đang chơi).
 */

const LABEL_ORDER: PrimaryLabel[] = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "theory",
  "forced",
  "missed",
  "inaccuracy",
  "mistake",
  "blunder",
];

/** Ký hiệu cờ vua trên ô vừa đi, chỉ cho các nhãn đặc biệt. */
function badgeForLabel(label: PrimaryLabel): { symbol: string; tone: string } | null {
  switch (label) {
    case "brilliant":
      return { symbol: "!!", tone: "brilliant" };
    case "great":
      return { symbol: "!", tone: "great" };
    case "mistake":
      return { symbol: "?", tone: "mistake" };
    case "blunder":
      return { symbol: "??", tone: "blunder" };
    case "missed":
      return { symbol: "×", tone: "missed" };
    default:
      return null;
  }
}

function parseUciMove(uci: string | null): { from: string; to: string } | null {
  if (!uci || uci.length < 4) return null;
  return { from: uci.slice(0, 2), to: uci.slice(2, 4) };
}

/** Lợi thế Trắng + điểm (góc nhìn Trắng) tại ply p (0 = đầu ván). */
function whiteScoreAtPly(
  moves: readonly AnalyzedMove[],
  ply: number,
): { winPct: number; score: EvalScore } {
  if (ply <= 0) return { winPct: 0.5, score: { cp: 0 } };
  const m = moves[ply - 1];
  if (!m) return { winPct: 0.5, score: { cp: 0 } };
  return {
    winPct: m.color === "w" ? m.playedWinPct : 1 - m.playedWinPct,
    score: m.color === "w" ? m.playedScore : flipScore(m.playedScore),
  };
}

interface RetryMove {
  from: string;
  to: string;
  promotion?: "q" | "r" | "b" | "n";
}

interface RetryState {
  ply: number;
  fenBefore: string;
  tried: RetryMove[];
  triedSan: string | null;
  triedEval: EngineEval | null;
  evaluating: boolean;
  message: string | null;
}

interface AnalysisViewProps {
  sans: string[];
  pgn?: string;
  heading: string;
  subheading?: string;
  autoStart?: boolean;
  onBack?: () => void;
}

export function AnalysisView({
  sans,
  pgn,
  heading,
  subheading,
  autoStart = false,
  onBack,
}: AnalysisViewProps): React.JSX.Element {
  const total = sans.length;
  const [status, setStatus] = useState<"idle" | "running" | "done" | "error">("idle");
  const [progress, setProgress] = useState<AnalysisProgress>({ done: 0, total: 0 });
  const [result, setResult] = useState<GameAnalysis | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ply, setPly] = useState(total);
  const [orientation, setOrientation] = useState<Color>("w");
  const [retry, setRetry] = useState<RetryState | null>(null);
  const [copied, setCopied] = useState(false);
  const cancelledRef = useRef(false);
  const autoStartedRef = useRef(false);

  const shownMoves = useMemo(() => {
    try {
      return ChessGame.fromMoves(sans.slice(0, ply)).historyVerbose();
    } catch {
      return [];
    }
  }, [sans, ply]);
  const lastMove = useMemo(() => {
    const last = shownMoves[shownMoves.length - 1];
    return last !== undefined ? { from: last.from, to: last.to } : null;
  }, [shownMoves]);

  const retryGame = useMemo(() => {
    if (!retry) return null;
    try {
      const g = new ChessGame(retry.fenBefore);
      for (const m of retry.tried) {
        const moveArg: RetryMove = { from: m.from, to: m.to };
        if (m.promotion !== undefined) moveArg.promotion = m.promotion;
        g.move(moveArg);
      }
      return g;
    } catch {
      return null;
    }
  }, [retry]);

  // Bàn cờ hiển thị: khi thử lại thì hiện thế cờ thử, còn lại hiện ván
  // gốc tại ply đang xem.
  const boardGame = useMemo(() => {
    if (retry && retryGame) return retryGame;
    try {
      return ChessGame.fromMoves(sans.slice(0, ply));
    } catch {
      return new ChessGame();
    }
  }, [retry, retryGame, sans, ply]);
  const boardLastMove = useMemo(() => {
    if (retry && retryGame) {
      const verbose = retryGame.historyVerbose();
      const last = verbose[verbose.length - 1];
      return last ? { from: last.from, to: last.to } : null;
    }
    return lastMove;
  }, [retry, retryGame, lastMove]);

  const currentMove: AnalyzedMove | null =
    result && ply > 0 ? (result.moves[ply - 1] ?? null) : null;
  const retryMove: AnalyzedMove | null =
    result && retry ? (result.moves[retry.ply - 1] ?? null) : null;

  // Mũi tên nước tốt nhất + huy hiệu nhãn trên ô vừa đi.
  const bestArrow = useMemo(() => {
    const move = retry ? retryMove : currentMove;
    if (!move?.bestMoveUci) return [];
    const parsed = parseUciMove(move.bestMoveUci);
    return parsed ? [parsed] : [];
  }, [retry, retryMove, currentMove]);
  const squareBadge = useMemo(() => {
    // Khi thử lại, bàn cờ hiện thế cờ thử (không còn nước gốc) nên
    // không gắn huy hiệu — gắn lên ô của nước thử sẽ gán nhầm nhãn.
    if (retry) return null;
    const move = currentMove;
    if (!move) return null;
    const badge = badgeForLabel(move.label);
    if (!badge) return null;
    const verbose = boardGame.historyVerbose();
    const last = verbose[verbose.length - 1];
    if (!last) return null;
    return { square: last.to, symbol: badge.symbol, tone: badge.tone };
  }, [retry, currentMove, boardGame]);

  // Eval bar: khi thử lại và đã có điểm nước thử thì hiện điểm đó, còn
  // lại hiện điểm tại ply đang xem (hoặc tại vị trí trước nước thử).
  const evalBar = useMemo(() => {
    if (!result) return { winPct: 0.5, score: { cp: 0 } };
    if (retry) {
      if (retry.triedEval) {
        const mover = retryMove?.color ?? "w";
        const sideToMove: Color = mover === "w" ? "b" : "w";
        const scoreWhite =
          sideToMove === "w" ? retry.triedEval.best : flipScore(retry.triedEval.best);
        return { winPct: winPctFromScore(scoreWhite), score: scoreWhite };
      }
      return whiteScoreAtPly(result.moves, retry.ply - 1);
    }
    return whiteScoreAtPly(result.moves, ply);
  }, [result, retry, retryMove, ply]);

  const chartValues = useMemo(() => {
    if (!result) return [] as number[];
    const values: number[] = [0.5];
    for (const m of result.moves) {
      values.push(m.color === "w" ? m.playedWinPct : 1 - m.playedWinPct);
    }
    return values;
  }, [result]);

  async function startAnalysis(): Promise<void> {
    if (status === "running") return;
    cancelledRef.current = false;
    setStatus("running");
    setErrorMsg(null);
    setProgress({ done: 0, total: total + 1 });
    try {
      const res = await analyzeGameMoves(sans, {
        onProgress: (p) => setProgress(p),
        isCancelled: () => cancelledRef.current,
      });
      setResult(res);
      setStatus("done");
      setPly(total);
    } catch (error) {
      if (error instanceof AnalysisCancelledError) {
        setStatus("idle");
      } else {
        setErrorMsg(error instanceof Error ? error.message : "Lỗi không rõ.");
        setStatus("error");
      }
    }
  }

  useEffect(() => {
    if (autoStart && !autoStartedRef.current) {
      autoStartedRef.current = true;
      void startAnalysis();
    }
    // Chỉ tự chạy một lần khi mở trang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (retry) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setPly((p) => Math.max(0, p - 1));
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setPly((p) => Math.min(total, p + 1));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [retry, total]);

  function startRetry(movePly: number): void {
    if (!result) return;
    const move = result.moves[movePly - 1];
    if (!move) return;
    setRetry({
      ply: movePly,
      fenBefore: move.fenBefore,
      tried: [],
      triedSan: null,
      triedEval: null,
      evaluating: false,
      message: null,
    });
  }

  function handleRetryMove(
    from: string,
    to: string,
    promotion?: "q" | "r" | "b" | "n",
  ): boolean {
    if (!retry || !retryGame) return false;
    const moveArg: RetryMove = { from, to };
    if (promotion !== undefined) moveArg.promotion = promotion;
    const probe = new ChessGame(retry.fenBefore);
    for (const m of retry.tried) {
      const arg: RetryMove = { from: m.from, to: m.to };
      if (m.promotion !== undefined) arg.promotion = m.promotion;
      probe.move(arg);
    }
    const moved = probe.move(moveArg);
    if (!moved) return false;
    const next: RetryState = {
      ...retry,
      tried: [...retry.tried, moveArg],
      triedSan: moved.san,
      triedEval: null,
      evaluating: true,
      message: null,
    };
    setRetry(next);
    void (async () => {
      try {
        const fenAfter = probe.fen();
        const evaluated = await evaluateSinglePosition(fenAfter);
        // Điểm nước thử theo góc nhìn người thử: đổi dấu điểm của bên
        // đến lượt sau nước thử.
        const triedWinPct = winPctFromScore(flipScore(evaluated.best));
        const original = result?.moves[retry.ply - 1];
        let message: string;
        if (original && moved.san && evaluated.bestmove) {
          const triedUci = `${from}${to}${promotion ?? ""}`;
          if (triedUci === original.bestMoveUci) {
            message = `Đây là nước tốt nhất theo engine (${moved.san}).`;
          } else if (triedWinPct > original.playedWinPct) {
            message =
              `${moved.san} tốt hơn nước đã đi ` +
              `(win% từ ${Math.round(original.playedWinPct * 100)} lên ${Math.round(triedWinPct * 100)}), ` +
              `nhưng vẫn kém nước tốt nhất ${original.bestMoveSan ?? ""}.`;
          } else {
            message =
              `${moved.san} không tốt hơn nước đã đi. ` +
              `Nước tốt nhất là ${original.bestMoveSan ?? ""}.`;
          }
        } else {
          message = `Nước thử ${moved.san}: ${formatEvalScore(flipScore(evaluated.best))}.`;
        }
        setRetry((prev) =>
          prev && prev.ply === retry.ply
            ? { ...prev, triedEval: evaluated, evaluating: false, message }
            : prev,
        );
      } catch {
        setRetry((prev) =>
          prev && prev.ply === retry.ply
            ? { ...prev, evaluating: false, message: "Không đánh giá được nước thử, thử lại sau." }
            : prev,
        );
      }
    })();
    return true;
  }

  async function copyPgn(): Promise<void> {
    let text = pgn ?? "";
    if (!text) {
      try {
        text = ChessGame.fromMoves(sans).pgn();
      } catch {
        text = "";
      }
    }
    if (!text) return;
    let done = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        done = true;
      }
    } catch {
      // Clipboard bị từ chối: dùng cách cũ.
    }
    if (!done) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        done = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        done = false;
      }
    }
    setCopied(done);
    if (done) window.setTimeout(() => setCopied(false), 2000);
  }

  const canRetryCurrent =
    result !== null &&
    retry === null &&
    currentMove !== null &&
    (currentMove.label === "mistake" ||
      currentMove.label === "blunder" ||
      currentMove.label === "missed");

  return (
    <div className="analysis-view">
      <div className="play-layout analysis-layout">
        <section className="play-board-col" aria-label="Bàn cờ phân tích">
          <div className="analysis-board-row">
            {result ? (
              <EvalBar
                winPctWhite={evalBar.winPct}
                scoreText={formatEvalScore(evalBar.score)}
              />
            ) : null}
            <Chessboard
              game={boardGame}
              orientation={orientation}
              interactive={retry !== null && retry.tried.length === 0}
              lastMove={boardLastMove}
              onMove={retry !== null ? handleRetryMove : () => false}
              externalArrows={result ? bestArrow : []}
              squareBadge={result ? squareBadge : null}
            />
          </div>
          <div className="review-nav" role="group" aria-label="Duyệt nước đi">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={ply === 0 || retry !== null}
              onClick={() => setPly((p) => Math.max(0, p - 1))}
            >
              <Icon name="chevron-left" />
              Trước
            </button>
            <span className="review-ply" aria-live="polite">
              Nước {retry ? retry.ply - 1 : ply}/{total}
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={ply === total || retry !== null}
              onClick={() => setPly((p) => Math.min(total, p + 1))}
            >
              Sau
              <Icon name="chevron-right" />
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setOrientation((o) => (o === "w" ? "b" : "w"))}
            >
              <Icon name="repeat" />
              Lật bàn
            </button>
          </div>
          {canRetryCurrent && currentMove ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => startRetry(currentMove.ply)}
            >
              Thử lại nước này ({currentMove.san})
            </button>
          ) : null}
          <p className="turn-line">
            {retry
              ? `Đang thử lại từ nước ${retry.ply} (${retryMove?.san ?? ""}) — đi một nước khác trên bàn cờ.`
              : currentMove
                ? `${currentMove.ply}. ${currentMove.san} — ${PRIMARY_LABEL_VI[currentMove.label]}${currentMove.mateSlowerBy !== undefined && currentMove.mateSlowerBy > 0 ? ` (chậm ${currentMove.mateSlowerBy} nước chiếu hết)` : ""}${currentMove.explanation ? ` · ${currentMove.explanation}` : ""}`
                : "Đầu ván"}
          </p>
        </section>
        <aside className="play-side analysis-side" aria-label="Kết quả phân tích">
          <div className="analysis-head">
            <h2>{heading}</h2>
            {subheading ? <p className="analysis-sub">{subheading}</p> : null}
            {onBack ? (
              <button type="button" className="btn btn-secondary btn-small" onClick={onBack}>
                Quay lại xem ván
              </button>
            ) : null}
          </div>
          {retry ? (
            <div className="retry-box" role="status">
              <p className="retry-title">
                Đang thử lại từ nước {retry.ply} ({retryMove?.san ?? ""}).
                Đi một nước khác trên bàn cờ.
              </p>
              {retry.triedSan ? (
                <p className="retry-tried">
                  Nước thử: {retry.triedSan}
                  {retry.evaluating ? " — đang chấm..." : ""}
                </p>
              ) : null}
              {retry.message ? <p className="retry-message">{retry.message}</p> : null}
              <div className="retry-actions">
                {retry.tried.length > 0 ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() =>
                      setRetry((prev) =>
                        prev
                          ? { ...prev, tried: [], triedSan: null, triedEval: null, message: null }
                          : prev,
                      )
                    }
                  >
                    Đi nước khác
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => setRetry(null)}
                >
                  Quay lại ván gốc
                </button>
              </div>
            </div>
          ) : null}
          {status === "idle" ? (
            <div className="analysis-intro">
              <p>
                Phân tích chạy Stockfish 19 Lite ngay trên trình duyệt của bạn
                (depth 16, MultiPV 2). Ván càng dài càng mất nhiều thời gian;
                kết quả từng nước được lưu lại nên có thể hủy và tiếp tục sau.
              </p>
              <button type="button" className="btn btn-primary btn-block" onClick={() => void startAnalysis()}>
                Phân tích ván đấu
              </button>
              {progress.done > 0 ? (
                <p className="analysis-progress-note">
                  Đã có {progress.done}/{progress.total} vị trí từ lần trước — bấm để tiếp tục.
                </p>
              ) : null}
            </div>
          ) : null}
          {status === "running" ? (
            <div className="analysis-progress" role="status">
              <p>
                Đang phân tích {progress.done}/{progress.total} vị trí...
              </p>
              <progress value={progress.done} max={Math.max(1, progress.total)} />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  cancelledRef.current = true;
                }}
              >
                Hủy
              </button>
              <p className="analysis-progress-note">
                Có thể hủy rồi bấm tiếp tục sau — các vị trí đã xong được giữ lại.
              </p>
            </div>
          ) : null}
          {status === "error" ? (
            <div className="analysis-error" role="alert">
              <p>Không phân tích được: {errorMsg}</p>
              <button type="button" className="btn btn-primary" onClick={() => void startAnalysis()}>
                Thử lại
              </button>
            </div>
          ) : null}
          {result ? (
            <>
              <div className="analysis-accuracy" aria-label="Độ chính xác">
                <div className="accuracy-cell">
                  <span className="accuracy-label">Trắng</span>
                  <span className="accuracy-value">{result.whiteAccuracy.toFixed(1)}%</span>
                </div>
                <div className="accuracy-cell">
                  <span className="accuracy-label">Đen</span>
                  <span className="accuracy-value">{result.blackAccuracy.toFixed(1)}%</span>
                </div>
              </div>
              {result.openingName ? (
                <p className="analysis-opening">Khai cuộc: {result.openingName}</p>
              ) : null}
              <div className="analysis-counts" aria-label="Đếm từng loại nước">
                {LABEL_ORDER.filter((label) => (result.counts[label] ?? 0) > 0).map((label) => (
                  <span key={label} className={`count-chip label-${label}`}>
                    <span className="count-dot" aria-hidden="true" />
                    {PRIMARY_LABEL_VI[label]}: {result.counts[label]}
                  </span>
                ))}
              </div>
              <p className="analysis-engine">
                Engine: {result.engineVersion} · Depth {result.depth} · Cấu hình
                chấm điểm v{result.analysisConfigVersion}
              </p>
              <div className="analysis-moves">
                <div className="moves-title review-moves-title">Nước đi</div>
                <AnalysisMoveList
                  moves={result.moves}
                  currentPly={retry ? retry.ply - 1 : ply}
                  onSelect={(p) => {
                    setRetry(null);
                    setPly(p);
                  }}
                />
              </div>
              <div className="analysis-actions">
                <button type="button" className="btn btn-secondary btn-small" onClick={() => void copyPgn()}>
                  <Icon name="copy" />
                  {copied ? "Đã sao chép PGN" : "Sao chép PGN"}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => void startAnalysis()}
                >
                  Phân tích lại
                </button>
              </div>
              <p className="analysis-disclaimer">
                Điểm chính xác là ước tính, không phải điểm chính thức của chess.com.
              </p>
            </>
          ) : (
            <div className="analysis-moves">
              <div className="moves-title review-moves-title">Nước đi</div>
              <MoveList moves={shownMoves} />
            </div>
          )}
        </aside>
      </div>
      {result ? (
        <section className="analysis-below" aria-label="Tổng kết phân tích">
          <h2>Biểu đồ lợi thế</h2>
          <p className="analysis-sub">Win% của Trắng theo từng nước. Bấm vào biểu đồ để nhảy tới nước đó.</p>
          <WinChanceChart
            values={chartValues}
            currentPly={retry ? retry.ply - 1 : ply}
            onSelect={(p) => {
              setRetry(null);
              setPly(p);
            }}
          />
          <h2>Các bước ngoặt</h2>
          {result.turningPoints.length === 0 ? (
            <p className="analysis-sub">Không có nước nào làm mất quá 10% lợi thế.</p>
          ) : (
            <ol className="turning-list">
              {result.turningPoints.map((m) => (
                <li key={m.ply}>
                  <button
                    type="button"
                    className="turning-item"
                    onClick={() => {
                      setRetry(null);
                      setPly(m.ply);
                    }}
                  >
                    <span className="turning-move">
                      {m.ply}. {m.san} — {PRIMARY_LABEL_VI[m.label]}
                    </span>
                    {m.explanation ? (
                      <span className="turning-expl">{m.explanation}</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      ) : null}
    </div>
  );
}

function AnalysisMoveList({
  moves,
  currentPly,
  onSelect,
}: {
  moves: readonly AnalyzedMove[];
  currentPly: number;
  onSelect: (ply: number) => void;
}): React.JSX.Element {
  const rows: { num: number; white: AnalyzedMove | undefined; black: AnalyzedMove | undefined }[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    rows.push({
      num: i / 2 + 1,
      white: moves[i],
      black: moves[i + 1],
    });
  }
  function cell(move: AnalyzedMove | undefined): React.JSX.Element {
    if (!move) return <td />;
    return (
      <td>
        <button
          type="button"
          className={`analysis-move-cell${move.ply === currentPly ? " current" : ""}`}
          onClick={() => onSelect(move.ply)}
          title={
            move.bestMoveSan
              ? `Nước tốt nhất: ${move.bestMoveSan}`
              : undefined
          }
        >
          <span className="analysis-move-san">{move.san}</span>
          <span className={`analysis-label label-${move.label}`}>
            <span className="count-dot" aria-hidden="true" />
            {PRIMARY_LABEL_VI[move.label]}
          </span>
        </button>
      </td>
    );
  }
  return (
    <div className="move-list analysis-move-list" aria-label="Danh sách nước đi đã phân tích">
      <table>
        <tbody>
          {rows.map((row) => (
            <tr key={row.num}>
              <td className="move-num">{row.num}.</td>
              {cell(row.white)}
              {cell(row.black)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
