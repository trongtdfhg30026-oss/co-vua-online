export const FILES: readonly string[] = ["a", "b", "c", "d", "e", "f", "g", "h"];

/**
 * Màu của một ô theo tên ô, không phụ thuộc hướng lật bàn.
 * a1 là ô tối: (chỉ số cột + số hàng) % 2 === 1.
 * h1 là ô sáng, d1 là ô sáng, d8 là ô tối.
 */
export function squareIsLight(square: string): boolean {
  const fileIndex = FILES.indexOf(square[0] ?? "");
  const rank = Number(square[1]);
  if (fileIndex < 0 || !Number.isInteger(rank) || rank < 1 || rank > 8) {
    throw new Error(`Tên ô không hợp lệ: ${square}`);
  }
  return (fileIndex + rank) % 2 === 0;
}
