export function sameOriginJson(request: Request) {
  const host = request.headers.get("host");
  return (
    !!host &&
    request.headers.get("origin") ===
      `${new URL(request.url).protocol}//${host}` &&
    request.headers.get("content-type")?.split(";")[0] === "application/json"
  );
}
