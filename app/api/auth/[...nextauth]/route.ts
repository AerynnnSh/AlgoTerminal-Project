import type { NextRequest } from "next/server";
import { accountServices } from "@/lib/server/auth";

function handle(method: "GET" | "POST") {
  return async (request: NextRequest) => {
    try {
      const services = accountServices();
      if (services) return await services.handlers[method](request);
    } catch {
      // Keep server configuration failures private.
    }
    return Response.json({ error: "Sign-in unavailable" }, { status: 503 });
  };
}
export const GET = handle("GET");
export const POST = handle("POST");
