type Params = Pick<URLSearchParams, "get">;

export function assetQuery(params: Params) {
  const q = params.get("q") ?? "";
  return q.length <= 80 && !/[\p{Cc}\p{Cf}<>]/u.test(q) ? q : "";
}

export function marketView(params: Params) {
  const sort =
    (["rank", "price", "hour", "day", "week", "cap"] as const).find(
      (key) => key === params.get("sort"),
    ) ?? "rank";
  const direction = params.get("dir");
  const asc = direction === "asc" || (direction !== "desc" && sort === "rank");
  const page = params.get("page") ?? "";
  return {
    sort,
    asc,
    requested: /^[1-9]\d{0,2}$/.test(page) ? Number(page) : 1,
  };
}

export function fundingView(params: Params) {
  const sort =
    (["cap", "funding", "oi"] as const).find(
      (key) => key === params.get("sort"),
    ) ?? "cap";
  return { sort, extreme: params.get("extreme") === "1" };
}
export function heatPeriod(params: Params) {
  return params.get("period") === "7d" ? "week" : "day";
}

// Rebuild the destination from a closed set of paths and typed controls.
// Never copy a redirect target or arbitrary query parameters into a link.
export function coinOrigin(raw: string | null) {
  const [path, query] = (raw ?? "").split("?", 2);
  if (!["/", "/favorites", "/funding", "/heatmap"].includes(path)) return "/";
  const params = new URLSearchParams(query);
  const safe = new URLSearchParams();
  if (path === "/heatmap") {
    if (heatPeriod(params) === "week") safe.set("period", "7d");
  } else {
    const q = assetQuery(params);
    if (q) safe.set("q", q);
    if (path === "/funding") {
      const { sort, extreme } = fundingView(params);
      if (sort !== "cap") safe.set("sort", sort);
      if (extreme) safe.set("extreme", "1");
    } else {
      const { sort, asc, requested } = marketView(params);
      if (sort !== "rank") safe.set("sort", sort);
      if (asc !== (sort === "rank")) safe.set("dir", asc ? "asc" : "desc");
      if (requested > 1) safe.set("page", String(requested));
    }
  }
  return path + (safe.size ? "?" + safe : "");
}
