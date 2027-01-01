CREATE TABLE "holdings" (
	"user_id" text NOT NULL,
	"coin_id" varchar(125) NOT NULL,
	"amount" numeric NOT NULL,
	"average_usd" numeric NOT NULL,
	CONSTRAINT "holdings_user_id_coin_id_pk" PRIMARY KEY("user_id","coin_id"),
	CONSTRAINT "holding_coin" CHECK ("holdings"."coin_id" ~ '^[a-z0-9][a-z0-9_-]{0,124}$'),
	CONSTRAINT "positive_amount" CHECK ("holdings"."amount">0 AND "holdings"."amount"<1e15 AND scale("holdings"."amount")<=14),
	CONSTRAINT "positive_average" CHECK ("holdings"."average_usd">0 AND "holdings"."average_usd"<1e15 AND scale("holdings"."average_usd")<=14)
);
--> statement-breakpoint
CREATE TABLE "price_alerts" (
	"user_id" text NOT NULL,
	"coin_id" varchar(125) NOT NULL,
	"condition" text NOT NULL,
	"target_usd" numeric NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"triggered_at_ms" bigint,
	CONSTRAINT "price_alerts_user_id_coin_id_condition_target_usd_pk" PRIMARY KEY("user_id","coin_id","condition","target_usd"),
	CONSTRAINT "alert_coin" CHECK ("price_alerts"."coin_id" ~ '^[a-z0-9][a-z0-9_-]{0,124}$'),
	CONSTRAINT "alert_direction" CHECK ("price_alerts"."condition" IN ('above','below')),
	CONSTRAINT "positive_target" CHECK ("price_alerts"."target_usd">0 AND "price_alerts"."target_usd"<1e15 AND scale("price_alerts"."target_usd")<=14)
);
--> statement-breakpoint
ALTER TABLE "holdings" ADD CONSTRAINT "holdings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_alerts" ADD CONSTRAINT "price_alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;