import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../components/ui/Icon";
import { ConfirmDialog } from "../components/ui/Dialog";
import { EmptyState, OfflineBanner } from "../components/ui/Status";
import { formatDateTimeVi } from "../lib/format";
import {
  deleteRecord,
  downloadRecordPgn,
  loadRecords,
  type GameRecord,
} from "../lib/records";

/** Điểm từng người dạng "1 – 0" (hòa hiện "½ – ½"). */
function pointsText(record: GameRecord): string {
  const fmt = (p: number): string => (p === 0.5 ? "½" : String(p));
  return `${fmt(record.pointsWhite)} – ${fmt(record.pointsBlack)}`;
}

export function RecordsListPage(): React.JSX.Element {
  const navigate = useNavigate();
  const [records, setRecords] = useState<GameRecord[]>(() => loadRecords());
  const [deleteTarget, setDeleteTarget] = useState<GameRecord | null>(null);

  function handleDelete(): void {
    if (!deleteTarget) return;
    deleteRecord(deleteTarget.id);
    setRecords(loadRecords());
    setDeleteTarget(null);
  }

  return (
    <div>
      <OfflineBanner />
      <div className="records-wrap">
        <div className="records-head">
          <h1 className="records-title">Biên bản đã lưu</h1>
          <p className="records-sub">
            Các ván đánh tại chỗ đã lưu trên máy này. Mở biên bản để xem lại
            nước đi, phân tích bằng Stockfish hoặc xuất PGN.
          </p>
        </div>
        {records.length === 0 ? (
          <EmptyState
            title="Chưa có biên bản nào"
            message="Đánh một ván tại chỗ rồi bấm Lưu biên bản ở màn kết thúc để lưu lại tại đây."
            actionLabel="Chơi tại chỗ"
            onAction={() => void navigate("/play")}
          />
        ) : (
          <ul className="records-list">
            {records.map((record) => (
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
                  <button
                    type="button"
                    className="btn btn-quiet-danger btn-small"
                    onClick={() => setDeleteTarget(record)}
                  >
                    <Icon name="trash-2" />
                    Xóa
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {deleteTarget ? (
        <ConfirmDialog
          title="Xóa biên bản"
          message={`Xóa biên bản ${deleteTarget.whiteName} – ${deleteTarget.blackName} (${formatDateTimeVi(deleteTarget.createdAt)})? Không khôi phục được.`}
          confirmLabel="Xóa biên bản"
          cancelLabel="Giữ lại"
          danger
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}
    </div>
  );
}
