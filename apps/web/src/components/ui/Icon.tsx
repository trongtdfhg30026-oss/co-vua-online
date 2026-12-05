// Icon Lucide dùng chung: một bộ duy nhất, file .svg gốc trong
// src/assets/icons/ (ISC, xem apps/web/ASSETS.md). Dùng <img> vì SVG
// Lucide dùng stroke="currentColor" nên vẫn theo màu chữ của nút chứa nó.
import chevronLeftUrl from "../../assets/icons/chevron-left.svg";
import chevronRightUrl from "../../assets/icons/chevron-right.svg";
import copyUrl from "../../assets/icons/copy.svg";
import eyeUrl from "../../assets/icons/eye.svg";
import flagUrl from "../../assets/icons/flag.svg";
import handshakeUrl from "../../assets/icons/handshake.svg";
import historyUrl from "../../assets/icons/history.svg";
import hourglassUrl from "../../assets/icons/hourglass.svg";
import logInUrl from "../../assets/icons/log-in.svg";
import logOutUrl from "../../assets/icons/log-out.svg";
import messageSquareUrl from "../../assets/icons/message-square.svg";
import moonUrl from "../../assets/icons/moon.svg";
import refreshCcwUrl from "../../assets/icons/refresh-ccw.svg";
import repeatUrl from "../../assets/icons/repeat.svg";
import searchUrl from "../../assets/icons/search.svg";
import sunUrl from "../../assets/icons/sun.svg";
import timerUrl from "../../assets/icons/timer.svg";
import trophyUrl from "../../assets/icons/trophy.svg";
import userUrl from "../../assets/icons/user.svg";
import usersUrl from "../../assets/icons/users.svg";
import volume2Url from "../../assets/icons/volume-2.svg";
import volumeXUrl from "../../assets/icons/volume-x.svg";
import wifiOffUrl from "../../assets/icons/wifi-off.svg";
import xUrl from "../../assets/icons/x.svg";
import zapUrl from "../../assets/icons/zap.svg";

const ICONS = {
  "chevron-left": chevronLeftUrl,
  "chevron-right": chevronRightUrl,
  copy: copyUrl,
  eye: eyeUrl,
  flag: flagUrl,
  handshake: handshakeUrl,
  history: historyUrl,
  hourglass: hourglassUrl,
  "log-in": logInUrl,
  "log-out": logOutUrl,
  "message-square": messageSquareUrl,
  moon: moonUrl,
  "refresh-ccw": refreshCcwUrl,
  repeat: repeatUrl,
  search: searchUrl,
  sun: sunUrl,
  timer: timerUrl,
  trophy: trophyUrl,
  user: userUrl,
  users: usersUrl,
  "volume-2": volume2Url,
  "volume-x": volumeXUrl,
  "wifi-off": wifiOffUrl,
  x: xUrl,
  zap: zapUrl,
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
    <img
      src={ICONS[name]}
      alt=""
      aria-hidden="true"
      className={className ?? "icon"}
      draggable={false}
    />
  );
}
