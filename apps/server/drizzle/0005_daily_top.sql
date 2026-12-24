CREATE TYPE "public"."daily_top_send_status" AS ENUM('sent', 'failed', 'blocked');--> statement-breakpoint
CREATE TYPE "public"."daily_top_state" AS ENUM('not_asked', 'on', 'off');--> statement-breakpoint
CREATE TYPE "public"."daily_top_status" AS ENUM('candidate', 'approved', 'sending', 'sent', 'skipped');--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_top_sends" (
	"send_date" date NOT NULL,
	"user_id" uuid NOT NULL,
	"status" "daily_top_send_status" NOT NULL,
	"error" text,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "daily_top_sends_send_date_user_id_pk" PRIMARY KEY("send_date","user_id")
);
--> statement-breakpoint
CREATE TABLE "daily_tops" (
	"send_date" date PRIMARY KEY NOT NULL,
	"read_date" date NOT NULL,
	"content_id" uuid,
	"status" "daily_top_status" DEFAULT 'candidate' NOT NULL,
	"rejected" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"chosen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "daily_top" "daily_top_state" DEFAULT 'not_asked' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "daily_top_asked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "can_message" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "can_message_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "welcome_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_top_sends" ADD CONSTRAINT "daily_top_sends_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_tops" ADD CONSTRAINT "daily_tops_content_id_content_items_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."content_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_tops" ADD CONSTRAINT "daily_tops_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "daily_top_sends_time" ON "daily_top_sends" USING btree ("sent_at");--> statement-breakpoint
CREATE INDEX "daily_tops_content" ON "daily_tops" USING btree ("content_id");--> statement-breakpoint
CREATE INDEX "ucv_first_seen" ON "user_content_views" USING btree ("first_seen_at");