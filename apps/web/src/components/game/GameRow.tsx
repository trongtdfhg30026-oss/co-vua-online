import { Link } from "react-router-dom";
import { getTimeControl } from "@co-vua/shared";
import type { HistoryGame } from "../../lib/api";
import {
  OUTCOME_VI,
  categoryVi,
  formatDateTimeVi,
  formatRatingDelta,
  outcomeFor,
} from "../../lib/format";

/** Một dòng ván đấu trong lịch sử / hồ sơ. Kết quả tính từ góc nhìn
    của người mà HistoryGame.myColor chỉ tới. */
export function GameRow({ game }: { game: HistoryGame }): React.JSX.Element {
  const outcome = outcomeFor(game.result, game.myColor);
  const timeControl = (() => {
    try {
      return getTimeControl(game.timeControlId);
    } catch {
      return null;
    }
  })();
  const opponent =
    game.opponentDisplayName ?? game.opponentUsername ?? "Khách";
  return (
    <Link className="game-row" to={`/games/${game.id}`}>
      <span className="game-row-main">
        <span className="game-row-opp">{opponent}</span>
        <span className="game-row-meta">
          {categoryVi(game.category)}
          {timeControl ? ` ${timeControl.label}` : ""} ·{" "}
          {game.rated ? "Tính Elo" : "Không tính Elo"}
        </span>
      </span>
      <span className={`game-row-result outcome-${outcome}`}>
        {OUTCOME_VI[outcome]}
      </span>
      <span
        className={`game-row-delta${
          game.ratingDelta !== null && game.ratingDelta > 0
            ? " delta-win"
            : game.ratingDelta !== null && game.ratingDelta < 0
              ? " delta-loss"
              : ""
        }`}
      >
        {formatRatingDelta(game.ratingDelta)}
      </span>
      <span className="game-row-date">
        {formatDateTimeVi(game.endedAt ?? game.startedAt)}
      </span>
    </Link>
  );
}
