/**
 * An iPhone 18 Pro Max: thin titanium frame, the smaller Dynamic Island (about 16.6 mm of a
 * 77 mm wide phone, versus 20 mm on the 17 Pro Max), status bar and home indicator. Everything
 * is sized in container units, so it looks right at any width.
 *
 * status="overlay": the status bar floats over the content (the content leaves room for it).
 * status="dark" | "light": a status-bar strip sits above the content, for app screenshots.
 */
export function IPhone({
  children,
  status = "overlay",
  className = "",
  shadow = "shadow-[0_24px_40px_-14px_rgb(0_0_0/0.65)]",
}: {
  children: React.ReactNode;
  status?: "overlay" | "dark" | "light";
  className?: string;
  shadow?: string;
}) {
  const light = status === "light";
  const bar = (
    <div
      className={`pointer-events-none flex h-[13cqw] items-center justify-between px-[8.5cqw] pt-[1.4cqw] text-[4.4cqw] font-semibold ${light ? "text-[#111]" : "text-white"} ${
        status === "overlay" ? "absolute inset-x-0 top-0 z-20" : light ? "bg-[#f0f1f5]" : "bg-[#06070b]"
      }`}
    >
      <span className="tabular-nums">9:41</span>
      <span className="flex items-center gap-[1.3cqw]">
        <svg viewBox="0 0 18 12" className="h-[2.8cqw]" fill="currentColor" aria-hidden>
          <rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" /><rect x="10" y="3" width="3" height="9" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" />
        </svg>
        <svg viewBox="0 0 16 12" className="h-[2.8cqw]" fill="currentColor" aria-hidden>
          <path d="M8 2.2c2.3 0 4.4.9 6 2.4l1.3-1.4A10.6 10.6 0 0 0 8 .3 10.6 10.6 0 0 0 .7 3.2L2 4.6a8.6 8.6 0 0 1 6-2.4zm0 3.7c1.3 0 2.5.5 3.4 1.3l1.3-1.4A6.8 6.8 0 0 0 8 4a6.8 6.8 0 0 0-4.7 1.8l1.3 1.4C5.5 6.4 6.7 5.9 8 5.9zm0 3.6c.5 0 .9.2 1.2.5L8 11.6 6.8 10c.3-.3.7-.5 1.2-.5z" />
        </svg>
        <span className="flex items-center">
          <span className={`flex h-[3.1cqw] w-[6.3cqw] items-center rounded-[1cqw] border-[0.35cqw] p-[0.4cqw] ${light ? "border-black/40" : "border-white/45"}`}>
            <span className="h-full w-[80%] rounded-[0.5cqw] bg-current" />
          </span>
          <span className={`ml-[0.3cqw] h-[1.2cqw] w-[0.45cqw] rounded-r ${light ? "bg-black/40" : "bg-white/45"}`} />
        </span>
      </span>
    </div>
  );

  return (
    <div className={`[container-type:inline-size] ${className}`}>
      <div className={`relative rounded-[16.5cqw] bg-[linear-gradient(145deg,#6b727c,#2b3139_30%,#1b2027_65%,#565d67)] p-[2.2cqw] ring-1 ring-black/60 ${shadow}`}>
        {/* side buttons: action button, volume up and down, power, camera control */}
        <span className="absolute -left-[0.9cqw] top-[16%] h-[4.5%] w-[1.1cqw] rounded-l-[0.6cqw] bg-[#4a515a]" />
        <span className="absolute -left-[0.9cqw] top-[24%] h-[8.5%] w-[1.1cqw] rounded-l-[0.6cqw] bg-[#4a515a]" />
        <span className="absolute -left-[0.9cqw] top-[34.5%] h-[8.5%] w-[1.1cqw] rounded-l-[0.6cqw] bg-[#4a515a]" />
        <span className="absolute -right-[0.9cqw] top-[27%] h-[13%] w-[1.1cqw] rounded-r-[0.6cqw] bg-[#4a515a]" />
        <span className="absolute -right-[0.7cqw] top-[58%] h-[7%] w-[0.9cqw] rounded-r-[0.5cqw] bg-[#3f464f]" />
        <div className={`relative overflow-hidden rounded-[14.3cqw] ring-1 ring-black ${status === "overlay" ? "aspect-[9/19.5] bg-[#10151b]" : light ? "bg-[#f0f1f5]" : "bg-[#06070b]"}`}>
          {bar}
          {/* Dynamic Island, iPhone 18 Pro size */}
          <div className="pointer-events-none absolute left-1/2 top-[2.9cqw] z-30 flex h-[7.6cqw] w-[23cqw] -translate-x-1/2 items-center justify-end rounded-full bg-black pr-[2cqw]">
            <span className="h-[2.5cqw] w-[2.5cqw] rounded-full bg-[radial-gradient(circle_at_35%_35%,#2b3a55,#0b0f16_70%)]" />
          </div>
          {children}
          {/* Screenshots have no home-indicator area of their own: give them iOS's bottom inset. */}
          {status !== "overlay" && <div className="h-[7cqw]" />}
          <div className={`pointer-events-none absolute bottom-[2.3cqw] left-1/2 z-20 h-[1.3cqw] w-[33cqw] -translate-x-1/2 rounded-full ${light ? "bg-black/70" : "bg-white/75"}`} />
        </div>
      </div>
    </div>
  );
}
