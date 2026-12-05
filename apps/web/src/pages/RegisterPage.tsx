import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  errorToVi,
  validateDisplayName,
  validatePassword,
  validateUsername,
} from "../lib/api";
import { useAuth } from "../lib/auth";

export function RegisterPage(): React.JSX.Element {
  const navigate = useNavigate();
  const { register } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function fail(code: string | null, text?: string): void {
    setErrorCode(code);
    setErrorText(text ?? null);
  }

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const displayError = validateDisplayName(displayName);
    if (displayError) {
      fail(displayError);
      return;
    }
    const usernameError = validateUsername(username.trim());
    if (usernameError) {
      fail(usernameError);
      return;
    }
    const passwordError = validatePassword(password);
    if (passwordError) {
      fail(passwordError);
      return;
    }
    if (password !== confirmPassword) {
      fail(null, "Hai mật khẩu không khớp.");
      return;
    }
    setSubmitting(true);
    fail(null);
    const res = await register(username.trim(), password, displayName.trim());
    setSubmitting(false);
    if (!res.ok) {
      fail(res.error ?? "unknown");
      return;
    }
    void navigate("/");
  }

  const shownError =
    errorCode === "network"
      ? null
      : (errorText ?? (errorCode ? errorToVi(errorCode) : null));

  return (
    <div className="auth-wrap">
      <h1 className="auth-title">Đăng ký</h1>
      <p className="auth-sub">Tạo tài khoản để chơi trận tính Elo.</p>
      {errorCode === "network" ? (
        <div className="status-box auth-error" role="alert">
          <h2>Không kết nối được</h2>
          <p>Không kết nối được tới server.</p>
        </div>
      ) : shownError ? (
        <p className="field-error" role="alert">
          {shownError}
        </p>
      ) : null}
      <form className="auth-fields" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field-label" htmlFor="register-display-name">
          Tên hiển thị
        </label>
        <input
          id="register-display-name"
          className="text-input"
          type="text"
          value={displayName}
          autoComplete="nickname"
          onChange={(event) => setDisplayName(event.target.value)}
        />
        <label className="field-label" htmlFor="register-username">
          Tên đăng nhập
        </label>
        <input
          id="register-username"
          className="text-input"
          type="text"
          value={username}
          autoComplete="username"
          onChange={(event) => setUsername(event.target.value)}
        />
        <p className="field-hint">3–20 ký tự, chỉ gồm chữ, số và dấu gạch dưới.</p>
        <label className="field-label" htmlFor="register-password">
          Mật khẩu
        </label>
        <input
          id="register-password"
          className="text-input"
          type="password"
          value={password}
          autoComplete="new-password"
          onChange={(event) => setPassword(event.target.value)}
        />
        <p className="field-hint">Ít nhất 8 ký tự.</p>
        <label className="field-label" htmlFor="register-confirm-password">
          Nhập lại mật khẩu
        </label>
        <input
          id="register-confirm-password"
          className="text-input"
          type="password"
          value={confirmPassword}
          autoComplete="new-password"
          onChange={(event) => setConfirmPassword(event.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary btn-block"
          disabled={submitting}
        >
          {submitting ? "Đang đăng ký..." : "Đăng ký"}
        </button>
      </form>
      <p className="auth-switch">
        Đã có tài khoản? <Link to="/login">Đăng nhập</Link>
      </p>
    </div>
  );
}
