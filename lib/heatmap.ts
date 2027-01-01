export type Period = "day" | "week";
export type Rect = { x: number; y: number; width: number; height: number };
export function squarify<T extends { cap: number | null }>(
  assets: T[],
  width: number,
  height: number,
) {
  const entries = assets
    .filter((a) => a.cap !== null && Number.isFinite(a.cap) && a.cap > 0)
    .sort((a, b) => b.cap! - a.cap!);
  if (!(width > 0 && height > 0 && entries.length)) return [];
  const factor = (width * height) / entries.reduce((sum, a) => sum + a.cap!, 0);
  const sizes = entries.map((a) => a.cap! * factor);
  const tiles: (Rect & { asset: T })[] = [];
  let x = 0,
    y = 0,
    start = 0;
  // Pack a strip along the shorter side while the worst aspect ratio improves.
  while (start < entries.length) {
    const vertical = width >= height;
    const side = Math.min(width, height);
    let end = start,
      sum = 0,
      worst = Infinity;
    while (end < entries.length) {
      const next = sum + sizes[end];
      const thickness = next / side;
      const score = Math.max(
        sizes[start] / (thickness * thickness),
        (thickness * thickness) / sizes[end],
      );
      if (score > worst) break;
      sum = next;
      worst = score;
      end++;
    }
    const thickness =
      end === entries.length ? Math.max(width, height) : sum / side;
    let offset = 0;
    for (let i = start; i < end; i++) {
      const length = i === end - 1 ? side - offset : sizes[i] / thickness;
      tiles.push({
        asset: entries[i],
        x: vertical ? x : x + offset,
        y: vertical ? y + offset : y,
        width: vertical ? thickness : length,
        height: vertical ? length : thickness,
      });
      offset += length;
    }
    if (vertical) {
      x += thickness;
      width -= thickness;
    } else {
      y += thickness;
      height -= thickness;
    }
    start = end;
  }
  return tiles;
}
export const limits = { day: 10, week: 25 };
export function heatColor(value: number | null, period: Period, dark: boolean) {
  const level = Math.min(1, Math.abs(value ?? 0) / limits[period]);
  const base = dark ? [52, 55, 54] : [231, 233, 230];
  const target = (value ?? 0) < 0 ? [180, 40, 65] : [0, 118, 86];
  const rgb = base.map((v, i) => Math.round(v + (target[i] - v) * level));
  const luminance = rgb.reduce((sum, n, i) => {
    const c = n / 255;
    return (
      sum +
      [0.2126, 0.7152, 0.0722][i] *
        (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    );
  }, 0);
  return {
    backgroundColor: "rgb(" + rgb.join(",") + ")",
    color: luminance > 0.179 ? "#000" : "#fff",
  };
}
