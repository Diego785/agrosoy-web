CREATE TABLE "lots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"presentation_id" uuid NOT NULL,
	"code" text NOT NULL,
	"comparison_code" text NOT NULL,
	"expires_on" date,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"movement_date" date NOT NULL,
	"kind" text NOT NULL,
	"warehouse_id" uuid,
	"technician_id" uuid,
	"lot_id" uuid NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"source_type" text NOT NULL,
	"source_id" uuid NOT NULL,
	"reverses_movement_id" uuid,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_movements_reversesMovementId_unique" UNIQUE("reverses_movement_id"),
	CONSTRAINT "stock_movements_quantity_not_zero" CHECK ("stock_movements"."quantity" <> 0),
	CONSTRAINT "stock_movements_one_location" CHECK (("stock_movements"."warehouse_id" is null) <> ("stock_movements"."technician_id" is null))
);
--> statement-breakpoint
CREATE TABLE "technician_stock" (
	"technician_id" uuid NOT NULL,
	"lot_id" uuid NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	CONSTRAINT "technician_stock_technician_id_lot_id_pk" PRIMARY KEY("technician_id","lot_id"),
	CONSTRAINT "technician_stock_never_negative" CHECK ("technician_stock"."quantity" >= 0)
);
--> statement-breakpoint
CREATE TABLE "warehouse_stock" (
	"warehouse_id" uuid NOT NULL,
	"lot_id" uuid NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	CONSTRAINT "warehouse_stock_warehouse_id_lot_id_pk" PRIMARY KEY("warehouse_id","lot_id"),
	CONSTRAINT "warehouse_stock_never_negative" CHECK ("warehouse_stock"."quantity" >= 0)
);
--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_presentation_id_presentations_id_fk" FOREIGN KEY ("presentation_id") REFERENCES "public"."presentations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_technician_id_users_id_fk" FOREIGN KEY ("technician_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_lot_id_lots_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."lots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_reverses_movement_id_stock_movements_id_fk" FOREIGN KEY ("reverses_movement_id") REFERENCES "public"."stock_movements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "technician_stock" ADD CONSTRAINT "technician_stock_technician_id_users_id_fk" FOREIGN KEY ("technician_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "technician_stock" ADD CONSTRAINT "technician_stock_lot_id_lots_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."lots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_stock" ADD CONSTRAINT "warehouse_stock_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_stock" ADD CONSTRAINT "warehouse_stock_lot_id_lots_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."lots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lots_presentation_code_key" ON "lots" USING btree ("presentation_id","comparison_code");--> statement-breakpoint
CREATE INDEX "stock_movements_warehouse_id_lot_id_index" ON "stock_movements" USING btree ("warehouse_id","lot_id");--> statement-breakpoint
CREATE INDEX "stock_movements_technician_id_lot_id_index" ON "stock_movements" USING btree ("technician_id","lot_id");--> statement-breakpoint
CREATE INDEX "stock_movements_source_type_source_id_index" ON "stock_movements" USING btree ("source_type","source_id");--> statement-breakpoint
-- The kardex is append-only (D6): corrections are new movements, never edits.
CREATE FUNCTION stock_movements_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'stock_movements is append-only';
END;
$$;--> statement-breakpoint
CREATE TRIGGER stock_movements_append_only BEFORE UPDATE OR DELETE ON "stock_movements"
	FOR EACH ROW EXECUTE FUNCTION stock_movements_append_only();
