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
  stories: Story[];
  sources: {
    name: string;
    count: number;
    status: "Live" | "Cached" | "Unavailable";
    updatedAt: number | null;
  }[];
}
