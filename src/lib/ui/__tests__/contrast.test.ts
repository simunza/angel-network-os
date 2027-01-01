import { describe, expect, it } from "vitest";
import { readableTextColor } from "../contrast";

function relativeLuminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * channel(n >> 16) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255)
  );
}

function contrastRatio(bg: string, fg: string): number {
  const l1 = relativeLuminance(bg);
  const l2 = relativeLuminance(fg);
  const [bright, dark] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (bright + 0.05) / (dark + 0.05);
}

describe("readableTextColor", () => {
  it("picks white text on dark brand colors and black text on light ones", () => {
    expect(readableTextColor("#1E4D3B")).toBe("#ffffff");
    expect(readableTextColor("#000000")).toBe("#ffffff");
    expect(readableTextColor("#ffffff")).toBe("#000000");
    expect(readableTextColor("#FACC15")).toBe("#000000");
    expect(readableTextColor("#86EFAC")).toBe("#000000");
  });

  it("guarantees at least 4.5:1 WCAG AA contrast across sampled RGB colors", () => {
    let lowest = Infinity;
    for (let r = 0; r <= 255; r += 17) {
      for (let g = 0; g <= 255; g += 17) {
        for (let b = 0; b <= 255; b += 17) {
          const hex = `#${r.toString(16).padStart(2, "0")}${g
            .toString(16)
            .padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
          const fg = readableTextColor(hex);
          const ratio = contrastRatio(hex, fg);
          if (ratio < lowest) lowest = ratio;
        }
      }
    }
    expect(lowest).toBeGreaterThanOrEqual(4.5);
  });
});
