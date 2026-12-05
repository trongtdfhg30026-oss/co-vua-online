import { useState } from "react";
import { useLocation } from "react-router-dom";
import { ChessGame } from "@co-vua/shared";
import { AnalysisView } from "../components/analysis/AnalysisView";

interface LocationState {
  sans?: string[];
  pgn?: string;
  title?: string;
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
