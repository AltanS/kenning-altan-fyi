CREATE TABLE "sync_rows" (
	"user_id" integer NOT NULL,
	"collection" text NOT NULL,
	"row_id" text NOT NULL,
	"seq" bigint NOT NULL,
	"lamport" bigint NOT NULL,
	"device_id" text NOT NULL,
	"row_updated_at" bigint NOT NULL,
	"deleted" boolean NOT NULL,
	"payload" jsonb,
	"payload_bytes" integer NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sync_rows_pk" PRIMARY KEY("user_id","collection","row_id"),
	CONSTRAINT "sync_rows_collection_check" CHECK (collection in ('lists', 'listItems', 'notes', 'favorites', 'history', 'documents', 'profile', 'items', 'reviews')),
	CONSTRAINT "sync_rows_tombstone_check" CHECK (deleted = (payload is null))
);
--> statement-breakpoint
CREATE TABLE "sync_users" (
	"user_id" integer PRIMARY KEY NOT NULL,
	"epoch" uuid DEFAULT gen_random_uuid() NOT NULL,
	"last_seq" bigint DEFAULT 0 NOT NULL,
	"row_count" integer DEFAULT 0 NOT NULL,
	"payload_bytes" bigint DEFAULT 0 NOT NULL,
	"carried_over_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sync_rows" ADD CONSTRAINT "sync_rows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_users" ADD CONSTRAINT "sync_users_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sync_rows_user_seq_idx" ON "sync_rows" USING btree ("user_id","seq");