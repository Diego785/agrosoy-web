CREATE TABLE "expense_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"technician_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"position" text,
	"work_zone" text,
	"cash_advance" numeric(12, 2) DEFAULT '0' NOT NULL,
	"observations" text,
	"return_reason" text,
	"submitted_by" uuid,
	"submitted_at" timestamp with time zone,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"paid_by" uuid,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_reports_week_starts_monday" CHECK (extract(isodow from "expense_reports"."week_start") = 1),
	CONSTRAINT "expense_reports_cash_advance_not_negative" CHECK ("expense_reports"."cash_advance" >= 0),
	CONSTRAINT "expense_reports_states_have_who" CHECK (("expense_reports"."status" = 'draft' or "expense_reports"."submitted_at" is not null)
        and ("expense_reports"."status" not in ('approved', 'paid') or "expense_reports"."approved_at" is not null)
        and ("expense_reports"."status" <> 'paid' or "expense_reports"."paid_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "travel_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"expense_date" date NOT NULL,
	"category" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"paid_by" text DEFAULT 'technician' NOT NULL,
	"vehicle_id" uuid,
	"odometer" integer,
	"control_code" text,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "travel_expenses_amount_positive" CHECK ("travel_expenses"."amount" > 0),
	CONSTRAINT "travel_expenses_vehicle_costs_have_vehicle" CHECK (("travel_expenses"."category" in ('vehicle_repairs', 'vehicle_accessories')) = ("travel_expenses"."vehicle_id" is not null)),
	CONSTRAINT "travel_expenses_company_pays_only_vehicles" CHECK ("travel_expenses"."paid_by" = 'technician' or "travel_expenses"."category" in ('vehicle_repairs', 'vehicle_accessories'))
);
--> statement-breakpoint
CREATE TABLE "travel_monthly_limits" (
	"technician_id" uuid PRIMARY KEY NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"comparison_name" text NOT NULL,
	"person_in_charge_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "expense_reports" ADD CONSTRAINT "expense_reports_technician_id_users_id_fk" FOREIGN KEY ("technician_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reports" ADD CONSTRAINT "expense_reports_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reports" ADD CONSTRAINT "expense_reports_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reports" ADD CONSTRAINT "expense_reports_paid_by_users_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_expenses" ADD CONSTRAINT "travel_expenses_report_id_expense_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."expense_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_expenses" ADD CONSTRAINT "travel_expenses_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_monthly_limits" ADD CONSTRAINT "travel_monthly_limits_technician_id_users_id_fk" FOREIGN KEY ("technician_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_monthly_limits" ADD CONSTRAINT "travel_monthly_limits_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_person_in_charge_id_users_id_fk" FOREIGN KEY ("person_in_charge_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "expense_reports_one_per_week" ON "expense_reports" USING btree ("technician_id","week_start");--> statement-breakpoint
CREATE INDEX "expense_reports_status_index" ON "expense_reports" USING btree ("status");--> statement-breakpoint
CREATE INDEX "travel_expenses_report_id_index" ON "travel_expenses" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "travel_expenses_vehicle_id_index" ON "travel_expenses" USING btree ("vehicle_id");--> statement-breakpoint
CREATE INDEX "travel_expenses_expense_date_index" ON "travel_expenses" USING btree ("expense_date");--> statement-breakpoint
CREATE UNIQUE INDEX "vehicles_comparison_name_key" ON "vehicles" USING btree ("comparison_name");--> statement-breakpoint
CREATE INDEX "vehicles_person_in_charge_id_index" ON "vehicles" USING btree ("person_in_charge_id");