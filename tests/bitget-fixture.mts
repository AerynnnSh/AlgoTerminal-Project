import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import {
  exchangeConnections,
  holdings,
  priceAlerts,
  users,
} from "../db/schema.ts";
import type { Transport } from "../lib/server/bitget.ts";
import { keyRing } from "../lib/server/exchangeVault.ts";

export const randomField = () => randomBytes(24).toString("hex");
export const synthetic = () => ({
  apiKey: randomField(),
  secret: randomField(),
  passphrase: randomField(),
});
export const randomKey = () => randomBytes(32).toString("base64");
export const time = Date.now() - 10000;
export const fill = {
  orderId: "1",
  tradeId: "1",
  symbol: "BTCUSDT",
  side: "buy",
  size: "0.125",
  amount: "3500",
  cTime: time,
  feeDetail: { deduction: "no", feeCoin: "BTC", totalFee: "-0.001" },
};
export const bill = {
  billId: "1",
  bizOrderId: "1",
  coin: "BTC",
  businessType: "BUY",
  size: "0.125",
  fees: "-0.001",
  balance: "0.124",
  cTime: time,
};
export const mockBitget: Transport = async (path) => {
  const replies: Record<string, unknown> = {
    "/api/v2/spot/account/info": { userId: "fixture", authorities: ["stor"] },
    "/api/v2/spot/account/assets": [
      {
        coin: "btc",
        available: "0.1",
        frozen: "0.02",
        locked: "0.004",
        limitAvailable: "0.01",
      },
      { coin: "ETH", available: "0.5", frozen: "0", locked: "0" },
      { coin: "OTHER", available: "12", frozen: "0", locked: "0" },
      { coin: "ZERO", available: "0", frozen: "0", locked: "0" },
    ],
    "/api/v2/spot/trade/fills": [fill],
    "/api/v2/spot/account/bills": [bill],
  };
  const data = replies[path.split("?")[0]];
  if (!data) throw Error("Unexpected endpoint");
  return { status: 200, body: { code: "00000", data } };
};

export async function fixture() {
  const pg = new PGlite();
  const db = drizzle(pg);
  const migrate = (name: string) =>
    pg.exec(readFileSync("drizzle/" + name + ".sql", "utf8"));
  await migrate("0000_auth_and_favorites");
  await migrate("0001_manual_portfolio_and_alerts");
  const [owner, other] = await db
    .insert(users)
    .values([{ name: "First" }, { name: "Second" }])
    .returning();
  await db.insert(holdings).values({
    userId: owner.id,
    coinId: "bitcoin",
    amount: "1",
    average: "40",
  });
  await db.insert(priceAlerts).values({
    userId: owner.id,
    coinId: "bitcoin",
    target: "45",
    condition: "above",
  });
  await migrate("0002_bitget_read_only");
  const first = randomKey();
  const services = {
    db,
    sessionUser: async (): Promise<string | null> => owner.id,
    keys: () => keyRing({ EXCHANGE_CREDENTIAL_ENCRYPTION_KEY: first }),
    development: true,
    vercel: false,
    transport: mockBitget,
  };
  async function expire() {
    await db.update(exchangeConnections).set({ retryAt: 1 });
  }
  return { pg, db, owner, other, services, first, expire };
}
