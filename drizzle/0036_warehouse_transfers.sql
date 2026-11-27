CREATE TABLE "warehouse_transfer_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transfer_id" uuid NOT NULL,
	"lot_id" uuid NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"received_quantity" numeric(12, 3),
	CONSTRAINT "warehouse_transfer_lines_quantity_positive" CHECK ("warehouse_transfer_lines"."quantity" > 0),
	CONSTRAINT "warehouse_transfer_lines_received_range" CHECK ("warehouse_transfer_lines"."received_quantity" is null or ("warehouse_transfer_lines"."received_quantity" >= 0 and "warehouse_transfer_lines"."received_quantity" <= "warehouse_transfer_lines"."quantity"))
);
--> statement-breakpoint
CREATE TABLE "warehouse_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" text DEFAULT 'in_transit' NOT NULL,
	"from_warehouse_id" uuid NOT NULL,
	"to_warehouse_id" uuid NOT NULL,
	"shipped_on" date NOT NULL,
	"received_on" date,
	"observations" text,
	"receipt_note" text,
	"shipped_by" text NOT NULL,
	"received_by" text,
	"received_at" timestamp with time zone,
	"void_reason" text,
	"voided_by" text,
	"voided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "warehouse_transfers_two_warehouses" CHECK ("warehouse_transfers"."from_warehouse_id" <> "warehouse_transfers"."to_warehouse_id"),
	CONSTRAINT "warehouse_transfers_voided_have_reason" CHECK ("warehouse_transfers"."status" <> 'voided' or "warehouse_transfers"."void_reason" is not null)
);
--> statement-breakpoint
ALTER TABLE "warehouse_transfer_lines" ADD CONSTRAINT "warehouse_transfer_lines_transfer_id_warehouse_transfers_id_fk" FOREIGN KEY ("transfer_id") REFERENCES "public"."warehouse_transfers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_transfer_lines" ADD CONSTRAINT "warehouse_transfer_lines_lot_id_lots_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."lots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_transfers" ADD CONSTRAINT "warehouse_transfers_from_warehouse_id_warehouses_id_fk" FOREIGN KEY ("from_warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_transfers" ADD CONSTRAINT "warehouse_transfers_to_warehouse_id_warehouses_id_fk" FOREIGN KEY ("to_warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "warehouse_transfer_lines_transfer_id_index" ON "warehouse_transfer_lines" USING btree ("transfer_id");--> statement-breakpoint
CREATE INDEX "warehouse_transfers_status_index" ON "warehouse_transfers" USING btree ("status");