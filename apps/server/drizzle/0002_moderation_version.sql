ALTER TABLE "content_items" ADD COLUMN "moderation_version" text;--> statement-breakpoint
CREATE INDEX "content_moderation_version" ON "content_items" USING btree ("moderation_version");