import { describe, expect, it } from "vitest";
import {
  accuracyFromLoss,
  classifyLoss,
  classifyMateSlower,
  cpToWinPct,
  determinePrimaryLabel,
  gameAccuracy,
  isBrilliantMove,
  isGreatMove,
  mateSlowerBy,
  moveAccuracy,
  moveLoss,
  winPctFromScore,
  winPctToCp,
} from "./analysis.js";

describe("cpToWinPct", () => {
  it("cp 0 cho 0.5", () => {
    expect(cpToWinPct(0)).toBeCloseTo(0.5, 10);
  });

  it("cp 100 cho khoảng 0.591", () => {
    expect(cpToWinPct(100)).toBeCloseTo(0.591, 3);
  });

  it("cp -100 cho khoảng 0.409", () => {
    expect(cpToWinPct(-100)).toBeCloseTo(0.409, 3);
  });

  it("mate thắng cho 1, mate thua cho 0", () => {
    expect(winPctFromScore({ mateIn: 3 })).toBe(1);
    expect(winPctFromScore({ mateIn: -2 })).toBe(0);
    expect(winPctFromScore({ cp: 0 })).toBeCloseTo(0.5, 10);
  });

  it("winPctToCp là nghịch đảo của cpToWinPct", () => {
    expect(winPctToCp(0.5)).toBeCloseTo(0, 6);
    expect(winPctToCp(cpToWinPct(100))).toBeCloseTo(100, 6);
    expect(winPctToCp(cpToWinPct(-250))).toBeCloseTo(-250, 6);
  });
});

describe("loss và phân loại ở đúng biên", () => {
  it.each([
    [0, "best"],
    [0.02, "excellent"],
    [0.05, "good"],
    [0.1, "inaccuracy"],
    [0.2, "mistake"],
    [0.21, "blunder"],
  ] as const)("loss %s phân loại %s", (loss, expected) => {
    expect(moveLoss(0.9, 0.9 - loss)).toBeCloseTo(loss, 10);
    expect(classifyLoss(loss)).toBe(expected);
  });

  it("loss không bao giờ âm", () => {
    expect(moveLoss(0.5, 0.6)).toBe(0);
  });

  it("ngay trên biên thì rơi xuống loại sau", () => {
    expect(classifyLoss(0.020001)).toBe("good");
    expect(classifyLoss(0.050001)).toBe("inaccuracy");
    expect(classifyLoss(0.100001)).toBe("mistake");
    expect(classifyLoss(0.200001)).toBe("blunder");
  });
});

describe("mate chậm hơn nhưng vẫn là mate", () => {
  it("mate đúng số nước là tốt nhất, loss bằng 0", () => {
    expect(classifyMateSlower(3, 3)).toBe("best");
    expect(mateSlowerBy(3, 3)).toBe(0);
  });

  it("chậm 1 nước là xuất sắc, ghi chú chậm 1 nước", () => {
    expect(classifyMateSlower(3, 4)).toBe("excellent");
    expect(mateSlowerBy(3, 4)).toBe(1);
  });

  it("chậm 5 nước vẫn là xuất sắc, không phải sai lầm hay blunder", () => {
    expect(classifyMateSlower(1, 6)).toBe("excellent");
    expect(mateSlowerBy(1, 6)).toBe(5);
  });

  it("nhãn chính khi mate chậm hơn là xuất sắc, sau thiên tài và tuyệt vời", () => {
    const base = {
      legalMoveCount: 5,
      isTheory: false,
      isBrilliant: false,
      isGreat: false,
      isBest: true,
      isMissed: false,
      loss: 0,
      mateSlowerBy: 2,
    };
    expect(determinePrimaryLabel(base)).toBe("excellent");
    expect(determinePrimaryLabel({ ...base, mateSlowerBy: 0 })).toBe("best");
    expect(determinePrimaryLabel({ ...base, isGreat: true })).toBe("great");
  });
});

describe("accuracy", () => {
  it("loss 0 cho accuracy khoảng 100", () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 1);
  });

  it("loss 0.10 cho accuracy khoảng 63.6", () => {
    expect(moveAccuracy(0.1)).toBeCloseTo(63.6, 1);
  });

  it("loss 1 cho accuracy bằng 0", () => {
    expect(moveAccuracy(1)).toBe(0);
  });

  it("accuracyFromLoss dùng loss theo phân số", () => {
    expect(accuracyFromLoss(0.9, 0.9)).toBeCloseTo(100, 1);
    expect(accuracyFromLoss(0.9, 0.8)).toBeCloseTo(63.6, 1);
  });

  it("gameAccuracy là trung bình của trung bình cộng và trung bình điều hòa", () => {
    expect(gameAccuracy([100, 100])).toBeCloseTo(100, 6);
    expect(gameAccuracy([100, 50])).toBeCloseTo(70.833, 2);
    expect(gameAccuracy([])).toBe(0);
  });

  it("gameAccuracy đặt sàn 1 để tránh chia cho 0", () => {
    const result = gameAccuracy([0, 100]);
    expect(Number.isFinite(result)).toBe(true);
    expect(result).toBeCloseTo(26.24, 1);
  });
});

describe("nhãn chính và nhãn đặc biệt", () => {
  it("ưu tiên bắt buộc trước mọi nhãn khác", () => {
    expect(
      determinePrimaryLabel({
        legalMoveCount: 1,
        isTheory: true,
        isBrilliant: true,
        isGreat: true,
        isBest: true,
        isMissed: false,
        loss: 0,
      }),
    ).toBe("forced");
  });

  it("bắt buộc chỉ khi có đúng 1 nước hợp lệ", () => {
    const base = {
      legalMoveCount: 5,
      isTheory: false,
      isBrilliant: false,
      isGreat: false,
      isBest: false,
      isMissed: false,
      loss: 0.25,
    };
    // 5 nước hợp lệ, nước đi tệ thì là blunder, không phải bắt buộc.
    expect(determinePrimaryLabel(base)).toBe("blunder");
    // Thế chiếu hết có 0 nước hợp lệ cũng không phải bắt buộc.
    expect(determinePrimaryLabel({ ...base, legalMoveCount: 0 })).toBe("blunder");
    expect(determinePrimaryLabel({ ...base, legalMoveCount: 1 })).toBe("forced");
  });

  it("ưu tiên lý thuyết trước thiên tài, thiên tài trước tuyệt vời", () => {
    const base = {
      legalMoveCount: 5,
      isTheory: false,
      isBrilliant: true,
      isGreat: true,
      isBest: true,
      isMissed: false,
      loss: 0,
    };
    expect(determinePrimaryLabel(base)).toBe("brilliant");
    expect(determinePrimaryLabel({ ...base, isBrilliant: false })).toBe("great");
    expect(determinePrimaryLabel({ ...base, isTheory: true })).toBe("theory");
  });

  it("chiếu hết mà là nước tốt nhất thì luôn là Tốt nhất, trước Lý thuyết và Tuyệt vời", () => {
    const base = {
      legalMoveCount: 5,
      isTheory: false,
      isBrilliant: false,
      isGreat: false,
      isBest: true,
      isMissed: false,
      loss: 0,
      isCheckmate: true,
    };
    expect(determinePrimaryLabel(base)).toBe("best");
    // Kể cả khi nước chiếu hết nằm trong sách khai cuộc.
    expect(determinePrimaryLabel({ ...base, isTheory: true })).toBe("best");
    // Kể cả khi nước chiếu hết đủ điều kiện Tuyệt vời.
    expect(determinePrimaryLabel({ ...base, isGreat: true })).toBe("best");
  });

  it("bắt buộc vẫn đứng trước chiếu hết tốt nhất", () => {
    expect(
      determinePrimaryLabel({
        legalMoveCount: 1,
        isTheory: false,
        isBrilliant: false,
        isGreat: false,
        isBest: true,
        isMissed: false,
        loss: 0,
        isCheckmate: true,
      }),
    ).toBe("forced");
  });

  it("mate chậm hơn không phải nước tốt nhất thì vẫn là Xuất sắc", () => {
    expect(
      determinePrimaryLabel({
        legalMoveCount: 5,
        isTheory: false,
        isBrilliant: false,
        isGreat: false,
        isBest: false,
        isMissed: false,
        loss: 0,
        mateSlowerBy: 3,
        isCheckmate: true,
      }),
    ).toBe("excellent");
  });

  it("thiên tài cần thí từ 2 điểm trở lên và loại trừ ăn lại", () => {
    const base = {
      sacrificePoints: 3,
      isRecapture: false,
      isEqualExchange: false,
      isDoomedPiece: false,
      loss: 0.01,
      cpAfterMover: 20,
      winPctBefore: 0.5,
    };
    expect(isBrilliantMove(base)).toBe(true);
    expect(isBrilliantMove({ ...base, sacrificePoints: 1 })).toBe(false);
    expect(isBrilliantMove({ ...base, isRecapture: true })).toBe(false);
    expect(isBrilliantMove({ ...base, winPctBefore: 0.95 })).toBe(false);
    expect(isBrilliantMove({ ...base, cpAfterMover: -100 })).toBe(false);
  });

  it("tuyệt vời khi nước thứ hai kém xa hoặc đổi thế cờ", () => {
    const base = {
      isBest: true,
      secondWinPctLoss: 0.12,
      isObviousRecapture: false,
      winPctBefore: 0.5,
      winPctAfter: 0.5,
    };
    expect(isGreatMove(base)).toBe(true);
    expect(isGreatMove({ ...base, isObviousRecapture: true, secondWinPctLoss: 0.12 })).toBe(false);
    expect(
      isGreatMove({ ...base, secondWinPctLoss: 0.01, winPctBefore: 0.3, winPctAfter: 0.5 }),
    ).toBe(true);
    expect(
      isGreatMove({ ...base, secondWinPctLoss: 0.01, winPctBefore: 0.5, winPctAfter: 0.6 }),
    ).toBe(true);
    expect(isGreatMove({ ...base, isBest: false })).toBe(false);
  });
});
