import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { errorToVi, validatePassword, validateUsername } from "../lib/api";
import { useAuth } from "../lib/auth";

export function LoginPage(): React.JSX.Element {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const usernameError = validateUsername(username.trim());
    if (usernameError) {
      setErrorCode(usernameError);
      return;
    }
    const passwordError = validatePassword(password);
    if (passwordError) {
      setErrorCode(passwordError);
      return;
    }
    setSubmitting(true);
    setErrorCode(null);
    const res = await login(username.trim(), password);
    setSubmitting(false);
    if (!res.ok) {
      setErrorCode(res.error ?? "unknown");
      return;
    }
    void navigate("/");
  }

  return (
    <div className="auth-wrap">
      <h1 className="auth-title">Đăng nhập</h1>
      <p className="auth-sub">Đăng nhập để tìm trận tính Elo và xem lịch sử đấu.</p>
      {errorCode === "network" ? (
        <div className="status-box auth-error" role="alert">
          <h2>Không kết nối được</h2>
          <p>Không kết nối được tới server.</p>
        </div>
      ) : errorCode ? (
        <p className="field-error" role="alert">
          {errorToVi(errorCode)}
        </p>
      ) : null}
      <form className="auth-fields" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field-label" htmlFor="login-username">
          Tên đăng nhập
        </label>
        <input
          id="login-username"
          className="text-input"
          type="text"
          value={username}
          autoComplete="username"
          onChange={(event) => setUsername(event.target.value)}
        />
        <label className="field-label" htmlFor="login-password">
          Mật khẩu
        </label>
        <input
          id="login-password"
          className="text-input"
          type="password"
          value={password}
          autoComplete="current-password"
          onChange={(event) => setPassword(event.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary btn-block"
          disabled={submitting}
        >
          {submitting ? "Đang đăng nhập..." : "Đăng nhập"}
        </button>
      </form>
      <p className="auth-switch">
        Chưa có tài khoản? <Link to="/register">Đăng ký</Link>
      </p>
    </div>
  );
}
