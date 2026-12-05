// Values in Tree Site query strings and links (?style=, sliders): parsed and written the same way
// everywhere. Pure.
import { STYLE_NAMES, type StyleName } from '@casmo/tree.js';

/** Whether `value` (e.g. a ?style= parameter) names a built-in Style. */
export function isStyle(value: string | null | undefined): value is StyleName {
  return value != null && (STYLE_NAMES as readonly string[]).includes(value);
}

/** A slider value for a URL: at most 3 decimals, no trailing zeros. */
export const decimal = (value: number): string => String(Math.round(value * 1000) / 1000);
