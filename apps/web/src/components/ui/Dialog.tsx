import type { ReactNode } from "react";

interface DialogProps {
  title: string;
  children: ReactNode;
  onClose: () => void;
  /**
   * false: bấm nền ngoài/Esc không đóng hộp — dùng cho hộp mà người dùng
   * bắt buộc phải chọn một nút (vd xin hòa: bấm nền vô tình = từ chối im
   * lặng là lỗi). Mặc định true.
   */
  dismissable?: boolean;
}

export function Dialog({ title, children, onClose, dismissable = true }: DialogProps): React.JSX.Element {
  return (
    <div
      className="dialog-backdrop"
      onClick={() => {
        if (dismissable) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && dismissable) onClose();
      }}
      role="presentation"
    >
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger,
  onConfirm,
  onCancel,
}: ConfirmDialogProps): React.JSX.Element {
  return (
    <Dialog title={title} onClose={onCancel}>
      <p>{message}</p>
      <div className="dialog-actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className={danger ? "btn btn-danger-solid" : "btn btn-primary"}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
