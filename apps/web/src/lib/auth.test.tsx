import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "./auth";

function Probe(): React.JSX.Element {
  const { user, loading } = useAuth();
  if (loading) return <p>Đang kiểm tra đăng nhập.</p>;
  return <p>{user ? `Xin chào ${user.displayName}` : "Chưa đăng nhập"}</p>;
}

function mockMe(body: unknown, ok = true, status = 200): void {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      if (String(url).includes("/api/auth/me")) {
        return Promise.resolve({ ok, status, json: () => Promise.resolve(body) });
      }
      return Promise.resolve({
        ok: false,
        status: 404,
        json: () => Promise.resolve({}),
      });
    }),
  );
}

describe("AuthProvider", () => {
  it("khi /api/auth/me trả user thì context có user", async () => {
    mockMe({ user: { id: "u1", username: "an123", displayName: "An" } });
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText("Xin chào An")).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("khi /api/auth/me trả 401 thì user null", async () => {
    mockMe({ error: "login-required" }, false, 401);
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText("Chưa đăng nhập")).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
