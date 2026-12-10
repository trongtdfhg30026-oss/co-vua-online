import { useEffect, useState } from "react";
import { Link, Route, BrowserRouter, Routes } from "react-router-dom";
import bk from "./assets/pieces/bk.svg";
import { Icon } from "./components/ui/Icon";
import { AuthProvider, useAuth } from "./lib/auth";
import { AnalysisPage } from "./pages/AnalysisPage";
import { GameReviewPage } from "./pages/GameReviewPage";
import { HistoryPage } from "./pages/HistoryPage";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { OnlineGamePage } from "./pages/OnlineGamePage";
import { PlayPage } from "./pages/PlayPage";
import { ProfilePage } from "./pages/ProfilePage";
import { RecordDetailPage } from "./pages/RecordDetailPage";
import { RecordsListPage } from "./pages/RecordsListPage";
import { RegisterPage } from "./pages/RegisterPage";

type Theme = "light" | "dark";

const THEME_KEY = "co-vua-theme";

function loadTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Bỏ qua khi trình duyệt chặn localStorage.
  }
  return "dark";
}

function HeaderAuth(): React.JSX.Element {
  const { user, logout } = useAuth();
  if (!user) {
    return (
      <Link className="header-link" to="/login">
        <Icon name="log-in" />
        Đăng nhập
      </Link>
    );
  }
  return (
    <>
      <Link
        className="header-link header-user"
        to={`/profile/${user.username}`}
        aria-label={`Hồ sơ của ${user.username}`}
      >
        <Icon name="user" />
        {user.username}
      </Link>
      <Link
        className="icon-btn"
        to="/history"
        aria-label="Lịch sử đấu"
        title="Lịch sử đấu"
      >
        <Icon name="history" />
      </Link>
      <button
        type="button"
        className="icon-btn"
        aria-label="Đăng xuất"
        title="Đăng xuất"
        onClick={() => void logout()}
      >
        <Icon name="log-out" />
      </button>
    </>
  );
}

function AppShell(): React.JSX.Element {
  const [theme, setTheme] = useState<Theme>(loadTheme);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("co-vua-theme", theme);
    } catch {
      // Bỏ qua khi trình duyệt chặn localStorage.
    }
  }, [theme]);

  return (
    <>
      <a className="skip-link" href="#main">
        Bỏ qua để tới nội dung chính
      </a>
      <header className="app-header">
        <Link className="app-brand" to="/">
          <span className="brand-logo" aria-hidden="true">
            <img src={bk} alt="" />
          </span>
          <span className="brand-text">Cờ vua online</span>
        </Link>
        <nav className="app-nav" aria-label="Điều hướng chính">
          <HeaderAuth />
          <button
            type="button"
            className="icon-btn"
            aria-label={
              theme === "dark"
                ? "Chuyển sang chế độ sáng"
                : "Chuyển sang chế độ tối"
            }
            aria-pressed={theme === "light"}
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          >
            <Icon name={theme === "dark" ? "sun" : "moon"} />
          </button>
        </nav>
      </header>
      <main className="app-main" id="main">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/play" element={<PlayPage />} />
          <Route path="/records" element={<RecordsListPage />} />
          <Route path="/records/:id" element={<RecordDetailPage />} />
          <Route path="/play/online/:gameId" element={<OnlineGamePage />} />
          <Route path="/analysis" element={<AnalysisPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/profile/:username" element={<ProfilePage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/games/:id" element={<GameReviewPage />} />
          <Route
            path="*"
            element={
              <div className="status-box">
                <h2>Không tìm thấy trang</h2>
                <p>Trang bạn mở không tồn tại.</p>
                <Link className="btn btn-primary" to="/">
                  Về trang chủ
                </Link>
              </div>
            }
          />
        </Routes>
      </main>
    </>
  );
}

export function App(): React.JSX.Element {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppShell />
      </BrowserRouter>
    </AuthProvider>
  );
}
