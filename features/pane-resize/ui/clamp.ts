// Smallest size, in px, a splitter leaves to a pane or its neighbor.
export const MIN = 80;

// lo wins over hi, so a pane never drops below MIN even when there is no room.
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
