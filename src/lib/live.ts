/** How often an open page checks whether anything changed. Quiet exchanges are checked less and less, up to a minute apart. */
export const FIRST_WAIT_MS = 15_000;
export const LONGEST_WAIT_MS = 60_000;

export const nextWait = (wait: number, changed: boolean) => (changed ? FIRST_WAIT_MS : Math.min(wait * 2, LONGEST_WAIT_MS));

/** Moves a wait up to a fifth either way, so pages opened at the same moment don't all ask together. `chance` is 0 to 1. */
export const spread = (wait: number, chance: number) => Math.round(wait * (0.8 + 0.4 * chance));
