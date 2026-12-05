// Scroll-driven animations (ViewTimeline) aren't in this TypeScript version's DOM types yet.
// Used by Glassy UI's refraction code, which checks for it before use.
declare class ViewTimeline extends AnimationTimeline {
  constructor(options?: { axis?: "block" | "inline" | "x" | "y"; subject?: Element; inset?: string });
  readonly source: Element | null;
  readonly subject: Element | null;
  readonly startOffset: CSSNumericValue;
  readonly endOffset: CSSNumericValue;
}
