import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { HistoryGame } from "../lib/api";
import { fetchMyGames } from "../lib/api";
import { useAuth } from "../lib/auth";
import { GameRow } from "../components/game/GameRow";
import { EmptyState, ErrorState, LoadingState } from "../components/ui/Status";

const PAGE_SIZE = 20;

export function HistoryPage(): React.JSX.Element {
  const { user, loading: authLoading } = useAuth();
  const [games, setGames] = useState<HistoryGame[]>([]);
  const [total, setTotal] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [loadingMore, setLoadingMore] = useState(false);

  const loadPage = useCallback(async (offset: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else setState("loading");
    const res = await fetchMyGames(PAGE_SIZE, offset);
    if (append) setLoadingMore(false);
    if (!res.ok || !res.data) {
      if (!append) setState("error");
      return;
    }
    const pageGames = res.data.games;
    const pageTotal = res.data.total;
    setGames((prev) => (append ? [...prev, ...pageGames] : pageGames));
    setTotal(pageTotal);
    if (!append) setState("ready");
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadPage(0, false);
  }, [authLoading, user, loadPage]);

  if (authLoading) {
    return <LoadingState label="Đang kiểm tra đăng nhập." />;
  }

  if (!user) {
    return (
      <div className="status-box">
        <h2>Cần đăng nhập</h2>
        <p>Đăng nhập để xem lịch sử đấu của bạn.</p>
        <Link className="btn btn-primary" to="/login">
          Đăng nhập
        </Link>
      </div>
    );
  }

  if (state === "loading") {
    return <LoadingState label="Đang tải lịch sử đấu." />;
  }

  if (state === "error") {
    return (
      <ErrorState
        title="Không tải được lịch sử"
        message="Đã có lỗi khi tải lịch sử đấu. Kiểm tra kết nối rồi thử lại."
        onRetry={() => void loadPage(0, false)}
      />
    );
  }

  if (games.length === 0) {
    return (
      <div className="history-wrap">
        <h1 className="history-title">Lịch sử đấu</h1>
        <EmptyState title="Bạn chưa chơi ván nào." message="Tìm một trận tính Elo để bắt đầu lịch sử đấu của bạn." />
      </div>
    );
  }

  return (
    <div className="history-wrap">
      <h1 className="history-title">Lịch sử đấu</h1>
      <div className="game-list">
        {games.map((game) => (
          <GameRow key={game.id} game={game} />
        ))}
      </div>
      {games.length < total ? (
        <button
          type="button"
          className="btn btn-secondary btn-block"
          disabled={loadingMore}
          onClick={() => void loadPage(games.length, true)}
        >
          {loadingMore ? "Đang tải..." : "Xem thêm"}
        </button>
      ) : null}
    </div>
  );
}
