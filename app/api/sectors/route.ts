import { reply, sectorRotation } from "@/lib/provider";
export async function GET() {
  return reply(await sectorRotation());
}
