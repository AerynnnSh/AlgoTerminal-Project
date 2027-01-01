import { createHash } from "node:crypto";
import { sameOriginJson } from "./origin.ts";

export function accountTag(userId: string) {
  return '"' + createHash("sha256").update(userId).digest("hex") + '"';
}

export async function trackerAccess(
  request: Request,
  sessionUser: () => Promise<string | null | undefined>,
) {
  if (request.method === "POST" && !sameOriginJson(request))
    return { status: 403 } as const;
  const userId = await sessionUser();
  if (!userId) return { status: 401 } as const;
  // This custom header only detects stale tabs. Ownership comes from Auth.js.
  if (request.headers.get("X-Account-Key") !== accountTag(userId))
    return { status: 412 } as const;
  return { status: 200, userId } as const;
}
