import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import type { Socket } from "socket.io-client";
import { ChessGame } from "@co-vua/shared";
import type { Color, OnlineGameState } from "@co-vua/shared";
import { Chessboard } from "../components/board/Chessboard";
import type { Premove } from "../components/board/Chessboard";
import type { AnalysisPlayer } from "../components/analysis/AnalysisView";
import { ClockPanel } from "../components/game/GamePanels";
import { MoveList } from "../components/game/MoveList";
import { ConfirmDialog, Dialog } from "../components/ui/Dialog";
import { Icon } from "../components/ui/Icon";
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from "../components/ui/Status";
import { capturedPieces } from "../lib/format";
import { fetchGame } from "../lib/api";
import type { ReviewPlayer } from "../lib/api";
import {
  createOnlineSocket,
  getGuestId,
  getStoredToken,
  storeToken,
} from "../lib/online";
import { loadSoundEnabled, saveSoundEnabled, soundEngine } from "../lib/sounds";

type Connection = "connecting" | "connected" | "reconnecting" | "error";

function colorName(color: Color): string {
  return color === "w" ? "Trắng" : "Đen";
}

/**
 * Tên + Elo trước ván của một kỳ thủ đã đăng nhập, để hiện trên thanh
 * kỳ thủ của trang phân tích. Khách (null) -> undefined để trang phân
 * tích giữ "Trắng"/"Đen" — hai bên cùng "Khách" sẽ gây nhầm. Định dạng
 * tên giống playerLabel ở GameReviewPage.
 */
function apiAnalysisPlayer(p: ReviewPlayer | null): AnalysisPlayer | undefined {
  if (!p) return undefined;
  return { name: `${p.displayName} (@${p.username})`, rating: p.ratingBefore };
}

function resultText(state: OnlineGameState): { title: string; detail: string } {
  const winner =
    state.result === "1-0" ? "Trắng" : state.result === "0-1" ? "Đen" : null;
  switch (state.reason) {
    case "checkmate":
      return { title: `${winner ?? ""} thắng`, detail: "Chiếu hết." };
    case "stalemate":
      return { title: "Hòa", detail: "Hết nước đi, vua không bị chiếu." };
    case "threefold":
      return { title: "Hòa", detail: "Cùng một thế cờ xuất hiện lần thứ 3." };
    case "fifty-move":
      return { title: "Hòa", detail: "Luật 50 nước, không ăn quân và không đi tốt." };
    case "insufficient-material":
      return { title: "Hòa", detail: "Không đủ quân để chiếu hết." };
    case "timeout":
      return {
        title: `${winner ?? ""} thắng`,
        detail: "Đối thủ hết giờ.",
      };
    case "timeout-insufficient":
      return { title: "Hòa", detail: "Hết giờ, nhưng đối thủ không còn cách nào chiếu hết." };
    case "disconnect":
      return {
        title: `${winner ?? ""} thắng`,
        detail: "Đối thủ mất kết nối quá hạn.",
      };
    case "disconnect-insufficient":
      return {
        title: "Hòa",
        detail: "Đối thủ mất kết nối quá hạn, nhưng không còn cách nào chiếu hết.",
      };
    case "resign":
      return { title: `${winner ?? ""} thắng`, detail: "Đối thủ đầu hàng." };
    case "draw-agreement":
      return { title: "Hòa", detail: "Hai bên đồng ý hòa." };
    case "abort":
      return { title: "Ván bị hủy", detail: "Không ai đi nước đầu đúng hạn." };
    default:
      return { title: "Ván đã kết thúc", detail: "" };
  }
}

export function OnlineGamePage(): React.JSX.Element {
  const { gameId = "" } = useParams<{ gameId: string }>();
  const navigate = useNavigate();
  const guestId = useMemo(() => getGuestId(), []);
  const [state, setState] = useState<OnlineGameState | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<Color>("w");
  const [premove, setPremove] = useState<Premove | null>(null);
  const [resignOpen, setResignOpen] = useState(false);
  const [abortOpen, setAbortOpen] = useState(false);
  const [resultHidden, setResultHidden] = useState(false);
  const [soundOn, setSoundOn] = useState(loadSoundEnabled());
  const [chatText, setChatText] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [clocks, setClocks] = useState({ w: 0, b: 0 });
  // Nước đi lạc quan: hiện ngay trên bàn trước khi server xác nhận; nếu
  // server từ chối thì hoàn lại đúng thế cờ (xóa optimistic).
  const [optimistic, setOptimistic] = useState<{ san: string; ply: number } | null>(null);
  const optimisticRef = useRef<{ san: string; ply: number } | null>(null);
  const optimisticTimeoutRef = useRef<number | undefined>(undefined);
  // Thế cờ tốt cuối cùng chơi lại được: dùng khi lịch sử từ server lỗi,
  // thay vì lặng lẽ nhảy về bàn đầu.
  const lastGoodGameRef = useRef<ChessGame>(new ChessGame());
  const replayErrorRef = useRef(false);

  const clearOptimistic = useCallback(() => {
    optimisticRef.current = null;
    setOptimistic(null);
    window.clearTimeout(optimisticTimeoutRef.current);
  }, []);
  const [tab, setTab] = useState<"moves" | "chat">("moves");
  const [chatSheetOpen, setChatSheetOpen] = useState(false);
  // Tên + Elo kỳ thủ từ API xem lại ván (socket không gửi tên): khách
  // (null) thì hiện "Trắng"/"Đen". Lấy không được thì vẫn chơi bình
  // thường, chỉ không hiện tên.
  const [players, setPlayers] = useState<{
    white: ReviewPlayer | null;
    black: ReviewPlayer | null;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    setPlayers(null);
    void (async () => {
      try {
        const res = await fetchGame(gameId);
        if (alive && res.ok && res.data) {
          setPlayers({ white: res.data.game.white, black: res.data.game.black });
        }
      } catch {
        // bỏ qua, hiện tên màu như trước
      }
    })();
    return () => {
      alive = false;
    };
  }, [gameId]);

  const socketRef = useRef<Socket | null>(null);
  const stateRef = useRef<OnlineGameState | null>(null);
  // Chặn bấm đúp nút "Phân tích ván đấu" khi đang lấy tên kỳ thủ.
  const openingAnalysisRef = useRef(false);
  const prevPlyRef = useRef(0);
  const inviteRef = useRef<HTMLTextAreaElement | null>(null);
  stateRef.current = state;

  // Màu của mình lấy từ token đã lưu làm chuẩn trước: broadcast từ server
  // cho cả phòng không mang myColor riêng, nên state.myColor chỉ là dự
  // phòng khi chưa có token lưu (ví dụ ván random vừa tạo).
  const myColor = getStoredToken(gameId)?.color ?? state?.myColor ?? null;

  // Nước lạc quan chỉ ghép vào khi server CHƯA xác nhận nó (state.ply còn
  // nhỏ hơn ply của nước đó). Ghép vô điều kiện sẽ nhân đôi nước vừa được
  // server xác nhận (state.moves đã có SAN đó) -> chơi lại lỗi -> hiện
  // nhầm dải báo lỗi đồng bộ dù ván vẫn đúng.
  const displayMoves = useMemo(() => {
    if (!state) return [] as string[];
    return optimistic && state.ply < optimistic.ply
      ? [...state.moves, optimistic.san]
      : state.moves;
  }, [state, optimistic]);

  const localGame = useMemo(() => {
    try {
      const g = ChessGame.fromMoves(displayMoves);
      lastGoodGameRef.current = g;
      replayErrorRef.current = false;
      return g;
    } catch {
      // Không lặng lẽ về bàn đầu: giữ thế cờ tốt cuối cùng đã chơi lại được.
      replayErrorRef.current = true;
      return lastGoodGameRef.current;
    }
  }, [displayMoves]);

  // Báo rõ khi lịch sử từ server không chơi lại được (thay vì im lặng).
  // Dải báo này có state riêng và tự mất khi một gameState sau chơi lại
  // được — không dùng chung errorMsg (dải đó dính tới khi người dùng bấm
  // Đóng, nên một lỗi thoáng qua sẽ ở lại mãi trên màn hình).
  const [replayError, setReplayError] = useState(false);
  useEffect(() => {
    setReplayError(replayErrorRef.current);
  }, [state]);

  // Server đã xác nhận nước lạc quan (ply đã tiến): bỏ cờ chờ.
  useEffect(() => {
    if (optimisticRef.current && state && state.ply >= optimisticRef.current.ply) {
      clearOptimistic();
    }
  }, [state, clearOptimistic]);
  const moves = localGame.historyVerbose();
  const captured = capturedPieces(localGame);
  const lastMoveVerbose = moves[moves.length - 1];
  const lastMove =
    lastMoveVerbose !== undefined
      ? { from: lastMoveVerbose.from, to: lastMoveVerbose.to }
      : null;

  useEffect(() => {
    if (myColor) setOrientation(myColor);
  }, [myColor]);

  useEffect(() => {
    soundEngine.enabled = soundOn;
    saveSoundEnabled(soundOn);
  }, [soundOn]);

  useEffect(() => {
    document.body.classList.toggle("chat-open", chatSheetOpen);
    return () => {
      document.body.classList.remove("chat-open");
    };
  }, [chatSheetOpen]);

  // Đồng hồ hiển thị: đồng bộ từ server mỗi lần có gameState, rồi trừ
  // tại chỗ theo lượt. Server vẫn là nguồn đúng duy nhất.
  useEffect(() => {
    if (!state) return;
    const base = { w: state.whiteClockMs, b: state.blackClockMs };
    if (state.clockStarted && state.status === "playing") {
      const elapsed = Math.max(0, Date.now() - state.serverTime);
      base[state.turn] = Math.max(0, base[state.turn] - elapsed);
    }
    setClocks(base);
  }, [state]);

  const inviteLink = `${window.location.origin}/play/online/${gameId}`;

  /* Link mời xuống dòng hiển thị đủ URL: textarea tự cao theo nội dung.
     Chạy lại khi ván chuyển sang chờ đối thủ vì lúc đó ô link mới gắn vào.
     Đặt trước các return sớm để không vi phạm quy tắc hooks. */
  useEffect(() => {
    const el = inviteRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [inviteLink, state?.status]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const s = stateRef.current;
      if (!s || s.status !== "playing" || !s.clockStarted) return;
      setClocks((prev) => ({
        ...prev,
        [s.turn]: Math.max(0, prev[s.turn] - 100),
      }));
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const socket = createOnlineSocket();
    socketRef.current = socket;
    setConnection("connecting");
    setJoinError(null);
    prevPlyRef.current = 0;

    socket.on("connect", () => {
      setConnection("connected");
      const stored = getStoredToken(gameId);
      socket.emit(
        "joinGame",
        { gameId, guestId, token: stored?.token },
        (res: { ok: boolean; color?: Color | null; token?: string | null; error?: string }) => {
          if (!res.ok) {
            setJoinError(res.error ?? "join-failed");
            setConnection("error");
            return;
          }
          if (res.token && res.color) {
            storeToken(gameId, res.color, res.token);
          }
        },
      );
    });
    socket.on("disconnect", () => setConnection("reconnecting"));
    // Trả pong ngay khi server ping: server tự đo RTT, không tin số client báo.
    socket.on("ping", (payload: { t: number }) => {
      socket.emit("pong", { t: payload.t });
    });
    socket.on("gameState", (next: OnlineGameState) => {
      const prevPly = prevPlyRef.current;
      prevPlyRef.current = next.ply;
      setState(next);
      if (next.ply > prevPly && next.moves.length > 0) {
        const last = next.moves[next.moves.length - 1] ?? "";
        const isCapture = last.includes("x");
        if (next.status === "finished" || next.status === "aborted") {
          soundEngine.play("end");
        } else if (last.includes("+")) {
          soundEngine.play("check");
        } else if (isCapture) {
          soundEngine.play("capture");
        } else {
          soundEngine.play("move");
        }
      }
    });
    // Trạng thái mất kết nối của đối thủ lấy từ gameState.disconnected
    // (kèm số giây đếm ngược), không dùng cờ riêng từ sự kiện.
    socket.on(
      "rematchToken",
      (payload: { newGameId: string; color: Color; token: string }) => {
        storeToken(payload.newGameId, payload.color, payload.token);
        void navigate(`/play/online/${payload.newGameId}`);
      },
    );
    socket.connect();
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [gameId, guestId, navigate]);

  const sendMove = useCallback(
    (move: { from: string; to: string; promotion?: "q" | "r" | "b" | "n" | undefined }): boolean => {
      const socket = socketRef.current;
      const s = stateRef.current;
      const stored = getStoredToken(gameId);
      if (!socket || !s || !stored || !myColor) {
        setErrorMsg("Không gửi được nước đi: đang mất kết nối với server. Thử lại sau khi kết nối lại.");
        return false;
      }
      // Hiện nước đi ngay (optimistic UI), không chờ server trả gameState.
      let san: string | null = null;
      try {
        const probe = ChessGame.fromMoves(s.moves);
        const moveArg: { from: string; to: string; promotion?: "q" | "r" | "b" | "n" } = {
          from: move.from,
          to: move.to,
        };
        // Không gán promotion: undefined tường minh (exactOptionalPropertyTypes).
        if (move.promotion !== undefined) moveArg.promotion = move.promotion;
        san = probe.move(moveArg)?.san ?? null;
      } catch {
        san = null;
      }
      if (san) {
        const pending = { san, ply: s.ply + 1 };
        optimisticRef.current = pending;
        setOptimistic(pending);
        window.clearTimeout(optimisticTimeoutRef.current);
        optimisticTimeoutRef.current = window.setTimeout(() => {
          // Quá 5s server chưa xác nhận: hoàn lại thế cờ, không để nước "ma".
          if (
            optimisticRef.current &&
            stateRef.current &&
            stateRef.current.ply < optimisticRef.current.ply
          ) {
            clearOptimistic();
            setErrorMsg("Máy chủ chưa xác nhận nước đi, đã hoàn lại thế cờ. Kiểm tra mạng rồi đi lại.");
          }
        }, 5000);
      }
      socket.emit(
        "move",
        {
          gameId,
          guestId,
          token: stored.token,
          ply: s.ply,
          from: move.from,
          to: move.to,
          promotion: move.promotion,
        },
        (res: { ok: boolean; error?: string }) => {
          if (!res.ok) {
            clearOptimistic();
            setErrorMsg(`Nước đi bị từ chối: ${res.error ?? "lỗi không rõ"}.`);
          }
        },
      );
      return true;
    },
    [gameId, guestId, myColor, clearOptimistic],
  );

  // Tự gửi premove khi tới lượt, nếu còn hợp lệ.
  useEffect(() => {
    if (!state || !premove || state.status !== "playing") return;
    if (state.turn !== myColor || !myColor) return;
    const legal = localGame
      .legalMoves(premove.from)
      .some((m) => m.to === premove.to && (premove.promotion === undefined || m.promotion === premove.promotion));
    const current = premove;
    setPremove(null);
    if (!legal) {
      setErrorMsg("Premove không còn hợp lệ nên đã bỏ.");
      return;
    }
    sendMove(current);
  }, [state, myColor, localGame, premove, sendMove]);


  function handleMove(
    from: string,
    to: string,
    promotion?: "q" | "r" | "b" | "n",
  ): boolean {
    if (!state || state.turn !== myColor || !myColor) return false;
    // Trả đúng kết quả gửi: false thì Chessboard giữ nguyên lựa chọn thay
    // vì bỏ chọn im lặng khiến người dùng tưởng "bấm không ăn".
    return sendMove({ from, to, promotion });
  }

  function emitSimple(
    event: "offerDraw" | "respondDraw" | "resign" | "abort" | "offerRematch" | "acceptRematch",
    extra?: Record<string, unknown>,
  ): void {
    const socket = socketRef.current;
    const stored = getStoredToken(gameId);
    if (!socket || !stored) {
      setErrorMsg("Không gửi được yêu cầu: đang mất kết nối với server.");
      return;
    }
    socket.emit(
      event,
      { gameId, guestId, token: stored.token, ...extra },
      (res: { ok: boolean; error?: string } | undefined) => {
        if (res && !res.ok) {
          const reason =
            res.error === "rate-limited"
              ? "Bạn thao tác quá nhanh, thử lại sau giây lát."
              : "Máy chủ từ chối yêu cầu.";
          setErrorMsg(`Không thực hiện được: ${reason}`);
        }
      },
    );
  }

  function sendChat(): void {
    const socket = socketRef.current;
    const stored = getStoredToken(gameId);
    const text = chatText.trim();
    if (!socket || !stored || !text) return;
    socket.emit("chat", { gameId, guestId, token: stored.token, text }, (res: { ok: boolean; error?: string }) => {
      if (res.ok) {
        setChatText("");
        setChatError(null);
      } else {
        setChatError(res.error ?? "Không gửi được tin nhắn.");
      }
    });
  }

  async function copyInviteLink(): Promise<void> {
    const link = `${window.location.origin}/play/online/${gameId}`;
    let done = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
        done = true;
      }
    } catch {
      // Clipboard API bị từ chối (quyền trình duyệt): dùng cách cũ.
    }
    if (!done) {
      try {
        // Fallback khi clipboard không khả dụng hoặc bị từ chối.
        const ta = document.createElement("textarea");
        ta.value = link;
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
    if (done) {
      window.setTimeout(() => setCopied(false), 2000);
    }
  }

  if (joinError) {
    return (
      <ErrorState
        title="Không vào được phòng"
        message={`Phòng ${gameId} không tồn tại hoặc link mời đã hết hạn (${joinError}).`}
        onRetry={() => { void navigate("/"); }}
      />
    );
  }

  if (!state) {
    return <LoadingState label="Đang vào phòng, chờ server gửi trạng thái ván đấu." />;
  }

  const isPlayer = myColor !== null;
  const isFinished = state.status === "finished" || state.status === "aborted";
  const result = isFinished ? resultText(state) : null;
  const drawOfferedByOpponent =
    state.drawOfferBy !== null && state.drawOfferBy !== myColor;
  const rematchOfferedByOpponent =
    state.rematchOfferBy !== null && state.rematchOfferBy !== myColor;
  const showResult = result !== null && !resultHidden;
  const oppColor: Color = orientation === "w" ? "b" : "w";
  const oppCaptured =
    orientation === "w" ? captured.capturedByBlack : captured.capturedByWhite;
  const oppScore =
    orientation === "w" ? -captured.materialDiffWhite : captured.materialDiffWhite;
  const ownCaptured =
    orientation === "w" ? captured.capturedByWhite : captured.capturedByBlack;
  const ownScore =
    orientation === "w" ? captured.materialDiffWhite : -captured.materialDiffWhite;
  // Tên hiển thị trên thanh kỳ thủ: tên tài khoản + Elo trước ván nếu
  // có, khách thì chỉ tên màu.
  function playerBarName(color: Color): { label: string; rating: number | null } {
    const p = color === "w" ? players?.white : players?.black;
    if (!p) return { label: colorName(color), rating: null };
    return { label: `${p.displayName} (@${p.username})`, rating: p.ratingBefore };
  }
  const oppBar = playerBarName(oppColor);
  const ownBar = playerBarName(orientation);
  const canAbort = isPlayer && state.status === "playing" && state.ply < 2;
  // Panel (đồng hồ, tab nước đi/chat, nút điều khiển) phải ở lại cả sau
  // khi ván kết thúc: ẩn nó cùng bảng kết quả thì người chơi mất luôn tab
  // Chat và danh sách nước đi, chỉ còn cách bấm "Xem bàn cờ" mới lấy lại.
  const showGamePanel = state.status !== "waiting";

  const chatLog = (
    <div className="chat-list" aria-label="Tin nhắn trong ván">
      {state.chat.length === 0 ? (
        <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
          Nhắn một lời chào cho đối thủ.
        </p>
      ) : (
        state.chat.map((msg, index) => (
          <div
            key={index}
            className={`chat-msg${msg.senderColor === myColor ? " mine" : ""}`}
          >
            <div className="who">{colorName(msg.senderColor)}</div>
            <div className="bubble">{msg.text}</div>
          </div>
        ))
      )}
    </div>
  );

  const chatForm = (label: string): React.JSX.Element => (
    <div className="chat-box">
      <input
        type="text"
        value={chatText}
        maxLength={200}
        disabled={!isPlayer}
        placeholder={isPlayer ? "Nhắn cho đối thủ..." : "Chỉ người chơi mới chat được."}
        aria-label={label}
        onChange={(event) => setChatText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") sendChat();
        }}
      />
      <button
        type="button"
        className="btn btn-primary btn-small"
        disabled={!isPlayer}
        onClick={sendChat}
      >
        Gửi
      </button>
    </div>
  );

  return (
    <div>
      <div className="play-layout">
        <section className="play-board-col" aria-label="Bàn cờ và đồng hồ">
          <ClockPanel
            label={oppBar.label}
            sub="Đối thủ"
            ms={orientation === "w" ? clocks.b : clocks.w}
            active={state.status === "playing" && state.turn === oppColor}
            color={oppColor}
            captured={{ pieces: oppCaptured, score: oppScore }}
            capturedLabel={`Quân ${colorName(oppColor)} đã ăn`}
            side="opp"
            rating={oppBar.rating}
          />
          <Chessboard
            game={localGame}
            orientation={orientation}
            interactive={state.status === "playing" && isPlayer}
            lastMove={lastMove}
            onMove={handleMove}
            premoveEnabled={state.status === "playing" && isPlayer}
            myColor={myColor}
            premove={premove}
            onPremove={(from, to, promotion) => setPremove({ from, to, promotion })}
            onCancelPremove={() => setPremove(null)}
          />
          <ClockPanel
            label={ownBar.label}
            sub="Bạn"
            ms={orientation === "w" ? clocks.w : clocks.b}
            active={state.status === "playing" && state.turn === orientation}
            color={orientation}
            captured={{ pieces: ownCaptured, score: ownScore }}
            capturedLabel={`Quân ${colorName(orientation)} đã ăn`}
            side="own"
            rating={ownBar.rating}
          />
          <p className="turn-line">
            {isFinished
              ? "Ván đã kết thúc"
              : state.status === "waiting"
                ? "Đang chờ đối thủ vào phòng."
                : `Lượt đi: ${colorName(state.turn)}${myColor ? ` - Bạn là quân ${colorName(myColor)}` : " - Bạn đang xem"}`}
            {premove ? ` - Premove đang chờ: ${premove.from}-${premove.to}` : ""}
          </p>
          {premove ? (
            <button
              type="button"
              className="btn btn-small btn-secondary"
              onClick={() => setPremove(null)}
            >
              Hủy premove
            </button>
          ) : null}
        </section>
        <aside className="play-side panel" aria-label="Thông tin ván đấu">
          <OfflineBanner />
          {connection === "reconnecting" ? (
            <div className="state-strip" role="status">
              <span className="strip-text">Đang kết nối lại với server...</span>
            </div>
          ) : null}
          {errorMsg ? (
            <div className="state-strip" role="alert">
              <span className="strip-text">{errorMsg}</span>
              <div className="strip-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => setErrorMsg(null)}
                >
                  Đóng
                </button>
              </div>
            </div>
          ) : null}
          {replayError ? (
            <div className="state-strip" role="alert">
              <span className="strip-text">Không đồng bộ được nước đi từ server nên đang giữ thế cờ cuối cùng đã nhận. Tải lại trang nếu bàn cờ không khớp với đối thủ.</span>
              <div className="strip-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => setReplayError(false)}
                >
                  Đóng
                </button>
              </div>
            </div>
          ) : null}
          {state.status === "playing"
            ? state.disconnected
                .filter((d) => d.color !== myColor)
                .map((d) => (
                  <div className="offline-strip" role="status" key={d.color}>
                    <Icon name="wifi-off" />
                    <span>Đối thủ mất kết nối</span>
                    <span className="countdown">Còn {d.secondsLeft} giây</span>
                  </div>
                ))
            : null}
          {state.status === "waiting" ? (
            <div className="side-stack">
              <div className="wait-status">
                <Icon name="users" />
                <span>
                  <span className="wait-title">Đang chờ đối thủ</span>
                  <span className="wait-sub">
                    Gửi link mời cho bạn của bạn. Ván đấu bắt đầu khi bạn ấy vào phòng.
                  </span>
                </span>
              </div>
              <div className="panel-divider" />
              <div className="invite-block">
                <label className="field-label" htmlFor="invite-link">
                  Link mời
                </label>
                <div className="invite-row">
                  <textarea
                    id="invite-link"
                    ref={inviteRef}
                    className="invite-input"
                    readOnly
                    rows={2}
                    value={inviteLink}
                    aria-label="Link mời vào phòng"
                    onFocus={(event) => event.target.select()}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void copyInviteLink()}
                  >
                    <Icon name="copy" />
                    {copied ? "Đã sao chép" : "Sao chép link mời"}
                  </button>
                </div>
              </div>
            </div>
          ) : null}
          {showResult && result ? (
            <div className="result-banner" role="status">
              <div className="result-head">
                <span className="result-title">{result.title}</span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Đóng bảng kết quả"
                  onClick={() => setResultHidden(true)}
                >
                  <Icon name="x" />
                </button>
              </div>
              <div className="result-reason">
                <Icon name="trophy" />
                {result.detail}
              </div>
              <div className="result-score">
                Kết quả:{" "}
                {state.result === "1-0"
                  ? "1-0"
                  : state.result === "0-1"
                    ? "0-1"
                    : state.result === "1/2-1/2"
                      ? "1/2-1/2"
                      : "Hủy ván"}
              </div>
              <div className="result-moves">
                <MoveList moves={moves} />
              </div>
              <div className="result-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!isPlayer}
                  onClick={() => emitSimple("offerRematch")}
                >
                  <Icon name="refresh-ccw" />
                  Đấu lại
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={state.moves.length === 0}
                  onClick={() => {
                    if (openingAnalysisRef.current) return;
                    openingAnalysisRef.current = true;
                    void (async () => {
                      let pgn = "";
                      try {
                        pgn = ChessGame.fromMoves(state.moves).pgn();
                      } catch {
                        pgn = "";
                      }
                      // State socket không có tên kỳ thủ: lấy tên + Elo
                      // từ API xem lại ván (ván đã lưu DB từ lúc tạo).
                      // Lấy không được thì vẫn mở phân tích, chỉ hiện
                      // Trắng/Đen như trước — không chặn người dùng.
                      let whitePlayer: AnalysisPlayer | undefined;
                      let blackPlayer: AnalysisPlayer | undefined;
                      try {
                        const res = await fetchGame(gameId);
                        if (res.ok && res.data) {
                          whitePlayer = apiAnalysisPlayer(res.data.game.white);
                          blackPlayer = apiAnalysisPlayer(res.data.game.black);
                        }
                      } catch {
                        // bỏ qua, mở phân tích không tên kỳ thủ
                      }
                      void navigate("/analysis", {
                        state: {
                          sans: state.moves,
                          pgn,
                          title: "Phân tích ván online",
                          whitePlayer,
                          blackPlayer,
                        },
                      });
                    })();
                  }}
                >
                  <Icon name="zap" />
                  Phân tích ván đấu
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setResultHidden(true)}
                >
                  <Icon name="eye" />
                  Xem bàn cờ
                </button>
              </div>
            </div>
          ) : null}
          {result && resultHidden ? (
            <div className="restore-bar">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setResultHidden(false)}
              >
                Xem kết quả
              </button>
            </div>
          ) : null}
          {!isPlayer ? (
            <div className="side-stack">
              <div className="play-card">
                <EmptyState
                  title="Bạn đang xem ván đấu"
                  message="Bạn không có token của ván này nên chỉ xem được, không đi được quân."
                />
              </div>
            </div>
          ) : null}
          {showGamePanel ? (
            <>
              <div className="tabs" role="tablist" aria-label="Nước đi và chat">
                <button
                  type="button"
                  className="tab-btn"
                  role="tab"
                  aria-selected={tab === "moves"}
                  onClick={() => setTab("moves")}
                >
                  Nước đi
                </button>
                <button
                  type="button"
                  className="tab-btn"
                  role="tab"
                  aria-selected={tab === "chat"}
                  onClick={() => setTab("chat")}
                >
                  Chat
                </button>
              </div>
              <div className="moves-title">Nước đi</div>
              <div className="tab-panel" hidden={tab !== "moves"}>
                <MoveList moves={moves} />
              </div>
              <div className="tab-panel chat-panel" hidden={tab !== "chat"}>
                {chatLog}
                {chatError ? (
                  <p
                    role="alert"
                    style={{ color: "var(--danger-text)", fontSize: 14, margin: "0 16px 8px" }}
                  >
                    {chatError}
                  </p>
                ) : null}
                {chatForm("Tin nhắn chat")}
              </div>
              <div className="panel-divider" />
              <div className="panel-actions" role="group" aria-label="Điều khiển ván đấu">
                <button
                  type="button"
                  className={`action-btn${state.drawOfferBy === myColor ? " is-offered" : ""}`}
                  disabled={!isPlayer || state.status !== "playing"}
                  aria-pressed={state.drawOfferBy === myColor}
                  onClick={() => emitSimple("offerDraw")}
                >
                  <Icon name="handshake" />
                  Xin hòa
                </button>
                <button
                  type="button"
                  className="action-btn danger"
                  disabled={!isPlayer || state.status !== "playing"}
                  onClick={() => setResignOpen(true)}
                >
                  <Icon name="flag" />
                  Đầu hàng
                </button>
                <button
                  type="button"
                  className="action-btn"
                  onClick={() => setOrientation((o) => (o === "w" ? "b" : "w"))}
                >
                  <Icon name="repeat" />
                  Lật bàn
                </button>
                <button
                  type="button"
                  className="action-btn"
                  aria-pressed={soundOn}
                  aria-label={soundOn ? "Tắt âm thanh" : "Bật âm thanh"}
                  onClick={() => setSoundOn((s) => !s)}
                >
                  <Icon name={soundOn ? "volume-2" : "volume-x"} />
                  Âm thanh
                </button>
              </div>
              {canAbort ? (
                <div className="panel-abort">
                  <button
                    type="button"
                    className="btn btn-quiet-danger btn-small btn-block"
                    onClick={() => setAbortOpen(true)}
                  >
                    Hủy ván
                  </button>
                </div>
              ) : null}
            </>
          ) : null}
        </aside>
      </div>
      <div className="bottom-bar" role="group" aria-label="Thao tác nhanh">
        <button
          type="button"
          className={`action-btn${state.drawOfferBy === myColor ? " is-offered" : ""}`}
          disabled={!isPlayer || state.status !== "playing"}
          onClick={() => emitSimple("offerDraw")}
        >
          <Icon name="handshake" />
          Xin hòa
        </button>
        <button
          type="button"
          className="action-btn danger"
          disabled={!isPlayer || state.status !== "playing"}
          onClick={() => setResignOpen(true)}
        >
          <Icon name="flag" />
          Đầu hàng
        </button>
        <button
          type="button"
          className="action-btn"
          onClick={() => setChatSheetOpen(true)}
        >
          <Icon name="message-square" />
          Chat
        </button>
        <button
          type="button"
          className="action-btn"
          onClick={() => setOrientation((o) => (o === "w" ? "b" : "w"))}
        >
          <Icon name="repeat" />
          Lật bàn
        </button>
        <button
          type="button"
          className="action-btn"
          aria-pressed={soundOn}
          aria-label={soundOn ? "Tắt âm thanh" : "Bật âm thanh"}
          onClick={() => setSoundOn((s) => !s)}
        >
          <Icon name={soundOn ? "volume-2" : "volume-x"} />
          Âm thanh
        </button>
      </div>
      <div className="chat-sheet" role="dialog" aria-label="Chat trong ván">
        <div className="chat-sheet-head">
          <h2>Chat trong ván</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="Đóng chat"
            onClick={() => setChatSheetOpen(false)}
          >
            <Icon name="x" />
          </button>
        </div>
        {chatLog}
        {chatError ? (
          <p
            role="alert"
            style={{ color: "var(--danger-text)", fontSize: 14, margin: "0 16px 8px" }}
          >
            {chatError}
          </p>
        ) : null}
        {chatForm("Nhắn cho đối thủ")}
      </div>
      {resignOpen ? (
        <ConfirmDialog
          title="Đầu hàng"
          message="Bạn có chắc muốn đầu hàng không? Ván đấu sẽ kết thúc ngay."
          confirmLabel="Đầu hàng"
          cancelLabel="Hủy"
          danger
          onConfirm={() => {
            emitSimple("resign");
            setResignOpen(false);
          }}
          onCancel={() => setResignOpen(false)}
        />
      ) : null}
      {abortOpen ? (
        <ConfirmDialog
          title="Hủy ván"
          message="Ván đấu chưa bắt đầu thật sự. Bạn có chắc muốn hủy ván này không?"
          confirmLabel="Hủy ván"
          cancelLabel="Không hủy"
          danger
          onConfirm={() => {
            emitSimple("abort");
            setAbortOpen(false);
          }}
          onCancel={() => setAbortOpen(false)}
        />
      ) : null}
      {drawOfferedByOpponent ? (
        <Dialog
          title="Đối thủ xin hòa"
          dismissable={false}
          onClose={() => emitSimple("respondDraw", { accept: false })}
        >
          <p>Đối thủ xin hòa. Bạn có đồng ý không?</p>
          <div className="dialog-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => emitSimple("respondDraw", { accept: false })}
            >
              Từ chối
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => emitSimple("respondDraw", { accept: true })}
            >
              Đồng ý hòa
            </button>
          </div>
        </Dialog>
      ) : null}
      {rematchOfferedByOpponent ? (
        <Dialog title="Đối thủ muốn đấu lại" onClose={() => undefined}>
          <p>Đối thủ muốn đấu lại một ván mới, đổi màu. Bạn có đồng ý không?</p>
          <div className="dialog-actions">
            <button type="button" className="btn btn-secondary" onClick={() => { void navigate("/"); }}>
              Từ chối
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => emitSimple("acceptRematch")}
            >
              Đồng ý đấu lại
            </button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
