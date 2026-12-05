import { useEffect, useRef } from "react";
import type { Move } from "@co-vua/shared";

interface MoveListProps {
  moves: Move[];
}

export function MoveList({ moves }: MoveListProps): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
      /* Mobile: dải ngang tự cuộn để nước mới nhất hiện trọn. */
      el.scrollLeft = el.scrollWidth;
    }
  }, [moves.length]);

  if (moves.length === 0) {
    return (
      <div className="move-list" ref={scrollRef}>
        <p className="move-list-empty">Chưa có nước đi nào.</p>
      </div>
    );
  }

  const rows: { num: number; white: string | undefined; black: string | undefined }[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    rows.push({
      num: i / 2 + 1,
      white: moves[i]?.san,
      black: moves[i + 1]?.san,
    });
  }

  return (
    <div className="move-list" ref={scrollRef} aria-label="Danh sách nước đi">
      <table>
        <tbody>
          {rows.map((row) => (
            <tr key={row.num}>
              <td className="move-num">{row.num}.</td>
              <td>
                <span
                  className={
                    moves.length % 2 === 1 &&
                    row.num === Math.ceil(moves.length / 2)
                      ? "move-san current"
                      : "move-san"
                  }
                >
                  {row.white ?? ""}
                </span>
              </td>
              <td>
                {row.black ? (
                  <span
                    className={
                      moves.length % 2 === 0 &&
                      row.num === moves.length / 2
                        ? "move-san current"
                        : "move-san"
                    }
                  >
                    {row.black}
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
