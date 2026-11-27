ALTER TABLE "delivery_note_lines" ADD COLUMN "lot_id" uuid;--> statement-breakpoint
ALTER TABLE "delivery_notes" ADD COLUMN "warehouse_id" uuid;--> statement-breakpoint
ALTER TABLE "delivery_notes" ADD COLUMN "from_technician" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "delivery_note_lines" ADD CONSTRAINT "delivery_note_lines_lot_id_lots_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."lots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_notes" ADD CONSTRAINT "delivery_notes_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;