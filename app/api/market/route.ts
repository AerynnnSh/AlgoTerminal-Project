import { dashboard, reply } from "@/lib/provider";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  return reply(
    await dashboard(q.get("feed") ?? "market", q.has("refresh"), q.get("ids")),
  );
}
