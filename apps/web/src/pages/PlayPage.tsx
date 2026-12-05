import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChessGame,
  TIME_CONTROLS,
  decideTimeoutResult,
  getTimeControl,
} from "@co-vua/shared";
import type { Color, GameStatus } from "@co-vua/shared";
import { Chessboard } from "../components/board/Chessboard";
import { ClockPanel } from "../components/game/GamePanels";
import { MoveList } from "../components/game/MoveList";
import { ConfirmDialog, Dialog } from "../components/ui/Dialog";
import { Icon } from "../components/ui/Icon";
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from "../components/ui/Status";
import { LocalClock } from "../lib/clock";
import type { ClockState } from "../lib/clock";
import { capturedPieces } from "../lib/format";
import { loadSoundEnabled, saveSoundEnabled, soundEngine } from "../lib/sounds";

interface LocalResult {
  title: string;
  detail: string;
}

function colorName(color: Color): string {
  return color === "w" ? "Trắng" : "Đen";
}

function resultFromStatus(status: GameStatus): LocalResult | null {
  if (status.reason === "checkmate") {
    const winner = status.result === "1-0" ? "Trắng" : "Đen";
    return { title: `${winner} thắng`, detail: "Chiếu hết." };
  }
  if (status.reason === "stalemate") {
    return { title: "Hòa", detail: "Hết nước đi, vua không bị chiếu." };
  }
  if (status.reason === "threefold") {
    return { title: "Hòa", detail: "Cùng một thế cờ xuất hiện lần thứ 3." };
  }
  if (status.reason === "fifty-move") {
    return { title: "Hòa", detail: "Luật 50 nước, không ăn quân và không đi tốt." };
  }
  if (status.reason === "insufficient-material") {
    return { title: "Hòa", detail: "Không đủ quân để chiếu hết." };
  }
  return null;
}

export function PlayPage(): React.JSX.Element {
  const navigate = useNavigate();
  const gameRef = useRef<ChessGame>(new ChessGame());
  const [version, setVersion] = useState(0);
  const [orientation, setOrientation] = useState<Color>("w");
  const [timeControlId, setTimeControlId] = useState("10+0");
  const [started, setStarted] = useState(false);
  const [clocks, setClocks] = useState<ClockState>({ w: 600000, b: 600000 });
  const clockRef = useRef<LocalClock | null>(null);
  const clockHistoryRef = useRef<ClockState[]>([{ w: 600000, b: 600000 }]);
  const [result, setResult] = useState<LocalResult | null>(null);
  const [resultHidden, setResultHidden] = useState(false);
  const [resignOpen, setResignOpen] = useState(false);
  const [abortOpen, setAbortOpen] = useState(false);
  const [drawOfferFrom, setDrawOfferFrom] = useState<Color | null>(null);
  const [soundOn, setSoundOn] = useState(loadSoundEnabled());
  const [fontStatus, setFontStatus] = useState<"loading" | "ready" | "error">("loading");
  const [fontAttempt, setFontAttempt] = useState(0);

  const game = gameRef.current;
  const status = game.status();
  const turn = game.turn();
  const captured = capturedPieces(game);
  const moves = game.historyVerbose();

  useEffect(() => {
    soundEngine.enabled = soundOn;
    saveSoundEnabled(soundOn);
  }, [soundOn]);

  useEffect(() => {
    let cancelled = false;
    setFontStatus("loading");
    const fonts = document.fonts;
    if (!fonts) {
      setFontStatus("ready");
      return;
    }
    fonts
      .load('16px "Be Vietnam Pro"')
      .then(() => {
        if (!cancelled) setFontStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setFontStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [fontAttempt]);

  useEffect(() => {
    if (!started || result) return;
    const timer = window.setInterval(() => {
      const clock = clockRef.current;
      if (!clock) return;
      const currentTurn = gameRef.current.turn();
      const next = clock.tick(Date.now());
      setClocks(next);
      if (next[currentTurn] <= 0) {
        const timeout = decideTimeoutResult(gameRef.current.fen(), currentTurn);
        soundEngine.play("timeout");
        if (timeout.outcome === "draw") {
          setResult({ title: "Hòa", detail: "Hết giờ, nhưng đối thủ không còn cách nào chiếu hết." });
        } else {
          const winner = timeout.winner === "w" ? "Trắng" : "Đen";
          setResult({
            title: `${winner} thắng`,
            detail: `${colorName(currentTurn)} hết giờ.`,
          });
        }
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [started, result, version]);

  function setClocksBoth(next: ClockState): void {
    setClocks(next);
  }

  function startGame(): void {
    const tc = getTimeControl(timeControlId);
    const initial = tc.baseMinutes * 60000;
    const fresh: ClockState = { w: initial, b: initial };
    gameRef.current = new ChessGame();
    const clock = new LocalClock(initial, tc.incrementSeconds * 1000);
    clock.start(Date.now());
    clockRef.current = clock;
    clockHistoryRef.current = [fresh];
    setClocksBoth(fresh);
    setResult(null);
    setResultHidden(false);
    setDrawOfferFrom(null);
    setStarted(true);
    setVersion((v) => v + 1);
    soundEngine.play("start");
  }

  function resetToSetup(): void {
    const tc = getTimeControl(timeControlId);
    const initial = tc.baseMinutes * 60000;
    const fresh: ClockState = { w: initial, b: initial };
    gameRef.current = new ChessGame();
    clockRef.current = null;
    clockHistoryRef.current = [fresh];
    setClocksBoth(fresh);
    setResult(null);
    setResultHidden(false);
    setDrawOfferFrom(null);
    setStarted(false);
    setVersion((v) => v + 1);
  }

  function handleMove(from: string, to: string, promotion?: "q" | "r" | "b" | "n"): boolean {
    if (!started || result) return false;
    const mover = gameRef.current.turn();
    const moveArg: { from: string; to: string; promotion?: "q" | "r" | "b" | "n" } = {
      from,
      to,
    };
    if (promotion !== undefined) moveArg.promotion = promotion;
    const moved = gameRef.current.move(moveArg);
    if (!moved) return false;
    const clock = clockRef.current;
    const next = clock ? clock.applyMove(mover, Date.now()) : clocks;
    clockHistoryRef.current.push(next);
    setClocksBoth(next);
    const newStatus = gameRef.current.status();
    if (newStatus.checkmate) soundEngine.play("end");
    else if (newStatus.inCheck) soundEngine.play("check");
    else if (moved.captured) soundEngine.play("capture");
    else soundEngine.play("move");
    const ended = resultFromStatus(newStatus);
    if (ended) {
      setResult(ended);
    }
    setVersion((v) => v + 1);
    return true;
  }

  function handleUndo(): void {
    if (gameRef.current.ply() === 0) return;
    gameRef.current.undo();
    clockHistoryRef.current.pop();
    const restored =
      clockHistoryRef.current[clockHistoryRef.current.length - 1] ?? clocks;
    const clock = clockRef.current;
    const next = clock
      ? clock.restore(restored, gameRef.current.turn(), Date.now())
      : restored;
    setClocksBoth(next);
    setResult(null);
    setVersion((v) => v + 1);
    soundEngine.play("move");
  }

  function handleResign(): void {
    const loser = gameRef.current.turn();
    const winner: Color = loser === "w" ? "b" : "w";
    setResult({
      title: `${colorName(winner)} thắng`,
      detail: `${colorName(loser)} đầu hàng.`,
    });
    setResignOpen(false);
    soundEngine.play("end");
  }

  function handleAcceptDraw(): void {
    setResult({ title: "Hòa", detail: "Hai bên đồng ý hòa." });
    setDrawOfferFrom(null);
    soundEngine.play("end");
  }

  const lastMoveVerbose = moves[moves.length - 1];
  const lastMove =
    lastMoveVerbose !== undefined
      ? { from: lastMoveVerbose.from, to: lastMoveVerbose.to }
      : null;

  const oppColor: Color = orientation === "w" ? "b" : "w";
  const oppCaptured =
    orientation === "w" ? captured.capturedByBlack : captured.capturedByWhite;
  const oppScore =
    orientation === "w" ? -captured.materialDiffWhite : captured.materialDiffWhite;
  const ownCaptured =
    orientation === "w" ? captured.capturedByWhite : captured.capturedByBlack;
  const ownScore =
    orientation === "w" ? captured.materialDiffWhite : -captured.materialDiffWhite;
  const canAbort = started && !result && game.ply() < 2;
  const showResult = result !== null && !resultHidden;

  return (
    <div>
      <OfflineBanner />
      {fontStatus === "loading" ? <LoadingState label="Đang tải phông chữ Be Vietnam Pro." /> : null}
      {fontStatus === "error" ? (
        <ErrorState
          title="Không tải được phông chữ"
          message="Phông chữ Be Vietnam Pro tải lỗi. Bạn vẫn chơi được, chữ sẽ dùng phông dự phòng. Bấm thử lại để tải lại phông."
          onRetry={() => setFontAttempt((n) => n + 1)}
        />
      ) : null}
      <div className="play-layout">
        <section className="play-board-col" aria-label="Bàn cờ và đồng hồ">
          <Chessboard
            game={game}
            orientation={orientation}
            interactive={started && !result}
            lastMove={lastMove}
            onMove={handleMove}
          />
          <p className="turn-line">
            Lượt đi: {status.gameOver ? "Ván đã kết thúc" : colorName(turn)}
            {status.inCheck && !status.gameOver ? " đang bị chiếu" : ""}
            {started ? "" : " - Bấm bắt đầu ván để chơi."}
          </p>
        </section>
        <aside className="play-side panel" aria-label="Thông tin ván đấu">
          {!started ? (
            <div className="side-stack">
              <div className="play-card">
                <EmptyState
                  title="Chưa có ván đấu"
                  message="Chọn thể thức rồi bấm bắt đầu ván để chơi hai người trên cùng máy."
                />
                <label className="field-label" htmlFor="time-control">
                  Thể thức
                </label>
                <div className="chip-row" id="time-control">
                  {TIME_CONTROLS.map((tc) => (
                    <button
                      key={tc.id}
                      type="button"
                      className="chip"
                      aria-pressed={timeControlId === tc.id}
                      onClick={() => setTimeControlId(tc.id)}
                    >
                      {tc.label}
                    </button>
                  ))}
                </div>
                <div style={{ marginTop: 16 }}>
                  <button type="button" className="btn btn-primary btn-block" onClick={startGame}>
                    Bắt đầu ván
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
                {result.title.includes("Trắng thắng")
                  ? "1-0"
                  : result.title.includes("Đen thắng")
                    ? "0-1"
                    : "1/2-1/2"}
              </div>
              <div className="result-moves">
                <MoveList moves={moves} />
              </div>
              <div className="result-actions">
                <button type="button" className="btn btn-primary" onClick={startGame}>
                  Ván mới
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={game.ply() === 0}
                  onClick={() => {
                    void navigate("/analysis", {
                      state: {
                        sans: game.history(),
                        pgn: game.pgn(),
                        title: "Phân tích ván tại chỗ",
                      },
                    });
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
          {started && !showResult ? (
            <>
              <ClockPanel
                label={colorName(oppColor)}
                ms={clocks[oppColor]}
                active={!result && turn === oppColor}
                color={oppColor}
                captured={{ pieces: oppCaptured, score: oppScore }}
                capturedLabel={`Quân ${colorName(oppColor)} đã ăn`}
                side="opp"
              />
              <div className="panel-divider" />
              <div className="tabs" role="tablist" aria-label="Thông tin ván đấu">
                <button type="button" className="tab-btn" role="tab" aria-selected="true">
                  Nước đi
                </button>
              </div>
              <div className="moves-title">Nước đi</div>
              <div className="tab-panel">
                <MoveList moves={moves} />
              </div>
              <div className="panel-divider" />
              <div className="panel-actions" role="group" aria-label="Điều khiển ván đấu">
                <button
                  type="button"
                  className={`action-btn${drawOfferFrom !== null ? " is-offered" : ""}`}
                  disabled={result !== null}
                  aria-pressed={drawOfferFrom !== null}
                  onClick={() => setDrawOfferFrom(turn)}
                >
                  <Icon name="handshake" />
                  Xin hòa
                </button>
                <button
                  type="button"
                  className="action-btn danger"
                  disabled={result !== null}
                  onClick={() => setResignOpen(true)}
                >
                  <Icon name="flag" />
                  Đầu hàng
                </button>
                <button
                  type="button"
                  className="action-btn"
                  disabled={game.ply() === 0}
                  onClick={handleUndo}
                >
                  <Icon name="refresh-ccw" />
                  Hoàn tác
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
              <ClockPanel
                label={colorName(orientation)}
                ms={clocks[orientation]}
                active={!result && turn === orientation}
                color={orientation}
                captured={{ pieces: ownCaptured, score: ownScore }}
                capturedLabel={`Quân ${colorName(orientation)} đã ăn`}
                side="own"
              />
            </>
          ) : null}
        </aside>
      </div>
      <div className="bottom-bar" role="group" aria-label="Thao tác nhanh">
        <button
          type="button"
          className={`action-btn${drawOfferFrom !== null ? " is-offered" : ""}`}
          disabled={!started || result !== null}
          onClick={() => setDrawOfferFrom(turn)}
        >
          <Icon name="handshake" />
          Xin hòa
        </button>
        <button
          type="button"
          className="action-btn danger"
          disabled={!started || result !== null}
          onClick={() => setResignOpen(true)}
        >
          <Icon name="flag" />
          Đầu hàng
        </button>
        <button
          type="button"
          className="action-btn"
          disabled={game.ply() === 0}
          onClick={handleUndo}
        >
          <Icon name="refresh-ccw" />
          Hoàn tác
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
      {resignOpen ? (
        <ConfirmDialog
          title="Đầu hàng"
          message={`${colorName(turn)} đang đến lượt. Bạn có chắc muốn đầu hàng không?`}
          confirmLabel="Đầu hàng"
          cancelLabel="Hủy"
          danger
          onConfirm={handleResign}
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
            setAbortOpen(false);
            resetToSetup();
          }}
          onCancel={() => setAbortOpen(false)}
        />
      ) : null}
      {drawOfferFrom ? (
        <Dialog title="Xin hòa" onClose={() => setDrawOfferFrom(null)}>
          <p>
            {colorName(drawOfferFrom)} xin hòa. {colorName(drawOfferFrom === "w" ? "b" : "w")} có
            đồng ý không?
          </p>
          <div className="dialog-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDrawOfferFrom(null)}
            >
              Từ chối
            </button>
            <button type="button" className="btn btn-primary" onClick={handleAcceptDraw}>
              Đồng ý hòa
            </button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
