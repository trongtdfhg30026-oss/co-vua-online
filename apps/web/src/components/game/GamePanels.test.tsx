import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CapturedRow } from "./GamePanels";

describe("CapturedRow: chỉ bên đang hơn mới hiện +N", () => {
  it("bên hơn hiện +N", () => {
    render(<CapturedRow pieces={["bp"]} score={1} label="Quân trắng đã ăn" />);
    expect(screen.getByText("+1")).toBeTruthy();
  });

  it("bên kém không hiện số (kể cả số âm)", () => {
    render(<CapturedRow pieces={["wp"]} score={-1} label="Quân đen đã ăn" />);
    expect(screen.queryByText("+1")).toBeNull();
    expect(screen.queryByText(/\+/)).toBeNull();
  });

  it("hòa thì không hiện +0", () => {
    render(<CapturedRow pieces={["bp", "wp"]} score={0} label="Quân trắng đã ăn" />);
    expect(screen.queryByText(/\+/)).toBeNull();
  });

  it("chưa ăn quân nào thì không vẽ hàng nào", () => {
    const { container } = render(
      <CapturedRow pieces={[]} score={0} label="Quân trắng đã ăn" />,
    );
    expect(container.querySelector(".captured-row")).toBeNull();
    expect(container.querySelector(".captured-chip")).toBeNull();
  });

  it("hàng quân đã ăn nằm trong chip nền trung tính", () => {
    const { container } = render(
      <CapturedRow pieces={["bp"]} score={1} label="Quân trắng đã ăn" />,
    );
    expect(container.querySelector(".captured-row .captured-chip")).toBeTruthy();
  });
});
