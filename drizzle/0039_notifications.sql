CREATE TABLE "daily_email_runs" (
	"run_date" date PRIMARY KEY NOT NULL,
	"finished_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sent_emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"run_date" date,
	"user_id" uuid NOT NULL,
	"to_address" text NOT NULL,
	"subject" text,
	"status" text DEFAULT 'sending' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sent_emails_daily_have_date" CHECK ("sent_emails"."kind" <> 'daily' or "sent_emails"."run_date" is not null)
);
--> statement-breakpoint
ALTER TABLE "sent_emails" ADD CONSTRAINT "sent_emails_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sent_emails_one_daily_per_user" ON "sent_emails" USING btree ("run_date","user_id") WHERE "sent_emails"."kind" = 'daily';--> statement-breakpoint
CREATE INDEX "sent_emails_created_at_index" ON "sent_emails" USING btree ("created_at");