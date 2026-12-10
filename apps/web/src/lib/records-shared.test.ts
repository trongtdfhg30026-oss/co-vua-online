import { afterEach, describe, expect, it, vi } from "vitest";
import { SERVER_URL } from "./online";
import {
  RECORD_TOKENS_STORAGE_KEY,
  createSharedRecord,
  deleteSharedRecord,
  getRecordToken,
  getSharedRecord,
  listSharedRecords,
  pgnRoundTrips,
  removeRecordToken,
  sharedToGameRecord,
  storeRecordToken,
  updateSharedNotes,
  updateSharedSummary,
  type SharedRecord,
} from "./records";

function makeShared(overrides: Partial<SharedRecord> = {}): SharedRecord {
  return {
    id: "shr-1",
    whiteName: "An",
    blackName: "Bình",
    event: "Giải FCL",
    round: "1",
    board: "3",
    result: "0-1",
    moves: ["f3", "e5", "g4", "Qh4#"],
    timeControlId: "10+0",
    gameDate: "2026-12-10",
    notes: "Ván mở màn giải.",
    analysisSummary: null,
    createdAt: "2026-12-09T14:25:00.000Z",
    ...overrides,
  };
}

function mockFetch(status: number, body: unknown): void {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(body),
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem(RECORD_TOKENS_STORAGE_KEY);
});

describe("token xóa biên bản chung", () => {
  it("lưu / đọc / xóa theo id, id khác không ảnh hưởng", () => {
    expect(getRecordToken("shr-1")).toBeNull();
    storeRecordToken("shr-1", "tok-abc");
    storeRecordToken("shr-2", "tok-xyz");
    expect(getRecordToken("shr-1")).toBe("tok-abc");
    expect(getRecordToken("shr-2")).toBe("tok-xyz");
    removeRecordToken("shr-1");
    expect(getRecordToken("shr-1")).toBeNull();
    expect(getRecordToken("shr-2")).toBe("tok-xyz");
  });

  it("JSON hỏng thì đọc ra rỗng, lưu lại vẫn được", () => {
    localStorage.setItem(RECORD_TOKENS_STORAGE_KEY, "{không phải json");
    expect(getRecordToken("shr-1")).toBeNull();
    storeRecordToken("shr-1", "tok-abc");
    expect(getRecordToken("shr-1")).toBe("tok-abc");
  });
});

describe("API biên bản chung (fetch đã mock)", () => {
  it("list thành công: trả records + total, lọc bản ghi sai dạng", async () => {
    mockFetch(200, {
      records: [makeShared(), { id: "xấu", whiteName: "An" }],
      total: 2,
    });
    const res = await listSharedRecords();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.total).toBe(2);
    expect(res.data.records.length).toBe(1);
    expect(res.data.records[0]?.whiteName).toBe("An");
    expect(fetch).toHaveBeenCalledWith(
      `${SERVER_URL}/api/records`,
      expect.objectContaining({}),
    );
  });

  it("create thành công: gửi đúng body, lưu deleteToken vào localStorage", async () => {
    const shared = makeShared();
    mockFetch(201, { record: shared, deleteToken: "tok-abc" });
    const res = await createSharedRecord({
      whiteName: "An",
      blackName: "Bình",
      event: "Giải FCL",
      round: "1",
      board: "3",
      result: "0-1",
      moves: ["f3", "e5", "g4", "Qh4#"],
      timeControlId: "10+0",
      gameDate: "2026-12-10",
      notes: "Ván mở màn giải.",
    });
    expect(res.ok).toBe(true);
    expect(getRecordToken("shr-1")).toBe("tok-abc");
    const init = (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]?.[1] as
      | RequestInit
      | undefined;
    expect(init?.method).toBe("POST");
    const body = JSON.parse((init?.body as string | undefined) ?? "{}") as Record<
      string,
      unknown
    >;
    expect(body.moves).toEqual(["f3", "e5", "g4", "Qh4#"]);
    expect(body.gameDate).toBe("2026-12-10");
  });

  it("delete gửi token qua header X-Record-Token", async () => {
    mockFetch(200, { ok: true });
    const res = await deleteSharedRecord("shr-1", "tok-abc");
    expect(res.ok).toBe(true);
    const init = (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]?.[1] as
      | RequestInit
      | undefined;
    expect(init?.method).toBe("DELETE");
    expect((init?.headers as Record<string, string>)["X-Record-Token"]).toBe("tok-abc");
  });

  it("lỗi 403/404 trả đúng mã lỗi server", async () => {
    mockFetch(403, { error: "invalid-token" });
    const denied = await deleteSharedRecord("shr-1", "tok-sai");
    expect(denied.ok).toBe(false);
    if (denied.ok) return;
    expect(denied.status).toBe(403);
    expect(denied.error).toBe("invalid-token");

    mockFetch(404, { error: "record-not-found" });
    const missing = await getSharedRecord("khong-co");
    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.status).toBe(404);
    expect(missing.error).toBe("record-not-found");
  });

  it("fetch ném lỗi thì error là network", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("mất mạng")));
    const res = await listSharedRecords();
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.status).toBe(0);
    expect(res.error).toBe("network");
  });

  it("PUT notes / summary gửi đúng đường dẫn và body", async () => {
    mockFetch(200, { record: makeShared({ notes: "Mới." }) });
    const notesRes = await updateSharedNotes("shr-1", "Mới.", "tok-abc");
    expect(notesRes.ok).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      `${SERVER_URL}/api/records/shr-1/notes`,
      expect.objectContaining({ method: "PUT" }),
    );

    mockFetch(200, { record: makeShared() });
    const summaryRes = await updateSharedSummary("shr-1", {
      whiteAccuracy: 42.5,
      blackAccuracy: 91.2,
      counts: {
        forced: 0,
        theory: 1,
        brilliant: 0,
        great: 0,
        best: 2,
        missed: 0,
        excellent: 0,
        good: 0,
        inaccuracy: 0,
        mistake: 0,
        blunder: 1,
      },
      engineVersion: "Stockfish 19 Lite",
      depth: 16,
      analysisConfigVersion: 3,
      analyzedAt: "2026-12-09T15:30:00.000Z",
    });
    expect(summaryRes.ok).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      `${SERVER_URL}/api/records/shr-1/summary`,
      expect.objectContaining({ method: "PUT" }),
    );
  });
});

describe("sharedToGameRecord", () => {
  it("đổi moves→sans, event→tournament, giữ id/createdAt, PGN nhập lại được", () => {
    const game = sharedToGameRecord(makeShared());
    expect(game.id).toBe("shr-1");
    expect(game.createdAt).toBe("2026-12-09T14:25:00.000Z");
    expect(game.sans).toEqual(["f3", "e5", "g4", "Qh4#"]);
    expect(game.tournament).toBe("Giải FCL");
    expect(game.round).toBe("1");
    expect(game.board).toBe("3");
    expect(game.notes).toBe("Ván mở màn giải.");
    expect(game.pointsWhite).toBe(0);
    expect(game.pointsBlack).toBe(1);
    expect(game.pgn).toContain("1. f3 e5 2. g4 Qh4# 0-1");
    expect(pgnRoundTrips(game.pgn)).toBe(true);
  });

  it("summary hợp lệ thì giữ, thiếu trường thì bù mặc định", () => {
    const game = sharedToGameRecord(
      makeShared({
        analysisSummary: {
          whiteAccuracy: 80,
          blackAccuracy: 70,
          counts: { best: 2, blunder: 1 },
        },
      }),
    );
    expect(game.analysisSummary?.whiteAccuracy).toBe(80);
    expect(game.analysisSummary?.blackAccuracy).toBe(70);
    expect(game.analysisSummary?.counts.best).toBe(2);
    expect(game.analysisSummary?.engineVersion).toBe("Stockfish");
    expect(game.analysisSummary?.depth).toBe(16);
  });

  it("summary sai dạng thì bỏ qua (undefined)", () => {
    expect(
      sharedToGameRecord(makeShared({ analysisSummary: { whiteAccuracy: "cao" } }))
        .analysisSummary,
    ).toBeUndefined();
    expect(
      sharedToGameRecord(
        makeShared({ analysisSummary: { whiteAccuracy: 80, blackAccuracy: 70 } }),
      ).analysisSummary,
    ).toBeUndefined();
    expect(
      sharedToGameRecord(makeShared({ analysisSummary: "không phải object" }))
        .analysisSummary,
    ).toBeUndefined();
  });
});
