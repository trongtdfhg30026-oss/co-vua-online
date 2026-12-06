import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ChessGame, getTimeControl } from "@co-vua/shared";
import type { ReviewGame } from "../lib/api";
import { fetchGame } from "../lib/api";
import { categoryVi, formatDateTimeVi, formatRatingDelta, reasonVi } from "../lib/format";
import { AnalysisView } from "../components/analysis/AnalysisView";
import { Chessboard } from "../components/board/Chessboard";
import { MoveList } from "../components/game/MoveList";
import { Icon } from "../components/ui/Icon";
import { ErrorState, LoadingState } from "../components/ui/Status";

function playerRating(player: ReviewGame["white"]): string {
  if (!player) return "";
  if (player.ratingBefore === null) return "";
  // Server trả Elo trước/sau dạng thập phân (Glicko-2): hiển thị số nguyên.
  const before = Math.round(player.ratingBefore);
  if (player.ratingAfter === null) return `${before}`;
  return `${before} → ${Math.round(player.ratingAfter)}`;
}

function playerLabel(player: ReviewGame["white"]): string {
  if (!player) return "Khách";
  return `${player.displayName} (@${player.username})`;
}

export function GameReviewPage(): React.JSX.Element {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [game, setGame] = useState<ReviewGame | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "not-found" | "error">(
    "loading",
  );
  const [ply, setPly] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    let alive = true;
    setState("loading");
    setGame(null);
    setPly(0);
    void (async () => {
      const res = await fetchGame(id);
      if (!alive) return;
      if (!res.ok || !res.data) {
        setState(res.status === 404 ? "not-found" : "error");
        return;
      }
      setGame(res.data.game);
      setPly(res.data.game.moves.length);
      setState("ready");
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  const fullGame = useMemo(() => {
    if (!game) return null;
    try {
      return ChessGame.fromMoves(game.moves);
    } catch {
      return null;
    }
  }, [game]);

  // Giữ thế cờ tốt cuối cùng khi chơi lại lịch sử lỗi, thay vì lặng lẽ
  // nhảy về bàn đầu trong lúc xem lại.
  const lastGoodShownRef = useRef<ChessGame>(new ChessGame());
  const shownGame = useMemo(() => {
    if (!game) return lastGoodShownRef.current;
    try {
      const g = ChessGame.fromMoves(game.moves.slice(0, ply));
      lastGoodShownRef.current = g;
      return g;
    } catch {
      return lastGoodShownRef.current;
    }
  }, [game, ply]);

  const shownMoves = useMemo(
    () => (fullGame ? fullGame.historyVerbose().slice(0, ply) : []),
    [fullGame, ply],
  );
  const lastVerbose = shownMoves[shownMoves.length - 1];
  const lastMove =
    lastVerbose !== undefined
      ? { from: lastVerbose.from, to: lastVerbose.to }
      : null;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (!game) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setPly((p) => Math.max(0, p - 1));
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setPly((p) => Math.min(game.moves.length, p + 1));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [game]);

  if (state === "loading") {
    return <LoadingState label="Đang tải ván đấu." />;
  }

  if (state === "not-found" || !game) {
    return (
      <ErrorState
        title="Không tìm thấy ván đấu"
        message="Không tìm thấy ván đấu này."
        onRetry={() => void navigate("/")}
      />
    );
  }

  if (state === "error") {
    return (
      <ErrorState
        title="Không tải được ván đấu"
        message="Đã có lỗi khi tải ván đấu. Kiểm tra kết nối rồi thử lại."
        onRetry={() => void navigate(0)}
      />
    );
  }

  const total = game.moves.length;
  const timeControl = (() => {
    try {
      return getTimeControl(game.timeControlId);
    } catch {
      return null;
    }
  })();
  const winnerName =
    game.result === "1-0"
      ? playerLabel(game.white)
      : game.result === "0-1"
        ? playerLabel(game.black)
        : null;
  const resultText =
    game.result === "1/2-1/2"
      ? "Hòa"
      : winnerName
        ? `${winnerName} thắng`
        : "Ván chưa kết thúc";
  const reason = reasonVi(game.reason);
  const isFinished = game.result !== null && game.result !== "*";

  // Chế độ phân tích: thay toàn bộ trang xem lại bằng trang phân tích
  // (giữ route /games/:id), bấm quay lại để về xem ván thường.
  if (analyzing) {
    return (
      <AnalysisView
        key={game.id}
        sans={game.moves}
        pgn={game.pgn}
        heading="Phân tích ván đấu"
        subheading={`${playerLabel(game.white)} — ${playerLabel(game.black)}`}
        autoStart
        onBack={() => setAnalyzing(false)}
        whitePlayer={{
          name: playerLabel(game.white),
          rating: game.white?.ratingBefore ?? null,
        }}
        blackPlayer={{
          name: playerLabel(game.black),
          rating: game.black?.ratingBefore ?? null,
        }}
      />
    );
  }

  return (
    <div className="play-layout review-layout">
      <section className="play-board-col" aria-label="Bàn cờ xem lại">
        <Chessboard
          game={shownGame}
          orientation="w"
          interactive={false}
          lastMove={lastMove}
          onMove={() => false}
          lastMoveHighlight="green"
        />
        <div className="review-nav" role="group" aria-label="Duyệt nước đi">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={ply === 0}
            onClick={() => setPly((p) => Math.max(0, p - 1))}
          >
            <Icon name="chevron-left" />
            Trước
          </button>
          <span className="review-ply" aria-live="polite">
            Nước {ply}/{total}
          </span>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={ply === total}
            onClick={() => setPly((p) => Math.min(total, p + 1))}
          >
            Sau
            <Icon name="chevron-right" />
          </button>
        </div>
        <p className="turn-line">
          {resultText}
          {reason ? ` · ${reason}` : ""}
        </p>
      </section>
      <aside className="play-side review-side" aria-label="Thông tin ván đấu">
        <div className="review-players">
          <div className="review-player">
            <span className="color-dot white" aria-hidden="true" />
            <span className="review-player-name">{playerLabel(game.white)}</span>
            <span className="review-player-rating">{playerRating(game.white)}</span>
          </div>
          <div className="review-player">
            <span className="color-dot black" aria-hidden="true" />
            <span className="review-player-name">{playerLabel(game.black)}</span>
            <span className="review-player-rating">{playerRating(game.black)}</span>
          </div>
        </div>
        <div className="review-meta">
          <p>
            Kết quả: {game.result ?? "*"}
            {reason ? ` · ${reason}` : ""}
          </p>
          <p>
            {categoryVi(game.category)}
            {timeControl ? ` ${timeControl.label}` : ""} ·{" "}
            {game.rated ? "Tính Elo" : "Không tính Elo"}
          </p>
          <p>{formatDateTimeVi(game.startedAt)}</p>
          {game.white && game.white.ratingBefore !== null ? (
            <p>
              Elo Trắng: {formatRatingDelta(
                game.white.ratingAfter !== null
                  ? Math.round(game.white.ratingAfter - game.white.ratingBefore)
                  : null,
              )}
              {" · "}Elo Đen:{" "}
              {game.black && game.black.ratingBefore !== null
                ? formatRatingDelta(
                    game.black.ratingAfter !== null
                      ? Math.round(game.black.ratingAfter - game.black.ratingBefore)
                      : null,
                  )
                : "—"}
            </p>
          ) : null}
        </div>
        <div className="review-moves">
          <div className="moves-title review-moves-title">Nước đi</div>
          <MoveList moves={shownMoves} />
        </div>
        {isFinished && total > 0 ? (
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => setAnalyzing(true)}
          >
            <Icon name="zap" />
            Phân tích ván đấu
          </button>
        ) : null}
      </aside>
    </div>
  );
}
