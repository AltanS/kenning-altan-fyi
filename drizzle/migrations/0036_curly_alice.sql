CREATE TABLE "course_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" text NOT NULL,
	"version" integer NOT NULL,
	"exercise_id" text,
	"reason" text NOT NULL,
	"text" text,
	"state" text DEFAULT 'open' NOT NULL,
	"reporter_user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_at" timestamp with time zone,
	CONSTRAINT "course_reports_reason_check" CHECK (reason in ('language', 'insult', 'copied', 'other')),
	CONSTRAINT "course_reports_state_check" CHECK ((state = 'open' and done_at is null) or (state = 'done' and done_at is not null)),
	CONSTRAINT "course_reports_text_check" CHECK (char_length(text) <= 500)
);
--> statement-breakpoint
CREATE TABLE "shared_courses" (
	"course_id" text NOT NULL,
	"version" integer NOT NULL,
	"user_id" integer NOT NULL,
	"public_name" text,
	"lang" text NOT NULL,
	"level" text NOT NULL,
	"explain_in" text NOT NULL,
	"title" text NOT NULL,
	"goal" text NOT NULL,
	"body" jsonb,
	"bytes" integer NOT NULL,
	"licence" text NOT NULL,
	"licence_agreed_at" timestamp with time zone NOT NULL,
	"content_hash" text NOT NULL,
	"state" text NOT NULL,
	"reason" text,
	"shared_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" integer,
	"read_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shared_courses_pk" PRIMARY KEY("course_id","version"),
	CONSTRAINT "shared_courses_state_check" CHECK (state in ('waiting', 'public', 'refused', 'withdrawn', 'taken-down', 'replaced')),
	CONSTRAINT "shared_courses_body_check" CHECK ((state = 'withdrawn') = (body is null)),
	CONSTRAINT "shared_courses_read_by_check" CHECK (read_by is null or decided_at is not null)
);
--> statement-breakpoint
ALTER TABLE "course_reports" ADD CONSTRAINT "course_reports_reporter_user_id_users_id_fk" FOREIGN KEY ("reporter_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_reports" ADD CONSTRAINT "course_reports_course_fk" FOREIGN KEY ("course_id","version") REFERENCES "public"."shared_courses"("course_id","version") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shared_courses" ADD CONSTRAINT "shared_courses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shared_courses" ADD CONSTRAINT "shared_courses_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "course_reports_course_idx" ON "course_reports" USING btree ("course_id","version");--> statement-breakpoint
CREATE INDEX "course_reports_open_idx" ON "course_reports" USING btree ("created_at") WHERE state = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "shared_courses_one_public_idx" ON "shared_courses" USING btree ("course_id") WHERE state = 'public';--> statement-breakpoint
CREATE UNIQUE INDEX "shared_courses_one_waiting_idx" ON "shared_courses" USING btree ("course_id") WHERE state = 'waiting';--> statement-breakpoint
CREATE UNIQUE INDEX "shared_courses_content_idx" ON "shared_courses" USING btree ("content_hash") WHERE state in ('waiting', 'public', 'refused', 'taken-down');--> statement-breakpoint
CREATE INDEX "shared_courses_user_idx" ON "shared_courses" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "shared_courses_state_idx" ON "shared_courses" USING btree ("state","decided_at");