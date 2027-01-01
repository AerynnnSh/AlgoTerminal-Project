import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type BitgetCredentials = {
  apiKey: string;
  secret: string;
  passphrase: string;
};
export type KeyRing = { version: number; keys: Map<number, Buffer> };
export type Sealed = {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
};
type Scope = { userId: string; id: string };

function decode(value: unknown) {
  if (typeof value !== "string" || value.length !== 44) return null;
  const bytes = Buffer.from(value, "base64");
  return bytes.length === 32 && bytes.toString("base64") === value
    ? bytes
    : null;
}
export function keyRing(
  env: Record<string, string | undefined>,
): KeyRing | null {
  const current = env.EXCHANGE_CREDENTIAL_ENCRYPTION_KEY;
  const key = decode(current);
  const version = Number(env.EXCHANGE_CREDENTIAL_KEY_VERSION || 1);
  if (
    !key ||
    !Number.isInteger(version) ||
    version < 1 ||
    version > 2147483647 ||
    current === env.AUTH_SECRET
  )
    return null;
  const keys = new Map([[version, key]]);
  try {
    const previous = JSON.parse(env.EXCHANGE_CREDENTIAL_PREVIOUS_KEYS || "{}");
    if (!previous || Array.isArray(previous) || typeof previous !== "object")
      return null;
    for (const [v, encoded] of Object.entries(previous)) {
      const bytes = decode(encoded);
      if (
        !bytes ||
        !Number.isInteger(+v) ||
        +v < 1 ||
        +v >= version ||
        keys.has(+v) ||
        encoded === env.AUTH_SECRET
      )
        return null;
      keys.set(+v, bytes);
    }
    return { version, keys };
  } catch {
    return null;
  }
}
function context(scope: Scope, version: number) {
  return Buffer.from(
    JSON.stringify(["bitget", scope.userId, scope.id, version]),
  );
}
export function seal(
  fields: BitgetCredentials,
  scope: Scope,
  ring: KeyRing,
): Sealed {
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    ring.keys.get(ring.version)!,
    iv,
    { authTagLength: 16 },
  );
  cipher.setAAD(context(scope, ring.version));
  const raw = Buffer.from(JSON.stringify(fields));
  try {
    const ciphertext = Buffer.concat([cipher.update(raw), cipher.final()]);
    return {
      keyVersion: ring.version,
      iv: iv.toString("base64"),
      ciphertext: ciphertext.toString("base64"),
      authTag: cipher.getAuthTag().toString("base64"),
    };
  } finally {
    raw.fill(0);
  }
}
export function unlock(
  record: Sealed,
  scope: Scope,
  ring: KeyRing,
): BitgetCredentials {
  const key = ring.keys.get(record.keyVersion);
  if (!key) throw Error("Missing key version");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(record.iv, "base64"),
    { authTagLength: 16 },
  );
  decipher.setAAD(context(scope, record.keyVersion));
  decipher.setAuthTag(Buffer.from(record.authTag, "base64"));
  const raw = decipher.update(record.ciphertext, "base64");
  try {
    decipher.final();
    return JSON.parse(raw.toString("utf8"));
  } finally {
    raw.fill(0);
  }
}
