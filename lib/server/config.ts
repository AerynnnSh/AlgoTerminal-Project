export function authConfigured(env: Record<string, string | undefined>) {
  return [
    "DATABASE_URL",
    "AUTH_SECRET",
    "AUTH_GITHUB_ID",
    "AUTH_GITHUB_SECRET",
  ].every((key) => Boolean(env[key]?.trim()));
}
