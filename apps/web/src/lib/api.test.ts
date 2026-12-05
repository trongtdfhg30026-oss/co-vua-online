import { describe, expect, it, vi } from "vitest";
import {
  errorToVi,
  loginUser,
  registerUser,
  validateDisplayName,
  validatePassword,
  validateUsername,
} from "./api";

function mockFetch(response: {
  ok: boolean;
  status: number;
  body: unknown;
}): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve({
        ok: response.ok,
        status: response.status,
        json: () => Promise.resolve(response.body),
      }),
    ),
  );
}

describe("errorToVi", () => {
  it("dịch mã lỗi server sang tiếng Việt", () => {
    expect(errorToVi("invalid-credentials")).toBe(
      "Tên đăng nhập hoặc mật khẩu không đúng.",
    );
    expect(errorToVi("username-taken")).toBe("Tên đăng nhập này đã có người dùng.");
    expect(errorToVi("network")).toBe("Không kết nối được tới server.");
  });

  it("mã lạ trả câu chung chung", () => {
    expect(errorToVi("khong-co-ma-nay")).toBe("Đã có lỗi xảy ra.");
    expect(errorToVi(null)).toBe("Đã có lỗi xảy ra.");
  });
});

describe("validateUsername / validatePassword / validateDisplayName", () => {
  it("username đúng định dạng thì pass", () => {
    expect(validateUsername("nguoi_choi1")).toBeNull();
    expect(validateUsername("ab")).toBe("invalid-username");
    expect(validateUsername("ten rat dai vuot qua 20 ky tu")).toBe("invalid-username");
    expect(validateUsername("co-dau-gach")).toBe("invalid-username");
  });

  it("mật khẩu ngắn hơn 8 ký tự thì lỗi", () => {
    expect(validatePassword("ngan")).toBe("invalid-password");
    expect(validatePassword("12345678")).toBeNull();
  });

  it("tên hiển thị trống hoặc quá dài thì lỗi", () => {
    expect(validateDisplayName("   ")).toBe("invalid-display-name");
    expect(validateDisplayName("An")).toBeNull();
    expect(validateDisplayName("a".repeat(31))).toBe("invalid-display-name");
  });
});

describe("apiFetch qua loginUser / registerUser", () => {
  it("mất mạng trả error network để UI báo đúng câu", async () => {
    vi.stubGlobal("fetch", vi.fn(() => {
      throw new Error("mất mạng");
    }));
    const res = await loginUser("ai_do", "matkhau123");
    expect(res.ok).toBe(false);
    expect(res.error).toBe("network");
    vi.unstubAllGlobals();
  });

  it("đăng ký gửi đúng URL, credentials include và trả user", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve({
        ok: true,
        status: 201,
        json: () =>
          Promise.resolve({
            user: { id: "u1", username: "an123", displayName: "An" },
          }),
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const res = await registerUser("an123", "matkhau123", "An");
    expect(res.ok).toBe(true);
    expect(res.data?.user.username).toBe("an123");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/api/auth/register");
    expect(init.credentials).toBe("include");
    expect(init.method).toBe("POST");
    vi.unstubAllGlobals();
  });

  it("lỗi 401 trả đúng mã lỗi server", async () => {
    mockFetch({ ok: false, status: 401, body: { error: "invalid-credentials" } });
    const res = await loginUser("ai_do", "sai_mat_khau");
    expect(res.ok).toBe(false);
    expect(res.status).toBe(401);
    expect(res.error).toBe("invalid-credentials");
    vi.unstubAllGlobals();
  });
});
