CREATE TABLE "product_lines" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"name" text NOT NULL,
	"comparison_name" text NOT NULL,
	"is_agrochemical" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "product_lines_comparison_name_key" ON "product_lines" USING btree ("comparison_name");--> statement-breakpoint
-- The two lines every product has today, by the value it already holds, before the key that checks it (D70).
INSERT INTO "product_lines" ("id", "name", "comparison_name", "is_agrochemical") VALUES
	('agrochemicals', 'Agroquímicos', 'agroquimicos', true),
	('fertilizers', 'Fertilizantes', 'fertilizantes', false);--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_line_product_lines_id_fk" FOREIGN KEY ("line") REFERENCES "public"."product_lines"("id") ON DELETE no action ON UPDATE no action;