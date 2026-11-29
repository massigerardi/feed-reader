// The daily token cap (SET-06): the most tokens analysis may book per device-local day, over every
// provider. 200,000 unless the user changes it (D-14).
export const DEFAULT_DAILY_CAP = 200_000;

// The smallest cap the user can set: the largest booking (about 15,000 tokens, a full request to a
// non-default model) always fits it.
export const MIN_DAILY_CAP = 20_000;
