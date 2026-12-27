/** Falling arcs shorten with each bounce. Audio and animation use the same impacts. */
export const DIE_IMPACTS_MS = [0, 310, 505, 630, 710] as const;
export const DIE_SETTLE_MS = DIE_IMPACTS_MS[DIE_IMPACTS_MS.length - 1]!;
export const DIE_ANIMATION_MS = DIE_SETTLE_MS + 520;
