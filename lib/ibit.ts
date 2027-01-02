export interface IbitDay {
  date: string;
  usd: number | null;
  btc: number | null;
  estimated: boolean;
  held: number | null;
  heldEstimated: boolean;
}
export interface IbitSnapshot {
  days: IbitDay[];
  generatedAt: number | null;
  price: number | null;
  aum: number | null;
  inconsistent: boolean;
  excessBtc: number | null;
  funds: { symbol: string; usd: number | null }[];
  combined: number | null;
  streak: { side: "Inflow" | "Outflow" | "Flat" | "Unknown"; length: number };
  net: { usd: number | null; btc: number | null; estimated: boolean };
}
export function flowStreak(
  days: Pick<IbitDay, "usd">[],
): IbitSnapshot["streak"] {
  const latest = days.at(-1)?.usd;
  if (latest == null) return { side: "Unknown", length: 0 };
  if (!latest) return { side: "Flat", length: 0 };
  let length = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    const usd = days[i].usd;
    if (usd === null || Math.sign(usd) !== Math.sign(latest)) break;
    length++;
  }
  return { side: latest > 0 ? "Inflow" : "Outflow", length };
}
export function net15(days: Pick<IbitDay, "usd" | "btc" | "estimated">[]) {
  const rows = days.slice(-15);
  function sum(field: "usd" | "btc") {
    if (rows.length < 15 || rows.some((row) => row[field] === null))
      return null;
    return rows.reduce((acc, row) => acc + row[field]!, 0);
  }
  return {
    usd: sum("usd"),
    btc: sum("btc"),
    estimated: rows.some((row) => row.estimated),
  };
}
export function walkBack(
  days: Omit<IbitDay, "held" | "heldEstimated">[],
  anchor: number | null,
): IbitDay[] {
  let held = anchor,
    estimated = false;
  return [...days]
    .reverse()
    .map((day) => {
      const result = {
        ...day,
        held,
        heldEstimated: held !== null && estimated,
      };
      if (day.btc === null || held === null || held - day.btc < 0) held = null;
      else held -= day.btc;
      estimated ||= day.estimated;
      return result;
    })
    .reverse();
}
