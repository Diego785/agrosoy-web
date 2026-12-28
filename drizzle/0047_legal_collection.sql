CREATE TABLE "agreement_installments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agreement_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"due_on" date NOT NULL,
	"kind" text NOT NULL,
	"usd_amount" numeric(14, 2) NOT NULL,
	CONSTRAINT "agreement_installments_amount_positive" CHECK ("agreement_installments"."usd_amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "agreement_interest_periods" (
	"agreement_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"campaign_id" uuid NOT NULL,
	"from_on" date NOT NULL,
	"through_on" date NOT NULL,
	"days" integer NOT NULL,
	"base_usd" numeric(14, 2) NOT NULL,
	"computed_usd" numeric(14, 2) NOT NULL,
	"charged_usd" numeric(14, 2) NOT NULL,
	CONSTRAINT "agreement_interest_periods_agreement_id_position_pk" PRIMARY KEY("agreement_id","position")
);
--> statement-breakpoint
CREATE TABLE "legal_case_campaigns" (
	"case_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"interest_from" date NOT NULL,
	"interest_until" date,
	CONSTRAINT "legal_case_campaigns_case_id_campaign_id_pk" PRIMARY KEY("case_id","campaign_id")
);
--> statement-breakpoint
CREATE TABLE "legal_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"opened_on" date NOT NULL,
	"rate_percent" numeric(4, 2) NOT NULL,
	"exchange_rate" numeric(10, 4) NOT NULL,
	"stage" text,
	"file_number" text,
	"filed_on" date,
	"lawyer" text,
	"notes" text,
	"closed_on" date,
	"close_reason" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "legal_interest" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"charge_id" uuid,
	"from_on" date NOT NULL,
	"through_on" date NOT NULL,
	"days" integer NOT NULL,
	"computed_usd" numeric(14, 2) NOT NULL,
	"charged_usd" numeric(14, 2) NOT NULL,
	"void_reason" text,
	"voided_by" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "legal_interest_days_in_order" CHECK ("legal_interest"."through_on" > "legal_interest"."from_on")
);
--> statement-breakpoint
CREATE TABLE "payment_agreements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"agreed_on" date NOT NULL,
	"capital_usd" numeric(14, 2) NOT NULL,
	"interest_usd" numeric(14, 2) NOT NULL,
	"interest_owed_usd" numeric(14, 2) NOT NULL,
	"projected_usd" numeric(14, 2) NOT NULL,
	"interest_through" date NOT NULL,
	"interest_reason" text,
	"adjustment_charge_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"notes" text,
	"status" text DEFAULT 'active' NOT NULL,
	"cancelled_on" date,
	"cancel_reason" text,
	"cancelled_by" text,
	"given_back_usd" numeric(14, 2),
	"given_back_charge_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_agreements_cancelled_have_reason" CHECK ("payment_agreements"."status" <> 'cancelled' or ("payment_agreements"."cancel_reason" is not null and "payment_agreements"."cancelled_on" is not null))
);
--> statement-breakpoint
ALTER TABLE "agreement_installments" ADD CONSTRAINT "agreement_installments_agreement_id_payment_agreements_id_fk" FOREIGN KEY ("agreement_id") REFERENCES "public"."payment_agreements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreement_interest_periods" ADD CONSTRAINT "agreement_interest_periods_agreement_id_payment_agreements_id_fk" FOREIGN KEY ("agreement_id") REFERENCES "public"."payment_agreements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreement_interest_periods" ADD CONSTRAINT "agreement_interest_periods_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_case_campaigns" ADD CONSTRAINT "legal_case_campaigns_case_id_legal_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."legal_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_case_campaigns" ADD CONSTRAINT "legal_case_campaigns_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_cases" ADD CONSTRAINT "legal_cases_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_interest" ADD CONSTRAINT "legal_interest_case_id_legal_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."legal_cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_interest" ADD CONSTRAINT "legal_interest_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_interest" ADD CONSTRAINT "legal_interest_charge_id_charges_id_fk" FOREIGN KEY ("charge_id") REFERENCES "public"."charges"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_agreements" ADD CONSTRAINT "payment_agreements_case_id_legal_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."legal_cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agreement_installments_agreement_id_index" ON "agreement_installments" USING btree ("agreement_id");--> statement-breakpoint
CREATE INDEX "legal_cases_customer_id_index" ON "legal_cases" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "legal_interest_case_id_index" ON "legal_interest" USING btree ("case_id");--> statement-breakpoint
CREATE INDEX "payment_agreements_case_id_index" ON "payment_agreements" USING btree ("case_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_agreements_one_active" ON "payment_agreements" USING btree ("case_id") WHERE "payment_agreements"."status" = 'active';