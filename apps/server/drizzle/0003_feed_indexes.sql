DROP INDEX "content_source_score";--> statement-breakpoint
CREATE INDEX "content_source_score_desc" ON "content_items" USING btree ("source_score" DESC NULLS LAST,"id");