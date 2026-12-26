ALTER TABLE threads ADD COLUMN draft TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX thread_draft ON threads(draft);
