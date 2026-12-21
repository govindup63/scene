CREATE TABLE "reader_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"kind" text,
	"base_url" text,
	"model" text,
	"api_key_encrypted" text,
	"key_last4" text,
	"transcription_model" text,
	"monthly_token_limit" bigint,
	"last_test_at" timestamp with time zone,
	"last_test_ok" boolean,
	"last_test_message" text
);
--> statement-breakpoint
CREATE TABLE "reader_usage" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text,
	"user_id" text,
	"feature" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "reader_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "reader_enabled_by" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "reader_enabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reader_usage" ADD CONSTRAINT "reader_usage_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_usage" ADD CONSTRAINT "reader_usage_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reader_usage_created_at_idx" ON "reader_usage" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_reader_enabled_by_user_id_fk" FOREIGN KEY ("reader_enabled_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;