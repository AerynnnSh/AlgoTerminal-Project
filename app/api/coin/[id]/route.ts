import { coin, reply, similar } from "@/lib/provider";
import { validId } from "@/lib/normalize";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!validId(id)) return reply();
  const q = new URL(request.url).searchParams;
  return reply(await (q.has("similar") ? similar : coin)(id, q.has("refresh")));
}
