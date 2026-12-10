import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Socket } from "socket.io-client";
import { TIME_CONTROLS } from "@co-vua/shared";
import type { TimeControl } from "@co-vua/shared";
import { Icon } from "../components/ui/Icon";
import type { IconName } from "../components/ui/Icon";
import { OfflineBanner } from "../components/ui/Status";
import { errorToVi } from "../lib/api";
import { useAuth } from "../lib/auth";
import { categoryVi } from "../lib/format";
import {
  createOnlineGame,
  createOnlineSocket,
  getGuestId,
  storeToken,
} from "../lib/online";

const FORMATS: {
  id: TimeControl["category"];
  name: string;
  desc: string;
  icon: IconName;
}[] = [
  { id: "bullet", name: "Bullet", desc: "Cờ chớp, 1 phút", icon: "zap" },
  { id: "blitz", name: "Blitz", desc: "Cờ nhanh, 3–5 phút", icon: "timer" },
  { id: "rapid", name: "Rapid", desc: "Cờ chậm, 10–15 phút", icon: "hourglass" },
];

export function HomePage(): React.JSX.Element {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [timeControlId, setTimeControlId] = useState("10+0");
  const [colorChoice, setColorChoice] = useState<"w" | "b" | "random">("random");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchSeconds, setSearchSeconds] = useState(0);
  const [searchError, setSearchError] = useState<string | null>(null);
  const matchSocketRef = useRef<Socket | null>(null);
  const searchingRef = useRef(false);
  searchingRef.current = searching;

  function stopSearching(message: string | null): void {
    const socket = matchSocketRef.current;
    if (socket) {
      socket.emit("cancelMatch", {}, () => undefined);
      socket.disconnect();
      matchSocketRef.current = null;
    }
    setSearching(false);
    setSearchSeconds(0);
    if (message) setSearchError(message);
  }

  // Hủy tìm trận khi rời trang chủ (unmount).
  useEffect(() => {
    return () => {
      if (searchingRef.current) {
        const socket = matchSocketRef.current;
        if (socket) {
          socket.emit("cancelMatch", {}, () => undefined);
          socket.disconnect();
          matchSocketRef.current = null;
        }
      }
    };
  }, []);

  // Đếm giây khi đang tìm đối thủ.
  useEffect(() => {
    if (!searching) return;
    const timer = window.setInterval(() => {
      setSearchSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [searching]);

  const format =
    TIME_CONTROLS.find((tc) => tc.id === timeControlId)?.category ?? "rapid";

  function selectTimeControl(id: string): void {
    setTimeControlId(id);
  }

  function selectFormat(category: TimeControl["category"]): void {
    const first = TIME_CONTROLS.find((tc) => tc.category === category);
    if (first) setTimeControlId(first.id);
  }

  async function handleCreateOnline(): Promise<void> {
    setCreating(true);
    setCreateError(null);
    const res = await createOnlineGame(getGuestId(), timeControlId, colorChoice);
    setCreating(false);
    if (!res.ok || !res.gameId || !res.token) {
      setCreateError("Không tạo được phòng. Kiểm tra server online đã chạy chưa.");
      return;
    }
    if (res.color) {
      storeToken(res.gameId, res.color, res.token);
    }
    void navigate(`/play/online/${res.gameId}`);
  }

  function handleFindMatch(): void {
    if (searchingRef.current || !user) return;
    setSearchError(null);
    setSearchSeconds(0);
    setSearching(true);
    const socket = createOnlineSocket();
    matchSocketRef.current = socket;
    socket.on(
      "matchFound",
      (payload: {
        gameId: string;
        color: "w" | "b";
        token: string;
        timeControlId: string;
      }) => {
        storeToken(payload.gameId, payload.color, payload.token);
        setSearching(false);
        matchSocketRef.current = null;
        socket.disconnect();
        void navigate(`/play/online/${payload.gameId}`);
      },
    );
    socket.on("disconnect", () => {
      if (searchingRef.current) {
        matchSocketRef.current = null;
        setSearching(false);
        setSearchSeconds(0);
        setSearchError("Mất kết nối tới server, đã dừng tìm trận.");
      }
    });
    socket.on("connect_error", () => {
      if (searchingRef.current) {
        matchSocketRef.current = null;
        setSearching(false);
        setSearchSeconds(0);
        setSearchError("Không kết nối được tới server.");
      }
    });
    socket.connect();
    socket.emit(
      "findMatch",
      { guestId: getGuestId(), timeControlId },
      (res: { ok: boolean; error?: string }) => {
        if (!res.ok) {
          matchSocketRef.current = null;
          socket.disconnect();
          setSearching(false);
          setSearchSeconds(0);
          setSearchError(errorToVi(res.error ?? "unknown"));
        }
      },
    );
  }

  return (
    <div>
      <OfflineBanner />
      <div className="home-wrap">
        <h1 className="home-title">Chơi cờ vua online</h1>
        <p className="home-sub">
          Chọn thể thức, tạo phòng rồi gửi link cho bạn của bạn.
        </p>
        <div className="format-grid" role="group" aria-label="Thể thức">
          {FORMATS.map((f) => (
            <div
              key={f.id}
              className="format-card"
              role="button"
              tabIndex={0}
              aria-pressed={format === f.id}
              onClick={() => selectFormat(f.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  selectFormat(f.id);
                }
              }}
            >
              <div className="format-head">
                <Icon name={f.icon} />
                <span className="format-name">{f.name}</span>
              </div>
              <p className="format-desc">{f.desc}</p>
              <div className="sub-chips">
                {TIME_CONTROLS.filter((tc) => tc.category === f.id).map((tc) => (
                  <button
                    key={tc.id}
                    type="button"
                    className={`sub-chip${timeControlId === tc.id ? " on" : ""}`}
                    aria-pressed={timeControlId === tc.id}
                    onClick={(event) => {
                      event.stopPropagation();
                      selectTimeControl(tc.id);
                    }}
                  >
                    {tc.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="Quân của bạn">
          <button
            type="button"
            className="btn"
            aria-pressed={colorChoice === "w"}
            onClick={() => setColorChoice("w")}
          >
            Trắng
          </button>
          <button
            type="button"
            className="btn"
            aria-pressed={colorChoice === "random"}
            onClick={() => setColorChoice("random")}
          >
            Ngẫu nhiên
          </button>
          <button
            type="button"
            className="btn"
            aria-pressed={colorChoice === "b"}
            onClick={() => setColorChoice("b")}
          >
            Đen
          </button>
        </div>
        <div className="home-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={creating}
            onClick={() => void handleCreateOnline()}
          >
            {creating ? "Đang tạo phòng..." : "Tạo phòng"}
          </button>
          <Link className="btn btn-secondary" to="/play">
            Chơi tại chỗ
          </Link>
          <Link className="btn btn-secondary" to="/records">
            <Icon name="history" />
            Biên bản đã lưu
          </Link>
        </div>
        {createError ? (
          <p className="home-error" role="alert">
            {createError}
          </p>
        ) : null}
        <section className="match-section" aria-label="Tìm trận ngẫu nhiên">
          <h2 className="match-title">Tìm trận ngẫu nhiên (tính Elo)</h2>
          {user ? (
            <>
              <p className="match-sub">
                Thể thức đang chọn:{" "}
                {TIME_CONTROLS.find((tc) => tc.id === timeControlId)?.label ??
                  timeControlId}
                {" · "}
                {categoryVi(
                  TIME_CONTROLS.find((tc) => tc.id === timeControlId)
                    ?.category ?? "rapid",
                )}
              </p>
              {searching ? (
                <>
                  <p className="match-status" role="status">
                    Đang tìm đối thủ... {searchSeconds} giây
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => stopSearching(null)}
                  >
                    Hủy tìm trận
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleFindMatch}
                >
                  <Icon name="search" />
                  Tìm trận
                </button>
              )}
              {searchError ? (
                <p className="home-error" role="alert">
                  {searchError}
                </p>
              ) : null}
            </>
          ) : (
            <p className="match-sub">
              <Link to="/login">Đăng nhập</Link> để tìm trận tính Elo.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
