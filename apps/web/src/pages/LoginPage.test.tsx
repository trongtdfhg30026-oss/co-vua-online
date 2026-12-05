import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../lib/auth";
import { LoginPage } from "./LoginPage";

function renderLogin(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve({
        ok: false,
        status: 401,
        json: () => Promise.resolve({ error: "login-required" }),
      }),
    ),
  );
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={["/login"]}>
        <LoginPage />
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("LoginPage", () => {
  it("mật khẩu ngắn thì báo lỗi, không gọi server", async () => {
    renderLogin();
    fireEvent.change(screen.getByLabelText("Tên đăng nhập"), {
      target: { value: "an123" },
    });
    fireEvent.change(screen.getByLabelText("Mật khẩu"), {
      target: { value: "ngan" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent ?? "").toContain("Mật khẩu phải có ít nhất 8 ký tự.");
    expect(fetch).toHaveBeenCalledTimes(1); // chỉ lần /api/auth/me lúc mount
    vi.unstubAllGlobals();
  });

  it("tên đăng nhập sai định dạng thì báo lỗi", async () => {
    renderLogin();
    fireEvent.change(screen.getByLabelText("Tên đăng nhập"), {
      target: { value: "a" },
    });
    fireEvent.change(screen.getByLabelText("Mật khẩu"), {
      target: { value: "matkhau123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent ?? "").toContain("Tên đăng nhập phải có 3–20 ký tự");
    vi.unstubAllGlobals();
  });
});
