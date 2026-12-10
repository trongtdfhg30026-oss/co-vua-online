import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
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
import { capturedPieces, localDateString } from "../lib/format";
import {
  createRecord,
  createSharedRecord,
  displayPlayerName,
  saveRecord,
  type RecordResult,
} from "../lib/records";
import { errorToVi } from "../lib/api";
import { loadSoundEnabled, saveSoundEnabled, soundEngine } from "../lib/sounds";

interface LocalResult {
  title: string;
  detail: string;
}

function colorName(color: Color): string {
  return color === "w" ? "Trắng" : "Đen";
}

/**
 * Kết quả tường minh theo ván (checkmate/hòa) kèm tiêu đề dùng tên kỳ
 * thủ đã nhập. Trả null khi ván chưa kết thúc.
 */
function resultFromStatus(
  status: GameStatus,
  whiteName: string,
  blackName: string,
): { result: LocalResult; score: RecordResult } | null {
  const w = displayPlayerName(whiteName, "w");
  const b = displayPlayerName(blackName, "b");
  if (status.reason === "checkmate") {
    const whiteWon = status.result === "1-0";
    return {
      result: { title: `${whiteWon ? w : b} thắng`, detail: "Chiếu hết." },
      score: whiteWon ? "1-0" : "0-1",
    };
  }
  if (status.reason === "stalemate") {
    return {
      result: { title: "Hòa", detail: "Hết nước đi, vua không bị chiếu." },
      score: "1/2-1/2",
    };
  }
  if (status.reason === "threefold") {
    return {
      result: { title: "Hòa", detail: "Cùng một thế cờ xuất hiện lần thứ 3." },
      score: "1/2-1/2",
    };
  }
  if (status.reason === "fifty-move") {
    return {
      result: { title: "Hòa", detail: "Luật 50 nước, không ăn quân và không đi tốt." },
      score: "1/2-1/2",
    };
  }
  if (status.reason === "insufficient-material") {
    return {
      result: { title: "Hòa", detail: "Không đủ quân để chiếu hết." },
      score: "1/2-1/2",
    };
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
  const [resultScore, setResultScore] = useState<RecordResult | null>(null);
  const [resultHidden, setResultHidden] = useState(false);
  const [whiteName, setWhiteName] = useState("");
  const [blackName, setBlackName] = useState("");
  const [tournament, setTournament] = useState("");
  const [round, setRound] = useState("");
  const [board, setBoard] = useState("");
  const [notes, setNotes] = useState("");
  const [notesOpen, setNotesOpen] = useState(
    () => typeof window === "undefined" || window.innerWidth > 640,
  );
  const [savedRecordId, setSavedRecordId] = useState<string | null>(null);
  const [savedKind, setSavedKind] = useState<"local" | "shared" | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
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
  const whiteDisplay = displayPlayerName(whiteName, "w");
  const blackDisplay = displayPlayerName(blackName, "b");
  const playerDisplay = (color: Color): string =>
    color === "w" ? whiteDisplay : blackDisplay;

  /** Ghi kết quả: tiêu đề + điểm tường minh, dùng chung mọi đường kết thúc. */
  function setEnded(next: LocalResult, score: RecordResult): void {
    setResult(next);
    setResultScore(score);
    setSavedRecordId(null);
    setSavedKind(null);
    setSaving(false);
    setSaveError(null);
  }

  function resetSaveState(): void {
    setSavedRecordId(null);
    setSavedKind(null);
    setSaving(false);
    setSaveError(null);
    setNotes("");
  }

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
          setEnded(
            { title: "Hòa", detail: "Hết giờ, nhưng đối thủ không còn cách nào chiếu hết." },
            "1/2-1/2",
          );
        } else {
          const winner = timeout.winner === "w" ? "w" : "b";
          setEnded(
            {
              title: `${playerDisplay(winner)} thắng`,
              detail: `${playerDisplay(currentTurn)} hết giờ.`,
            },
            winner === "w" ? "1-0" : "0-1",
          );
        }
      }
    }, 100);
    return () => window.clearInterval(timer);
    // Tên kỳ thủ chỉ nhập ở màn setup, không đổi trong ván nên không
    // cần đưa playerDisplay vào deps (tránh reset interval mỗi render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    setResultScore(null);
    setResultHidden(false);
    setDrawOfferFrom(null);
    resetSaveState();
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
    setResultScore(null);
    setResultHidden(false);
    setDrawOfferFrom(null);
    resetSaveState();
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
    const ended = resultFromStatus(newStatus, whiteName, blackName);
    if (ended) {
      setEnded(ended.result, ended.score);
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
    setResultScore(null);
    resetSaveState();
    setVersion((v) => v + 1);
    soundEngine.play("move");
  }

  function handleResign(): void {
    const loser = gameRef.current.turn();
    const winner: Color = loser === "w" ? "b" : "w";
    setEnded(
      {
        title: `${playerDisplay(winner)} thắng`,
        detail: `${playerDisplay(loser)} đầu hàng.`,
      },
      winner === "w" ? "1-0" : "0-1",
    );
    setResignOpen(false);
    soundEngine.play("end");
  }

  function handleAcceptDraw(): void {
    setEnded({ title: "Hòa", detail: "Hai bên đồng ý hòa." }, "1/2-1/2");
    setDrawOfferFrom(null);
    soundEngine.play("end");
  }

  function handleSaveLocalRecord(): void {
    if (!resultScore || savedRecordId || saving) return;
    const record = createRecord({
      whiteName,
      blackName,
      result: resultScore,
      timeControlId,
      sans: game.history(),
      tournament,
      round,
      board,
      notes,
    });
    const res = saveRecord(record);
    if (res.ok) {
      setSavedRecordId(res.value.id);
      setSavedKind("local");
      setSaveError(null);
    } else {
      setSaveError(res.error);
    }
  }

  async function handleSaveSharedRecord(): Promise<void> {
    if (!resultScore || savedRecordId || saving) return;
    setSaving(true);
    setSaveError(null);
    const res = await createSharedRecord({
      whiteName,
      blackName,
      event: tournament,
      round,
      board,
      result: resultScore,
      moves: game.history(),
      timeControlId,
      gameDate: localDateString(new Date()),
      notes,
    });
    setSaving(false);
    if (res.ok) {
      setSavedRecordId(res.data.record.id);
      setSavedKind("shared");
      setSaveError(null);
    } else {
      setSaveError(errorToVi(res.error));
    }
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
          <ClockPanel
            label={playerDisplay(oppColor)}
            ms={clocks[oppColor]}
            active={started && !result && turn === oppColor}
            color={oppColor}
            captured={{ pieces: oppCaptured, score: oppScore }}
            capturedLabel={`Quân ${colorName(oppColor)} đã ăn`}
            side="opp"
          />
          <Chessboard
            game={game}
            orientation={orientation}
            interactive={started && !result}
            lastMove={lastMove}
            onMove={handleMove}
          />
          <ClockPanel
            label={playerDisplay(orientation)}
            ms={clocks[orientation]}
            active={started && !result && turn === orientation}
            color={orientation}
            captured={{ pieces: ownCaptured, score: ownScore }}
            capturedLabel={`Quân ${colorName(orientation)} đã ăn`}
            side="own"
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
                <div className="setup-names">
                  <div>
                    <label className="field-label" htmlFor="white-name">
                      Tên kỳ thủ Trắng
                    </label>
                    <input
                      id="white-name"
                      type="text"
                      className="text-input"
                      value={whiteName}
                      maxLength={40}
                      placeholder="Trắng"
                      autoComplete="off"
                      onChange={(event) => setWhiteName(event.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="black-name">
                      Tên kỳ thủ Đen
                    </label>
                    <input
                      id="black-name"
                      type="text"
                      className="text-input"
                      value={blackName}
                      maxLength={40}
                      placeholder="Đen"
                      autoComplete="off"
                      onChange={(event) => setBlackName(event.target.value)}
                    />
                  </div>
                </div>
                <div className="setup-meta">
                  <div className="setup-meta-wide">
                    <label className="field-label" htmlFor="tournament-name">
                      Tên giải
                    </label>
                    <input
                      id="tournament-name"
                      type="text"
                      className="text-input"
                      value={tournament}
                      maxLength={60}
                      placeholder="Tùy chọn"
                      autoComplete="off"
                      onChange={(event) => setTournament(event.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="round-name">
                      Vòng
                    </label>
                    <input
                      id="round-name"
                      type="text"
                      className="text-input"
                      value={round}
                      maxLength={20}
                      placeholder="Tùy chọn"
                      autoComplete="off"
                      onChange={(event) => setRound(event.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="board-no">
                      Bàn số
                    </label>
                    <input
                      id="board-no"
                      type="text"
                      className="text-input"
                      value={board}
                      maxLength={10}
                      placeholder="Tùy chọn"
                      autoComplete="off"
                      onChange={(event) => setBoard(event.target.value)}
                    />
                  </div>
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
                Kết quả: {resultScore ?? "—"} · {whiteDisplay} {resultScore === "1-0" ? "1" : resultScore === "0-1" ? "0" : "½"} – {resultScore === "1-0" ? "0" : resultScore === "0-1" ? "1" : "½"} {blackDisplay}
                {!notesOpen ? (
                  <button
                    type="button"
                    className="record-notes-toggle"
                    onClick={() => setNotesOpen(true)}
                  >
                    Thêm ghi chú
                  </button>
                ) : null}
              </div>
              <div className="result-moves">
                <MoveList moves={moves} />
              </div>
              <div
                className={`result-save${notesOpen || savedRecordId || saveError ? "" : " is-collapsed"}`}
              >
                {notesOpen ? (
                  <>
                    <label className="field-label" htmlFor="record-notes">
                      Ghi chú
                    </label>
                    <textarea
                      id="record-notes"
                      className="record-notes"
                      rows={3}
                      value={notes}
                      maxLength={500}
                      placeholder="Ghi chú về ván đấu (không bắt buộc)"
                      disabled={savedRecordId !== null}
                      onChange={(event) => setNotes(event.target.value)}
                    />
                  </>
                ) : null}
                {savedRecordId ? (
                  <p className="record-saved" role="status">
                    <Icon name="save" />
                    {savedKind === "shared"
                      ? "Đã lưu biên bản chung."
                      : "Đã lưu biên bản trên máy này."}{" "}
                    <Link to={`/records/${savedRecordId}`}>Xem biên bản</Link>
                  </p>
                ) : null}
                {saveError ? (
                  <p className="record-error" role="alert">
                    Không lưu được biên bản: {saveError}
                  </p>
                ) : null}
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
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={savedRecordId !== null || saving || resultScore === null}
                  onClick={() => void handleSaveSharedRecord()}
                >
                  <Icon name="save" />
                  {saving ? "Đang lưu…" : "Lưu chung"}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={savedRecordId !== null || saving || resultScore === null}
                  onClick={handleSaveLocalRecord}
                >
                  <Icon name="save" />
                  {savedKind === "local" ? "Đã lưu trên máy này" : "Lưu trên máy này"}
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
          message={`${playerDisplay(turn)} đang đến lượt. Bạn có chắc muốn đầu hàng không?`}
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
            {playerDisplay(drawOfferFrom)} xin hòa. {playerDisplay(drawOfferFrom === "w" ? "b" : "w")} có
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
