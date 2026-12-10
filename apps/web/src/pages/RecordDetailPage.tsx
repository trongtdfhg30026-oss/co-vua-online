import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ChessGame, PRIMARY_LABEL_VI, getTimeControl } from "@co-vua/shared";
import type { GameAnalysis } from "@co-vua/shared";
import { AnalysisView } from "../components/analysis/AnalysisView";
import { Chessboard } from "../components/board/Chessboard";
import { MoveList } from "../components/game/MoveList";
import { ConfirmDialog } from "../components/ui/Dialog";
import { Icon } from "../components/ui/Icon";
import { ErrorState, LoadingState } from "../components/ui/Status";
import { formatDateTimeVi } from "../lib/format";
import {
  SUMMARY_LABEL_ORDER,
  deleteRecord,
  deleteSharedRecord,
  downloadRecordPgn,
  findRecord,
  getRecordToken,
  getSharedRecord,
  removeRecordToken,
  sharedToGameRecord,
  summaryFromAnalysis,
  updateRecord,
  updateSharedNotes,
  updateSharedSummary,
  type GameRecord,
} from "../lib/records";

interface LocationState {
  analyze?: boolean;
}

function pointsText(record: GameRecord): string {
  const fmt = (p: number): string => (p === 0.5 ? "½" : String(p));
  return `${fmt(record.pointsWhite)} – ${fmt(record.pointsBlack)}`;
}

function pointText(p: number): string {
  return p === 0.5 ? "½" : String(p);
}

export function RecordDetailPage(): React.JSX.Element {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [record, setRecord] = useState<GameRecord | null>(null);
  const [isShared, setIsShared] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [ply, setPly] = useState(0);
  const [notes, setNotes] = useState("");
  const [notesSaved, setNotesSaved] = useState(false);
  const [analyzing, setAnalyzing] = useState<boolean>(
    () => Boolean((location.state as LocationState | null)?.analyze),
  );
  const [deleteOpen, setDeleteOpen] = useState(false);

  // Ưu tiên biên bản trên máy này; không có thì thử biên bản chung
  // trên server (mới nhất từ PlayPage "Lưu chung").
  useEffect(() => {
    let cancelled = false;
    const found = findRecord(id);
    if (found) {
      setRecord(found);
      setIsShared(false);
      setNotes(found.notes);
      setPly(found.sans.length);
      setNotesSaved(false);
      setLoaded(true);
      return;
    }
    setLoaded(false);
    void getSharedRecord(id).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        const gameRecord = sharedToGameRecord(res.data.record);
        setRecord(gameRecord);
        setIsShared(true);
        setNotes(gameRecord.notes);
        setPly(gameRecord.sans.length);
      } else {
        setRecord(null);
        setIsShared(false);
      }
      setNotesSaved(false);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const fullGame = useMemo(() => {
    if (!record) return null;
    try {
      return ChessGame.fromMoves(record.sans);
    } catch {
      return null;
    }
  }, [record]);

  const shownGame = useMemo(() => {
    if (!record) return new ChessGame();
    try {
      return ChessGame.fromMoves(record.sans.slice(0, ply));
    } catch {
      return new ChessGame();
    }
  }, [record, ply]);

  const shownMoves = useMemo(
    () => (fullGame ? fullGame.historyVerbose().slice(0, ply) : []),
    [fullGame, ply],
  );
  const lastVerbose = shownMoves[shownMoves.length - 1];
  const lastMove =
    lastVerbose !== undefined
      ? { from: lastVerbose.from, to: lastVerbose.to }
      : null;

  /** Biên bản trên máy này sửa/xóa tự do; biên bản chung chỉ trình
      duyệt đã lưu (giữ delete token) mới sửa ghi chú / xóa được. */
  const hasToken = !isShared || getRecordToken(id) !== null;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (!record || analyzing) return;
      const total = record.sans.length;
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
  }, [record, analyzing]);

  if (!loaded) {
    return <LoadingState label="Đang tải biên bản." />;
  }

  if (!record) {
    return (
      <ErrorState
        title="Không tìm thấy biên bản"
        message="Biên bản này không còn trên máy này (có thể đã bị xóa)."
        onRetry={() => void navigate("/records")}
      />
    );
  }

  const total = record.sans.length;
  const timeControl = (() => {
    try {
      return getTimeControl(record.timeControlId);
    } catch {
      return null;
    }
  })();
  const metaParts: string[] = [];
  if (record.tournament) metaParts.push(record.tournament);
  if (record.round) metaParts.push(`Vòng ${record.round}`);
  if (record.board) metaParts.push(`Bàn ${record.board}`);
  const summary = record.analysisSummary ?? null;

  async function handleAnalysisDone(analysis: GameAnalysis): Promise<void> {
    if (!record) return;
    const summary = summaryFromAnalysis(analysis);
    if (isShared) {
      const res = await updateSharedSummary(record.id, summary);
      if (res.ok) setRecord(sharedToGameRecord(res.data.record));
      return;
    }
    const res = updateRecord(record.id, {
      analysisSummary: summary,
    });
    if (res.ok) setRecord(res.value);
  }

  async function handleSaveNotes(): Promise<void> {
    if (!record) return;
    if (isShared) {
      const token = getRecordToken(record.id);
      if (!token) return;
      const res = await updateSharedNotes(record.id, notes, token);
      if (res.ok) {
        setRecord(sharedToGameRecord(res.data.record));
        setNotesSaved(true);
      }
      return;
    }
    const res = updateRecord(record.id, { notes });
    if (res.ok) {
      setRecord(res.value);
      setNotesSaved(true);
    }
  }

  async function handleDelete(): Promise<void> {
    if (!record) return;
    if (isShared) {
      const token = getRecordToken(record.id);
      if (!token) return;
      const res = await deleteSharedRecord(record.id, token);
      if (res.ok) removeRecordToken(record.id);
      void navigate("/records");
      return;
    }
    deleteRecord(record.id);
    void navigate("/records");
  }

  // Chế độ phân tích: thay toàn bộ trang biên bản bằng trang phân tích
  // (giữ route /records/:id), bấm quay lại để về xem biên bản.
  if (analyzing) {
    return (
      <AnalysisView
        key={`${record.id}:${record.sans.join(" ")}`}
        sans={record.sans}
        pgn={record.pgn}
        heading="Phân tích biên bản"
        subheading={`${record.whiteName} – ${record.blackName}`}
        autoStart
        onBack={() => setAnalyzing(false)}
        whitePlayer={{ name: record.whiteName }}
        blackPlayer={{ name: record.blackName }}
        onAnalysisDone={(analysis) => void handleAnalysisDone(analysis)}
      />
    );
  }

  return (
    <div className="play-layout review-layout">
      <section className="play-board-col" aria-label="Bàn cờ xem lại biên bản">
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
          {record.result === "1/2-1/2"
            ? "Hòa"
            : `${record.result === "1-0" ? record.whiteName : record.blackName} thắng`}
          {` · ${record.result}`}
        </p>
      </section>
      <aside className="play-side review-side record-side" aria-label="Thông tin biên bản">
        <div className="review-players">
          <div className="review-player">
            <span className="color-dot white" aria-hidden="true" />
            <span className="review-player-name">{record.whiteName}</span>
            <span className="review-player-rating">{pointText(record.pointsWhite)}</span>
          </div>
          <div className="review-player">
            <span className="color-dot black" aria-hidden="true" />
            <span className="review-player-name">{record.blackName}</span>
            <span className="review-player-rating">{pointText(record.pointsBlack)}</span>
          </div>
        </div>
        <div className="review-meta">
          <p>
            Kết quả: {record.result} · Điểm: {pointsText(record)}
          </p>
          {metaParts.length > 0 ? <p>{metaParts.join(" · ")}</p> : null}
          <p>
            {timeControl ? timeControl.label : record.timeControlId} ·{" "}
            {formatDateTimeVi(record.createdAt)}
          </p>
        </div>
        <div className="review-moves">
          <div className="moves-title review-moves-title">Nước đi</div>
          <MoveList moves={shownMoves} />
        </div>
        <div className="record-notes-box">
          <label className="field-label" htmlFor="record-detail-notes">
            Ghi chú
          </label>
          <textarea
            id="record-detail-notes"
            className="record-notes"
            rows={3}
            value={notes}
            maxLength={500}
            placeholder="Ghi chú về ván đấu (không bắt buộc)"
            disabled={isShared && !hasToken}
            onChange={(event) => {
              setNotes(event.target.value);
              setNotesSaved(false);
            }}
          />
          <div className="record-notes-actions">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              disabled={isShared && !hasToken}
              onClick={() => void handleSaveNotes()}
            >
              <Icon name="save" />
              Lưu ghi chú
            </button>
            {notesSaved ? (
              <span className="record-saved-inline" role="status">
                Đã lưu
              </span>
            ) : null}
          </div>
          {isShared && !hasToken ? (
            <p className="record-analysis-empty">
              Chỉ trình duyệt đã lưu biên bản này mới sửa được ghi chú.
            </p>
          ) : null}
        </div>
        <div className="record-analysis">
          {summary ? (
            <>
              <h3 className="record-section-title">Tóm tắt phân tích</h3>
              <div className="record-accuracy">
                <div className="record-accuracy-cell">
                  <span className="record-accuracy-name">{record.whiteName}</span>
                  <span className="record-accuracy-value">
                    {summary.whiteAccuracy.toFixed(1)}%
                  </span>
                </div>
                <div className="record-accuracy-cell">
                  <span className="record-accuracy-name">{record.blackName}</span>
                  <span className="record-accuracy-value">
                    {summary.blackAccuracy.toFixed(1)}%
                  </span>
                </div>
              </div>
              <table className="record-counts">
                <tbody>
                  {SUMMARY_LABEL_ORDER.map((label) => (
                    <tr key={label}>
                      <th scope="row">{PRIMARY_LABEL_VI[label]}</th>
                      <td>{summary.counts[label] ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="record-summary-meta">
                {summary.engineVersion} · sâu {summary.depth} · phân tích{" "}
                {formatDateTimeVi(summary.analyzedAt)}
              </p>
              <div className="record-analysis-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  onClick={() => setAnalyzing(true)}
                >
                  <Icon name="zap" />
                  Xem phân tích đầy đủ
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => setAnalyzing(true)}
                >
                  <Icon name="refresh-ccw" />
                  Phân tích lại
                </button>
              </div>
            </>
          ) : (
            <>
              <h3 className="record-section-title">Phân tích</h3>
              <p className="record-analysis-empty">
                Chưa phân tích ván này. Stockfish chạy ngay trên trình duyệt của bạn.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-block"
                disabled={total === 0}
                onClick={() => setAnalyzing(true)}
              >
                <Icon name="zap" />
                Phân tích ván đấu
              </button>
            </>
          )}
        </div>
        <div className="record-actions">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => downloadRecordPgn(record)}
          >
            <Icon name="download" />
            Xuất PGN
          </button>
          {hasToken ? (
            <button
              type="button"
              className="btn btn-quiet-danger btn-small"
              onClick={() => setDeleteOpen(true)}
            >
              <Icon name="trash-2" />
              Xóa biên bản
            </button>
          ) : null}
          <Link className="btn btn-secondary btn-small" to="/records">
            <Icon name="chevron-left" />
            Tất cả biên bản
          </Link>
        </div>
      </aside>
      {deleteOpen ? (
        <ConfirmDialog
          title="Xóa biên bản"
          message={`Xóa biên bản ${record.whiteName} – ${record.blackName} (${formatDateTimeVi(record.createdAt)})? Không khôi phục được.`}
          confirmLabel="Xóa biên bản"
          cancelLabel="Giữ lại"
          danger
          onConfirm={() => void handleDelete()}
          onCancel={() => setDeleteOpen(false)}
        />
      ) : null}
    </div>
  );
}
