import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { ChessGame } from "@co-vua/shared";
import { AnalysisView } from "../components/analysis/AnalysisView";
import type { AnalysisPlayer } from "../components/analysis/AnalysisView";

interface LocationState {
  sans?: string[];
  pgn?: string;
  title?: string;
  /** Tên + Elo do trang mở phân tích truyền sang (ván online lấy từ API). */
  whitePlayer?: AnalysisPlayer | undefined;
  blackPlayer?: AnalysisPlayer | undefined;
}

/** Đọc tên kỳ thủ từ header White/Black của PGN, nếu có. */
function pgnPlayer(pgn: string, tag: "White" | "Black"): string | null {
  const match = pgn.match(new RegExp(`\\[${tag} "([^"]+)"\\]`));
  const name = match?.[1]?.trim() ?? "";
  // chess.js ghi "?" khi không biết tên kỳ thủ: coi như không có tên.
  return name === "" || name === "?" ? null : name;
}

/** Đọc Elo kỳ thủ từ header WhiteElo/BlackElo của PGN, nếu có. */
function pgnElo(pgn: string, tag: "WhiteElo" | "BlackElo"): number | null {
  const match = pgn.match(new RegExp(`\\[${tag} "(\\d+)"\\]`));
  if (!match?.[1]) return null;
  const n = Number.parseInt(match[1], 10);
  return Number.isFinite(n) ? n : null;
}

/**
 * Trang phân tích: dán PGN để phân tích ngay, hoặc mở từ một ván đã
 * kết thúc (PlayPage / OnlineGamePage chuyển sang với SAN + PGN trong
 * location state). Engine chỉ chạy khi người dùng bấm phân tích ở đây.
 */
export function AnalysisPage(): React.JSX.Element {
  const location = useLocation();
  const state = (location.state ?? {}) as LocationState;
  const [sans, setSans] = useState<string[] | null>(state.sans ?? null);
  const [pgn, setPgn] = useState<string>(state.pgn ?? "");
  const [title, setTitle] = useState<string>(state.title ?? "Phân tích ván đấu");
  const [input, setInput] = useState("");
  const [parseError, setParseError] = useState<string | null>(null);
  const [viewKey, setViewKey] = useState(0);

  // Nút "Nhập PGN" trong trang phân tích navigate về "/analysis" không
  // kèm state: về lại form nhập PGN thay vì giữ ván cũ.
  useEffect(() => {
    if (!state.sans) {
      setSans(null);
      setPgn("");
      setTitle("Phân tích ván đấu");
    }
  }, [state.sans]);

  // Tên + Elo ưu tiên lấy từ state điều hướng (ván online truyền từ
  // API xem lại ván); không có thì đọc header PGN (tên + Elo nếu có).
  const whitePlayer = useMemo<AnalysisPlayer | undefined>(() => {
    if (state.whitePlayer) return state.whitePlayer;
    const name = pgnPlayer(pgn, "White");
    return name ? { name, rating: pgnElo(pgn, "WhiteElo") } : undefined;
  }, [state.whitePlayer, pgn]);
  const blackPlayer = useMemo<AnalysisPlayer | undefined>(() => {
    if (state.blackPlayer) return state.blackPlayer;
    const name = pgnPlayer(pgn, "Black");
    return name ? { name, rating: pgnElo(pgn, "BlackElo") } : undefined;
  }, [state.blackPlayer, pgn]);

  function handleAnalyzePgn(): void {
    try {
      const game = ChessGame.fromPgn(input);
      const moves = game.history();
      if (moves.length === 0) {
        setParseError("PGN không có nước đi nào.");
        return;
      }
      setParseError(null);
      setSans(moves);
      setPgn(input);
      setTitle("Phân tích PGN đã nhập");
      setViewKey((k) => k + 1);
    } catch {
      setParseError("PGN không hợp lệ. Kiểm tra lại nước đi và định dạng PGN rồi thử lại.");
    }
  }

  if (sans) {
    return (
      <AnalysisView
        key={`${viewKey}:${sans.join(" ")}`}
        sans={sans}
        pgn={pgn}
        heading={title}
        autoStart
        onBack={() => setSans(null)}
        whitePlayer={whitePlayer}
        blackPlayer={blackPlayer}
      />
    );
  }

  return (
    <div className="pgn-import">
      <h2>Phân tích ván đấu từ PGN</h2>
      <p>
        Dán PGN của một ván đã kết thúc vào ô bên dưới rồi bấm phân tích.
        Stockfish chạy ngay trên trình duyệt của bạn, không gửi ván đi đâu.
      </p>
      <label className="field-label" htmlFor="pgn-input">
        PGN
      </label>
      <textarea
        id="pgn-input"
        className="pgn-textarea"
        rows={10}
        value={input}
        placeholder={"1. e4 e5 2. Nf3 Nc6 ..."}
        onChange={(event) => setInput(event.target.value)}
      />
      {parseError ? (
        <p className="pgn-error" role="alert">
          {parseError}
        </p>
      ) : null}
      <div className="pgn-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={input.trim().length === 0}
          onClick={handleAnalyzePgn}
        >
          Phân tích PGN
        </button>
      </div>
      <p className="analysis-disclaimer">
        Điểm chính xác là ước tính, không phải điểm chính thức của chess.com.
      </p>
    </div>
  );
}
