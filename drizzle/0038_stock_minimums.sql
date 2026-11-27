CREATE TABLE "stock_minimums" (
	"warehouse_id" uuid NOT NULL,
	"presentation_id" uuid NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_minimums_warehouse_id_presentation_id_pk" PRIMARY KEY("warehouse_id","presentation_id"),
	CONSTRAINT "stock_minimums_quantity_positive" CHECK ("stock_minimums"."quantity" > 0)
);
--> statement-breakpoint
ALTER TABLE "stock_minimums" ADD CONSTRAINT "stock_minimums_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_minimums" ADD CONSTRAINT "stock_minimums_presentation_id_presentations_id_fk" FOREIGN KEY ("presentation_id") REFERENCES "public"."presentations"("id") ON DELETE no action ON UPDATE no action;