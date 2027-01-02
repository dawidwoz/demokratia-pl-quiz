/**
 * The shape of the logo in a 32 by 32 square: a start, a route with a soft double bend and a ring at its
 * end. Everything in the app that draws the logo reads it from here; whoever draws it picks the colour.
 *
 * Keep this file free of imports and of types other than `as const`: scripts/check-ui-tokens.mjs loads it as
 * JavaScript to compare it with public/icon.svg.
 */
export const LOGO_MARK = {
  size: 32,
  route: { d: 'M7 26C19 26 11 8 19.5 8', width: 4 },
  ring: { x: 24, y: 8, radius: 4.25, width: 3.5 },
  start: { x: 7, y: 26, radius: 3.5 },
} as const;
