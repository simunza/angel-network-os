function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Black or white text for a #RRGGBB background, always at least 4.5:1. */
export function readableTextColor(hex: string): "#000000" | "#ffffff" {
  const n = parseInt(hex.slice(1), 16);
  const luminance =
    0.2126 * channel(n >> 16) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255);
  return luminance > 0.179 ? "#000000" : "#ffffff";
}
