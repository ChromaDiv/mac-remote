"use client";
import { useEffect, useState } from "react";
import { GITHUB_REPO } from "@/lib/site";

/** Star count next to the GitHub button, once it has loaded. */
export function GitHubStars() {
  const [stars, setStars] = useState<number | null>(null);
  useEffect(() => {
    fetch(`https://api.github.com/repos/${GITHUB_REPO}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => typeof j?.stargazers_count === "number" && setStars(j.stargazers_count))
      .catch(() => {});
  }, []);
  if (stars === null) return null;
  return (
    <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-white/12 px-2 py-0.5 text-[13px] font-semibold tabular-nums text-white/85">
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor" aria-hidden><path d="M8 .9l2.2 4.6 5 .7-3.6 3.5.9 5L8 12.3 3.5 14.7l.9-5L.8 6.2l5-.7z" /></svg>
      {stars.toLocaleString()}
      <span className="sr-only">stars</span>
    </span>
  );
}
