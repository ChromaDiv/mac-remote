// Stroke icons (24×24). Hand-drawn paths in a Lucide-like style; no icon dependency.
const P: Record<string, string> = {
  trackpad: "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z M12 15v4",
  keyboard: "M3 7h18v10H3z M7 10h.01 M11 10h.01 M15 10h.01 M19 10h.01 M7 14h10",
  media: "M8 5v14l11-7z",
  browser: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M3 12h18 M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z",
  apps: "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z",
  power: "M12 3v9 M6.4 6.4a8 8 0 1 0 11.2 0",
  clipboard: "M9 4h6v3H9z M7 5H5v16h14V5h-2",
  peek: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  presenter: "M3 4h18 M4 4v11h16V4 M12 15v5 M8 20h8",
  snippets: "M4 6h16 M4 12h10 M4 18h7 M17 15l3 3-3 3",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1c.5.4 1.1.8 1.7 1L11 21h4l.4-2.6c.6-.2 1.2-.6 1.7-1l2.4 1 2-3.4z",
  more: "M5 12h.01 M12 12h.01 M19 12h.01",
  play: "M7 4v16l13-8z",
  pause: "M7 4h4v16H7z M13 4h4v16h-4z",
  playpause: "M4 5v14l8-7z M15 5v14 M19 5v14",
  next: "M5 5v14l9-7z M18 5v14",
  prev: "M19 5v14l-9-7z M6 5v14",
  back10: "M3 12a9 9 0 1 0 3-6.7 M3 4v5h5 M10 10v5 M14 10h1.5a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H14a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1z",
  fwd10: "M21 12a9 9 0 1 1-3-6.7 M21 4v5h-5 M8 10v5 M12 10h1.5a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H12a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1z",
  volume: "M4 9h4l5-4v14l-5-4H4z M16.5 8.5a5 5 0 0 1 0 7 M19 6a8.5 8.5 0 0 1 0 12",
  mute: "M4 9h4l5-4v14l-5-4H4z M17 9l5 6 M22 9l-5 6",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4",
  sunDim: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M12 4v1 M12 19v1 M5 12h1 M18 12h1",
  fullscreen: "M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  up: "M5 15l7-7 7 7",
  down: "M5 9l7 7 7-7",
  reload: "M20 12a8 8 0 1 1-2.3-5.7 M20 4v5h-5",
  plus: "M12 5v14 M5 12h14",
  x: "M6 6l12 12 M18 6L6 18",
  lock: "M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  display: "M3 5h18v11H3z M8 20h8 M12 16v4",
  restart: "M3 12a9 9 0 1 0 3-6.7 M3 4v5h5",
  send: "M4 12l16-8-6 16-2.5-6.5z",
  download: "M12 4v11 M7 10l5 5 5-5 M5 20h14",
  copy: "M8 8h12v12H8z M4 16V4h12",
  air: "M12 2l3 7h-6z M12 9v6 M8 22h8 M12 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  timer: "M12 8v5l3 2 M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M10 1h4",
  square: "M5 5h14v14H5z",
  edit: "M4 20h4L19 9l-4-4L4 16z",
  trash: "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13",
  grip: "M9 6h.01 M15 6h.01 M9 12h.01 M15 12h.01 M9 18h.01 M15 18h.01",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  eyeOff: "M3 3l18 18 M10.6 5.1A9.6 9.6 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4 M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7c1.8 0 3.4-.5 4.7-1.3",
  qr: "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h2v2h-2z M18 14h2 M14 18h2v2 M18 18h2v2h-2",
  paste: "M9 4h6v3H9z M7 5H5v16h6 M13 11h7v10h-7z",
  check: "M5 12l5 5L20 7",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M20 20l-4-4",
  tab: "M3 8h7l2-3h9v14H3z",
  zoomIn: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M20 20l-4-4 M8 11h6 M11 8v6",
  zoomOut: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M20 20l-4-4 M8 11h6",
  home: "M3 11l9-7 9 7 M5 10v10h14V10",
  hand: "M8 13V5.5a1.5 1.5 0 0 1 3 0V12 M11 11.5V4a1.5 1.5 0 0 1 3 0v7.5 M14 11V5.5a1.5 1.5 0 0 1 3 0V14 M8 13l-1.6-1.6a1.6 1.6 0 0 0-2.3 2.3L8 18c1.3 1.6 3 3 5.5 3 3.5 0 5.5-2.5 5.5-6V9.5a1.5 1.5 0 0 0-3 0",
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 22, className, strokeWidth = 1.9 }: { name: IconName; size?: number; className?: string; strokeWidth?: number }) {
  const filled = name === "play" || name === "next" || name === "prev" || name === "media" || name === "pause";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={P[name]} />
    </svg>
  );
}
