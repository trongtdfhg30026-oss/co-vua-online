import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../components/ui/Icon";
import { ConfirmDialog } from "../components/ui/Dialog";
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from "../components/ui/Status";
import { errorToVi } from "../lib/api";
import { formatDateTimeVi } from "../lib/format";
import {
  deleteRecord,
  deleteSharedRecord,
  downloadRecordPgn,
  getRecordToken,
  listSharedRecords,
  loadRecords,
  removeRecordToken,
  sharedToGameRecord,
  type GameRecord,
  type SharedRecord,
} from "../lib/records";

/** Điểm từng người dạng "1 – 0" (hòa hiện "½ – ½"). */
function pointsText(record: GameRecord): string {
  const fmt = (p: number): string => (p === 0.5 ? "½" : String(p));
  return `${fmt(record.pointsWhite)} – ${fmt(record.pointsBlack)}`;
}

type DeleteTarget =
  | { kind: "local"; record: GameRecord }
  | { kind: "shared"; record: SharedRecord; gameRecord: GameRecord };

export function RecordsListPage(): React.JSX.Element {
  const navigate = useNavigate();
  const [tab, setTab] = useState<"shared" | "local">("shared");
  const [records, setRecords] = useState<GameRecord[]>(() => loadRecords());
  const [sharedRecords, setSharedRecords] = useState<SharedRecord[]>([]);
  const [sharedLoading, setSharedLoading] = useState(true);
  const [sharedError, setSharedError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadShared = useCallback(async () => {
    setSharedLoading(true);
    setSharedError(null);
    const res = await listSharedRecords();
    if (res.ok) {
      setSharedRecords(res.data.records);
      setSharedError(null);
    } else {
      setSharedError(res.error);
    }
    setSharedLoading(false);
  }, []);

  useEffect(() => {
    if (tab === "shared") void loadShared();
  }, [tab, loadShared]);

  const sharedGameRecords = useMemo(
    () => sharedRecords.map((r) => ({ shared: r, game: sharedToGameRecord(r) })),
    [sharedRecords],
  );

  async function handleDelete(): Promise<void> {
    if (!deleteTarget || deleting) return;
    if (deleteTarget.kind === "local") {
      deleteRecord(deleteTarget.record.id);
      setRecords(loadRecords());
      setDeleteTarget(null);
      return;
    }
    const token = getRecordToken(deleteTarget.record.id);
    if (!token) {
      setDeleteTarget(null);
      return;
    }
    setDeleting(true);
    const res = await deleteSharedRecord(deleteTarget.record.id, token);
    setDeleting(false);
    if (res.ok) {
      removeRecordToken(deleteTarget.record.id);
      setSharedRecords((prev) => prev.filter((r) => r.id !== deleteTarget.record.id));
    }
    setDeleteTarget(null);
  }

  function renderRow(
    record: GameRecord,
    showDelete: boolean,
    onDelete: () => void,
  ): React.JSX.Element {
    return (
      <li key={record.id} className="record-row">
        <Link className="record-row-main" to={`/records/${record.id}`}>
          <span className="record-row-players">
            <span className="color-dot white" aria-hidden="true" />
            <span className="record-row-name">{record.whiteName}</span>
            <span className="record-row-vs">–</span>
            <span className="color-dot black" aria-hidden="true" />
            <span className="record-row-name">{record.blackName}</span>
          </span>
          <span className="record-row-meta">
            <span className="record-row-result">{record.result}</span>
            <span className="record-row-points">{pointsText(record)}</span>
            <span className="record-row-date">
              {formatDateTimeVi(record.createdAt)}
            </span>
            {record.tournament ? (
              <span className="record-row-tournament">{record.tournament}</span>
            ) : null}
          </span>
        </Link>
        <span className="record-row-actions">
          <Link
            className="btn btn-secondary btn-small"
            to={`/records/${record.id}`}
          >
            <Icon name="eye" />
            Xem lại
          </Link>
          <Link
            className="btn btn-secondary btn-small"
            to={`/records/${record.id}`}
            state={{ analyze: true }}
          >
            <Icon name="zap" />
            Phân tích
          </Link>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => downloadRecordPgn(record)}
          >
            <Icon name="download" />
            Xuất PGN
          </button>
          {showDelete ? (
            <button
              type="button"
              className="btn btn-quiet-danger btn-small"
              onClick={onDelete}
            >
              <Icon name="trash-2" />
              Xóa
            </button>
          ) : null}
        </span>
      </li>
    );
  }

  const deleteName =
    deleteTarget?.kind === "local"
      ? deleteTarget.record
      : deleteTarget?.gameRecord;
  const deleteDate = deleteName ? formatDateTimeVi(deleteName.createdAt) : "";

  return (
    <div>
      <OfflineBanner />
      <div className="records-wrap">
        <div className="records-head">
          <h1 className="records-title">Biên bản đã lưu</h1>
          <p className="records-sub">
            Biên bản chung lưu trên server để mọi người cùng xem; biên bản
            trên máy này chỉ lưu ở trình duyệt của bạn. Mở biên bản để xem lại
            nước đi, phân tích bằng Stockfish hoặc xuất PGN.
          </p>
        </div>
        <div className="tabs" role="tablist" aria-label="Nơi lưu biên bản">
          <button
            type="button"
            className="tab-btn"
            role="tab"
            aria-selected={tab === "shared"}
            onClick={() => setTab("shared")}
          >
            Chung
          </button>
          <button
            type="button"
            className="tab-btn"
            role="tab"
            aria-selected={tab === "local"}
            onClick={() => setTab("local")}
          >
            Máy này
          </button>
        </div>
        {tab === "shared" ? (
          sharedLoading ? (
            <LoadingState label="Đang tải biên bản chung." />
          ) : sharedError ? (
            <ErrorState
              title="Không tải được biên bản chung"
              message={errorToVi(sharedError)}
              onRetry={() => void loadShared()}
            />
          ) : sharedRecords.length === 0 ? (
            <EmptyState
              title="Chưa có biên bản chung nào"
              message="Đánh một ván tại chỗ rồi bấm Lưu chung ở màn kết thúc để lưu lại tại đây."
              actionLabel="Chơi tại chỗ"
              onAction={() => void navigate("/play")}
            />
          ) : (
            <ul className="records-list">
              {sharedGameRecords.map(({ shared, game }) =>
                renderRow(game, getRecordToken(shared.id) !== null, () =>
                  setDeleteTarget({ kind: "shared", record: shared, gameRecord: game }),
                ),
              )}
            </ul>
          )
        ) : records.length === 0 ? (
          <EmptyState
            title="Chưa có biên bản nào"
            message="Đánh một ván tại chỗ rồi bấm Lưu biên bản ở màn kết thúc để lưu lại tại đây."
            actionLabel="Chơi tại chỗ"
            onAction={() => void navigate("/play")}
          />
        ) : (
          <ul className="records-list">
            {records.map((record) =>
              renderRow(record, true, () =>
                setDeleteTarget({ kind: "local", record }),
              ),
            )}
          </ul>
        )}
      </div>
      {deleteTarget && deleteName ? (
        <ConfirmDialog
          title="Xóa biên bản"
          message={`Xóa biên bản ${deleteName.whiteName} – ${deleteName.blackName} (${deleteDate})? Không khôi phục được.`}
          confirmLabel="Xóa biên bản"
          cancelLabel="Giữ lại"
          danger
          onConfirm={() => void handleDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}
    </div>
  );
}
