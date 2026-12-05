/**
 * Compute the edit that turns `prev` into `next` as "press Backspace N times, then type X".
 * Works on grapheme-ish code points so emoji and accented characters delete as one unit.
 * This lets the native iOS keyboard (autocorrect, dictation, IMEs, any language) drive the Mac.
 */
export function textDiff(prev: string, next: string): { backspaces: number; insert: string } {
  const a = [...prev];
  const b = [...next];
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return { backspaces: a.length - i, insert: b.slice(i).join("") };
}

/**
 * Diff for the live-typing field, which keeps an invisible sentinel character so that Backspace
 * on an "empty" field still produces an input event. The sentinel is ignored wherever the caret
 * put it; deleting the sentinel itself means "Backspace on the Mac".
 */
export function sentinelDiff(prev: string, next: string, sentinel: string): { backspaces: number; insert: string } {
  const strip = (s: string) => s.split(sentinel).join("");
  const a = strip(prev);
  const b = strip(next);
  const d = textDiff(a, b);
  const sentinelsBefore = prev.split(sentinel).length - 1;
  const sentinelsAfter = next.split(sentinel).length - 1;
  if (d.backspaces === 0 && !d.insert && sentinelsAfter < sentinelsBefore) return { backspaces: 1, insert: "" };
  return d;
}
