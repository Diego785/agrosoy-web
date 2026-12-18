ALTER TABLE "travel_expenses" ADD COLUMN "corrected_by" uuid;--> statement-breakpoint
ALTER TABLE "travel_expenses" ADD COLUMN "corrected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "travel_expenses" ADD CONSTRAINT "travel_expenses_corrected_by_users_id_fk" FOREIGN KEY ("corrected_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;