import { getTimeControl } from "./constants.js";
import type { Color, GameResult } from "./types.js";

/**
 * Glicko-2 theo Glickman (2013) "Example of the Glicko-2 system".
 * Mọi tính toán dùng thang chuẩn: mu = (rating - 1500) / 173.7178,
 * phi = RD / 173.7178. Hằng số: tau = 0.5, epsilon = 0.000001.
 */
export interface Glicko2Rating {
  rating: number;
  rd: number;
  volatility: number;
}

export interface RatedGameResult {
  opponentRating: number;
  opponentRd: number;
  score: 0 | 0.5 | 1;
}

export const DEFAULT_RATING: Glicko2Rating = {
  rating: 1500,
  rd: 350,
  volatility: 0.06,
};

const SCALE = 173.7178;
const TAU = 0.5;
const EPSILON = 0.000001;

function g(phi: number): number {
  return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
}

function expectedScore(mu: number, muJ: number, phiJ: number): number {
  return 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));
}

/**
 * Tính độ biến động (volatility) mới bằng thuật toán lặp Newton của
 * Glickman. a = ln(sigma^2), delta và v đã tính từ các ván đấu.
 */
function newVolatility(
  sigma: number,
  phi: number,
  delta: number,
  v: number,
): number {
  const a = Math.log(sigma * sigma);
  const f = (x: number): number => {
    const ex = Math.exp(x);
    const denom = phi * phi + v + ex;
    return (
      (ex * (delta * delta - phi * phi - v - ex)) / (2 * denom * denom) -
      (x - a) / (TAU * TAU)
    );
  };
  let lower: number;
  if (delta * delta > phi * phi + v) {
    lower = Math.log(delta * delta - phi * phi - v);
  } else {
    // Tìm k nhỏ nhất sao cho f(a - k*tau) đổi dấu (dương): f(a) < 0
    // trong trường hợp này, và f(x) -> +vô cùng khi x -> -vô cùng nên
    // vòng lặp luôn dừng.
    let k = 1;
    while (f(a - k * TAU) < 0) {
      k += 1;
    }
    lower = a - k * TAU;
  }
  let aVal = a;
  let bVal = lower;
  let fA = f(aVal);
  let fB = f(bVal);
  while (Math.abs(fB) > EPSILON) {
    const c = aVal + ((aVal - bVal) * fA) / (fB - fA);
    const fC = f(c);
    if (fC * fB < 0) {
      aVal = bVal;
      fA = fB;
    } else {
      fA /= 2;
    }
    bVal = c;
    fB = fC;
  }
  // Khi vòng lặp dừng thì |f(B)| <= epsilon, tức B là nghiệm x* của f,
  // nên sigma' = exp(B/2). (Trả exp(A/2) — điểm kẹp còn lại — sẽ cho
  // đúng 0.06 ở bộ chuẩn Glickman thay vì 0.05999 đã công bố.)
  return Math.exp(bVal / 2);
}

/**
 * Cập nhật rating Glicko-2 của một người chơi sau một kỳ (một ván ghép
 * trận = một kỳ, mỗi ván đấu là một kết quả trong `results`).
 * Không dùng rating/RD/vol của đối thủ ngoài rating và RD của họ.
 * Không có ván đấu (results rỗng): rating và vol giữ nguyên, RD tăng
 * theo công thức Glickman RD' = 173.7178 * sqrt(phi^2 + sigma^2),
 * tức sqrt(RD^2 + (173.7178 * vol)^2) ở thang gốc.
 */
export function updateGlicko2(
  player: Glicko2Rating,
  results: RatedGameResult[],
): Glicko2Rating {
  const mu = (player.rating - 1500) / SCALE;
  const phi = player.rd / SCALE;
  const sigma = player.volatility;
  if (results.length === 0) {
    const phiPrime = Math.sqrt(phi * phi + sigma * sigma);
    return {
      rating: player.rating,
      rd: SCALE * phiPrime,
      volatility: sigma,
    };
  }
  let vSum = 0;
  let deltaSum = 0;
  for (const r of results) {
    const muJ = (r.opponentRating - 1500) / SCALE;
    const phiJ = r.opponentRd / SCALE;
    const gJ = g(phiJ);
    const eJ = expectedScore(mu, muJ, phiJ);
    vSum += gJ * gJ * eJ * (1 - eJ);
    deltaSum += gJ * (r.score - eJ);
  }
  const v = 1 / vSum;
  const delta = v * deltaSum;
  const sigmaPrime = newVolatility(sigma, phi, delta, v);
  const phiStar = Math.sqrt(phi * phi + sigmaPrime * sigmaPrime);
  const phiPrime = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muPrime = mu + phiPrime * phiPrime * deltaSum;
  return {
    rating: SCALE * muPrime + 1500,
    rd: SCALE * phiPrime,
    volatility: sigmaPrime,
  };
}

/** Thể thức của một ván đấu thuộc nhóm rating nào (bullet/blitz/rapid). */
export function categoryForTimeControl(
  timeControlId: string,
): "bullet" | "blitz" | "rapid" {
  return getTimeControl(timeControlId).category;
}

/**
 * Điểm của một màu từ kết quả ván. "*" không phải kết quả nên throw —
 * ván chưa có kết quả không được tính điểm.
 */
export function scoreForColor(result: GameResult, color: Color): 0 | 0.5 | 1 {
  if (result === "1-0") return color === "w" ? 1 : 0;
  if (result === "0-1") return color === "w" ? 0 : 1;
  if (result === "1/2-1/2") return 0.5;
  throw new Error("Không thể tính điểm cho ván chưa có kết quả (*)");
}
