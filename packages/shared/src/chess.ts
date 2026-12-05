import { Chess } from "chess.js";
import type { Move, Square } from "chess.js";
import type { Color, GameEndReason, GameResult, GameStatus } from "./types.js";

export type { Move, Square };

function halfmoveClock(fen: string): number {
  const parts = fen.split(" ");
  const value = Number(parts[4]);
  return Number.isFinite(value) ? value : 0;
}

export function statusFromChess(chess: Chess): GameStatus {
  const checkmate = chess.isCheckmate();
  const stalemate = chess.isStalemate();
  const insufficientMaterial = chess.isInsufficientMaterial();
  const threefold = chess.isThreefoldRepetition();
  const fiftyMove = halfmoveClock(chess.fen()) >= 100;
  const draw = chess.isDraw();

  let result: GameResult | null = null;
  let reason: GameEndReason = null;
  if (checkmate) {
    result = chess.turn() === "w" ? "0-1" : "1-0";
    reason = "checkmate";
  } else if (stalemate) {
    result = "1/2-1/2";
    reason = "stalemate";
  } else if (insufficientMaterial) {
    result = "1/2-1/2";
    reason = "insufficient-material";
  } else if (threefold) {
    result = "1/2-1/2";
    reason = "threefold";
  } else if (fiftyMove) {
    result = "1/2-1/2";
    reason = "fifty-move";
  }

  return {
    inCheck: chess.isCheck(),
    checkmate,
    stalemate,
    draw,
    threefold,
    fiftyMove,
    insufficientMaterial,
    gameOver: chess.isGameOver(),
    result,
    reason,
  };
}

export interface MoveInput {
  from: string;
  to: string;
  promotion?: "q" | "r" | "b" | "n";
}

/**
 * Wrapper giữ một instance Chess duy nhất cho cả ván đấu.
 * Lịch sử nước đi, quyền nhập thành, quyền bắt tốt qua đường và số đếm
 * 50 nước đều sống trong instance này. Không bao giờ dựng lại trạng thái
 * chỉ từ FEN khi cần phán hòa lặp 3 lần hay hòa 50 nước.
 */
export class ChessGame {
  private readonly chess: Chess;

  constructor(fen?: string) {
    this.chess = fen ? new Chess(fen) : new Chess();
  }

  static fromMoves(moves: readonly string[]): ChessGame {
    const game = new ChessGame();
    for (const san of moves) {
      const played = game.moveSan(san);
      if (!played) {
        throw new Error(`Nước đi không hợp lệ khi chơi lại lịch sử: ${san}`);
      }
    }
    return game;
  }

  /**
   * Nạp ván từ PGN (dùng cho nhập PGN ở trang phân tích). Ném lỗi khi
   * PGN sai để phía gọi báo rõ cho người dùng.
   */
  static fromPgn(pgn: string): ChessGame {
    const game = new ChessGame();
    game.chess.loadPgn(pgn);
    return game;
  }

  fen(): string {
    return this.chess.fen();
  }

  turn(): Color {
    return this.chess.turn();
  }

  ply(): number {
    return this.chess.history().length;
  }

  history(): string[] {
    return this.chess.history();
  }

  historyVerbose(): Move[] {
    return this.chess.history({ verbose: true });
  }

  pgn(): string {
    return this.chess.pgn();
  }

  board(): ({ square: Square; type: string; color: Color } | null)[][] {
    return this.chess.board();
  }

  isCheck(): boolean {
    return this.chess.isCheck();
  }

  kingSquare(color: Color): Square | null {
    const found = this.chess
      .board()
      .flat()
      .find((piece) => piece !== null && piece.type === "k" && piece.color === color);
    return found ? found.square : null;
  }

  legalMoves(from?: string): Move[] {
    return this.chess.moves({ square: from as Square, verbose: true });
  }

  allLegalMoves(): Move[] {
    return this.chess.moves({ verbose: true });
  }

  move(input: MoveInput): Move | null {
    try {
      const moveArg: { from: string; to: string; promotion?: "q" | "r" | "b" | "n" } = {
        from: input.from,
        to: input.to,
      };
      if (input.promotion !== undefined) {
        moveArg.promotion = input.promotion;
      }
      return this.chess.move(moveArg);
    } catch {
      return null;
    }
  }

  moveSan(san: string): Move | null {
    try {
      return this.chess.move(san);
    } catch {
      return null;
    }
  }

  undo(): Move | null {
    return this.chess.undo();
  }

  status(): GameStatus {
    return statusFromChess(this.chess);
  }

  getChess(): Chess {
    return this.chess;
  }
}
