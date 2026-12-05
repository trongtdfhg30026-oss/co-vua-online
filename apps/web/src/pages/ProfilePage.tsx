import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { RatingCategory, UserProfile } from "../lib/api";
import { fetchUserGames, fetchUserProfile } from "../lib/api";
import type { HistoryGame } from "../lib/api";
import { useAuth } from "../lib/auth";
import { categoryVi, formatDateVi } from "../lib/format";
import { GameRow } from "../components/game/GameRow";
import { EmptyState, ErrorState, LoadingState } from "../components/ui/Status";

const CATEGORIES: RatingCategory[] = ["bullet", "blitz", "rapid"];

export function ProfilePage(): React.JSX.Element {
  const { username = "" } = useParams<{ username: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [games, setGames] = useState<HistoryGame[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "not-found" | "error">(
    "loading",
  );

  useEffect(() => {
    let alive = true;
    setState("loading");
    setProfile(null);
    setGames([]);
    void (async () => {
      const [profileRes, gamesRes] = await Promise.all([
        fetchUserProfile(username),
        fetchUserGames(username, 10, 0),
      ]);
      if (!alive) return;
      if (!profileRes.ok) {
        setState(profileRes.status === 404 ? "not-found" : "error");
        return;
      }
      setProfile(profileRes.data);
      if (gamesRes.ok && gamesRes.data) setGames(gamesRes.data.games);
      setState("ready");
    })();
    return () => {
      alive = false;
    };
  }, [username]);

  if (state === "loading") {
    return <LoadingState label="Đang tải hồ sơ người chơi." />;
  }

  if (state === "not-found" || !profile) {
    return (
      <ErrorState
        title="Không tìm thấy người dùng"
        message="Không tìm thấy người dùng này."
        onRetry={() => void navigate("/")}
      />
    );
  }

  if (state === "error") {
    return (
      <ErrorState
        title="Không tải được hồ sơ"
        message="Đã có lỗi khi tải hồ sơ. Kiểm tra kết nối rồi thử lại."
        onRetry={() => void navigate(0)}
      />
    );
  }

  const isOwn = user !== null && user.username === username;

  return (
    <div className="profile-wrap">
      <h1 className="profile-name">{profile.user.displayName}</h1>
      <p className="profile-username">@{profile.user.username}</p>
      <p className="profile-joined">
        Tham gia ngày {formatDateVi(profile.user.createdAt)}
      </p>
      <div className="rating-grid" aria-label="Elo theo thể thức">
        {CATEGORIES.map((category) => {
          const rating = profile.ratings[category];
          const stats = profile.stats[category];
          return (
            <div className="rating-card" key={category}>
              <div className="rating-category">{categoryVi(category)}</div>
              <div className="rating-value">{rating.rating}</div>
              <div className="rating-sub">RD {rating.rd}</div>
              <div className="rating-sub">{rating.gamesPlayed} ván</div>
              <div className="rating-wdl">
                Thắng {stats.w} · Hòa {stats.d} · Thua {stats.l}
              </div>
            </div>
          );
        })}
      </div>
      <div className="profile-games-head">
        <h2>Ván gần đây</h2>
        {isOwn ? (
          <Link className="btn btn-secondary btn-small" to="/history">
            Xem toàn bộ lịch sử
          </Link>
        ) : null}
      </div>
      {games.length === 0 ? (
        <EmptyState title="Chưa có ván đấu nào." message="Người chơi này chưa chơi ván nào tính Elo." />
      ) : (
        <div className="game-list">
          {games.map((game) => (
            <GameRow key={game.id} game={game} />
          ))}
        </div>
      )}
    </div>
  );
}
