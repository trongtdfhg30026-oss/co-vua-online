import bb from "../../assets/pieces/bb.svg";
import bk from "../../assets/pieces/bk.svg";
import bn from "../../assets/pieces/bn.svg";
import bp from "../../assets/pieces/bp.svg";
import bq from "../../assets/pieces/bq.svg";
import br from "../../assets/pieces/br.svg";
import wb from "../../assets/pieces/wb.svg";
import wk from "../../assets/pieces/wk.svg";
import wn from "../../assets/pieces/wn.svg";
import wp from "../../assets/pieces/wp.svg";
import wq from "../../assets/pieces/wq.svg";
import wr from "../../assets/pieces/wr.svg";
import { pieceNameVi } from "../../lib/format";

const PIECES: Record<string, string> = {
  wp, wn, wb, wr, wq, wk,
  bp, bn, bb, br, bq, bk,
};

interface PieceIconProps {
  type: string;
  color: "w" | "b";
  className?: string;
}

export function PieceIcon({ type, color, className }: PieceIconProps): React.JSX.Element {
  const src = PIECES[`${color}${type}`] ?? wp;
  return <img src={src} alt={pieceNameVi(type, color)} className={className} draggable={false} />;
}

export function pieceImageSrc(type: string, color: "w" | "b"): string {
  return PIECES[`${color}${type}`] ?? wp;
}
