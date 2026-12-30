import { notFound } from "next/navigation";
import { validId } from "@/lib/normalize";
import { Detail } from "@/components/Detail";

export default async function Coin({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!validId(id)) notFound();
  return <Detail key={id} id={id} />;
}
