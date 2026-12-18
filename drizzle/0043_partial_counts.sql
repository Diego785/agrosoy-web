CREATE TABLE "stock_count_products" (
	"count_id" uuid NOT NULL,
	"presentation_id" uuid NOT NULL,
	CONSTRAINT "stock_count_products_count_id_presentation_id_pk" PRIMARY KEY("count_id","presentation_id")
);
--> statement-breakpoint
ALTER TABLE "stock_count_products" ADD CONSTRAINT "stock_count_products_count_id_stock_counts_id_fk" FOREIGN KEY ("count_id") REFERENCES "public"."stock_counts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_count_products" ADD CONSTRAINT "stock_count_products_presentation_id_presentations_id_fk" FOREIGN KEY ("presentation_id") REFERENCES "public"."presentations"("id") ON DELETE no action ON UPDATE no action;