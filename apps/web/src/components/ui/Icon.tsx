// Icon Lucide dùng chung: một bộ duy nhất, file .svg gốc trong
// src/assets/icons/ (ISC, xem apps/web/ASSETS.md). Render SVG INLINE
// (import ?raw) để stroke="currentColor" kế thừa đúng CSS color của
// phần tử chứa icon ở cả 2 theme. KHÔNG dùng <img>: SVG trong <img> là
// document riêng, currentColor không kế thừa mà về đen mặc định —
// icon biến mất trên mọi nền tối (xem ARCHITECTURE.md mục lỗi icon).
import arrowRightRaw from "../../assets/icons/arrow-right.svg?raw";
import chevronLeftRaw from "../../assets/icons/chevron-left.svg?raw";
import chevronRightRaw from "../../assets/icons/chevron-right.svg?raw";
import chevronsLeftRaw from "../../assets/icons/chevrons-left.svg?raw";
import chevronsRightRaw from "../../assets/icons/chevrons-right.svg?raw";
import copyRaw from "../../assets/icons/copy.svg?raw";
import downloadRaw from "../../assets/icons/download.svg?raw";
import eyeRaw from "../../assets/icons/eye.svg?raw";
import flagRaw from "../../assets/icons/flag.svg?raw";
import handshakeRaw from "../../assets/icons/handshake.svg?raw";
import historyRaw from "../../assets/icons/history.svg?raw";
import hourglassRaw from "../../assets/icons/hourglass.svg?raw";
import lightbulbRaw from "../../assets/icons/lightbulb.svg?raw";
import logInRaw from "../../assets/icons/log-in.svg?raw";
import logOutRaw from "../../assets/icons/log-out.svg?raw";
import messageSquareRaw from "../../assets/icons/message-square.svg?raw";
import moonRaw from "../../assets/icons/moon.svg?raw";
import pauseRaw from "../../assets/icons/pause.svg?raw";
import playRaw from "../../assets/icons/play.svg?raw";
import refreshCcwRaw from "../../assets/icons/refresh-ccw.svg?raw";
import repeatRaw from "../../assets/icons/repeat.svg?raw";
import saveRaw from "../../assets/icons/save.svg?raw";
import searchRaw from "../../assets/icons/search.svg?raw";
import sunRaw from "../../assets/icons/sun.svg?raw";
import timerRaw from "../../assets/icons/timer.svg?raw";
import trash2Raw from "../../assets/icons/trash-2.svg?raw";
import trophyRaw from "../../assets/icons/trophy.svg?raw";
import userRaw from "../../assets/icons/user.svg?raw";
import usersRaw from "../../assets/icons/users.svg?raw";
import volume2Raw from "../../assets/icons/volume-2.svg?raw";
import volumeXRaw from "../../assets/icons/volume-x.svg?raw";
import wifiOffRaw from "../../assets/icons/wifi-off.svg?raw";
import xRaw from "../../assets/icons/x.svg?raw";
import zapRaw from "../../assets/icons/zap.svg?raw";

const ICONS = {
  "arrow-right": arrowRightRaw,
  "chevron-left": chevronLeftRaw,
  "chevron-right": chevronRightRaw,
  "chevrons-left": chevronsLeftRaw,
  "chevrons-right": chevronsRightRaw,
  copy: copyRaw,
  download: downloadRaw,
  eye: eyeRaw,
  flag: flagRaw,
  handshake: handshakeRaw,
  history: historyRaw,
  hourglass: hourglassRaw,
  lightbulb: lightbulbRaw,
  "log-in": logInRaw,
  "log-out": logOutRaw,
  "message-square": messageSquareRaw,
  moon: moonRaw,
  pause: pauseRaw,
  play: playRaw,
  "refresh-ccw": refreshCcwRaw,
  repeat: repeatRaw,
  save: saveRaw,
  search: searchRaw,
  sun: sunRaw,
  timer: timerRaw,
  "trash-2": trash2Raw,
  trophy: trophyRaw,
  user: userRaw,
  users: usersRaw,
  "volume-2": volume2Raw,
  "volume-x": volumeXRaw,
  "wifi-off": wifiOffRaw,
  x: xRaw,
  zap: zapRaw,
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  className,
}: {
  name: IconName;
  className?: string;
}): React.JSX.Element {
  return (
    <span
      aria-hidden="true"
      className={className ?? "icon"}
      dangerouslySetInnerHTML={{ __html: ICONS[name] }} // SVG Lucide nội bộ, tin cậy.
    />
  );
}
