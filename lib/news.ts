export const categories = ["Macro", "Crypto", "Markets"] as const;
export type Category = (typeof categories)[number];
export interface Story {
  title: string;
  link: string;
  published: number;
  summary: string;
  image: string | null;
  source: string;
  category: Category;
}
export interface NewsSnapshot {
  stories: (Story & { id: string })[];
  sources: {
    name: string;
    count: number;
    status: "Live" | "Cached" | "Unavailable";
    updatedAt: number | null;
  }[];
}

export function newsSelection(params: Pick<URLSearchParams, "get">) {
  const category =
    categories.find((c) => c === params.get("category")) ?? "All";
  const article = params.get("article");
  return {
    category,
    article:
      article === null || /^[0-9a-f]{24}$/.test(article) ? article : "invalid",
  };
}
