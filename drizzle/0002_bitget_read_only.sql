CREATE TABLE "exchange_attempts" (
	"bucket" varchar(64) PRIMARY KEY NOT NULL,
	"until_ms" bigint NOT NULL,
	"attempts" integer NOT NULL,
	CONSTRAINT "positive_attempts" CHECK ("exchange_attempts"."attempts">0)
);
--> statement-breakpoint
CREATE TABLE "exchange_connections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"exchange" text DEFAULT 'bitget' NOT NULL,
	"label" text DEFAULT 'Bitget Spot' NOT NULL,
	"ciphertext" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"key_version" integer NOT NULL,
	"permissions" text[] NOT NULL,
	"connected_at_ms" bigint NOT NULL,
	"synced_at_ms" bigint NOT NULL,
	"retry_at_ms" bigint NOT NULL,
	"last_error" text,
	"sync_failed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "bitget_spot" CHECK ("exchange_connections"."exchange"='bitget' AND "exchange_connections"."label"='Bitget Spot'),
	CONSTRAINT "sealed_credential" CHECK ("exchange_connections"."key_version">0 AND length("exchange_connections"."iv")=16 AND length("exchange_connections"."auth_tag")=24 AND length("exchange_connections"."ciphertext") BETWEEN 32 AND 4096),
	CONSTRAINT "exchange_times" CHECK ("exchange_connections"."connected_at_ms">0 AND "exchange_connections"."synced_at_ms">0 AND "exchange_connections"."retry_at_ms">0),
	CONSTRAINT "exchange_error_code" CHECK ("exchange_connections"."last_error" in ('invalid','clock','access','unsafe','limited','provider','history','key','incomplete'))
);
--> statement-breakpoint
CREATE TABLE "exchange_holdings" (
	"connection_id" uuid NOT NULL,
	"coin" varchar(32) NOT NULL,
	"amount" numeric NOT NULL,
	"cost_usdt" numeric,
	"manual_average_usd" numeric,
	CONSTRAINT "exchange_holdings_connection_id_coin_pk" PRIMARY KEY("connection_id","coin"),
	CONSTRAINT "exchange_coin" CHECK ("exchange_holdings"."coin" ~ '^[A-Z0-9][A-Z0-9._-]{0,31}$'),
	CONSTRAINT "exchange_balance" CHECK ("exchange_holdings"."amount">0 AND "exchange_holdings"."amount"<1e30 AND scale("exchange_holdings"."amount")<=24),
	CONSTRAINT "exchange_cost" CHECK ("exchange_holdings"."cost_usdt">0 AND "exchange_holdings"."cost_usdt"<1e33),
	CONSTRAINT "exchange_override" CHECK ("exchange_holdings"."manual_average_usd">0 AND "exchange_holdings"."manual_average_usd"<1e15 AND scale("exchange_holdings"."manual_average_usd")<=14)
);
--> statement-breakpoint
ALTER TABLE "exchange_connections" ADD CONSTRAINT "exchange_connections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exchange_holdings" ADD CONSTRAINT "exchange_holdings_connection_id_exchange_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."exchange_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exchange_attempt_expiry" ON "exchange_attempts" USING btree ("until_ms");--> statement-breakpoint
CREATE UNIQUE INDEX "one_exchange_per_owner" ON "exchange_connections" USING btree ("user_id","exchange");