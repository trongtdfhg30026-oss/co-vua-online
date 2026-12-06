/**
 * Avatar huấn luyện viên vẽ bằng SVG hình học đơn giản (mặt robot thân
 * thiện, màu nhấn của hệ thống). Tự vẽ trong code, không lấy ảnh ngoài
 * hay bắt chước tranh của bất kỳ trang cờ vua nào.
 */
export function CoachAvatar({ size = 48 }: { size?: number }): React.JSX.Element {
  return (
    <svg
      className="coach-avatar"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label="Huấn luyện viên"
    >
      <line x1="24" y1="10" x2="24" y2="4" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="24" cy="4" r="2.5" fill="var(--accent)" />
      <rect x="4" y="21" width="4" height="10" rx="2" fill="var(--accent)" />
      <rect x="40" y="21" width="4" height="10" rx="2" fill="var(--accent)" />
      <rect x="8" y="10" width="32" height="30" rx="9" fill="var(--accent)" />
      <circle cx="18" cy="23" r="3" fill="var(--on-accent)" />
      <circle cx="30" cy="23" r="3" fill="var(--on-accent)" />
      <path
        d="M18 31 Q24 36 30 31"
        stroke="var(--on-accent)"
        strokeWidth="2.5"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}
