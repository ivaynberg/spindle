UPDATE threads SET title=(SELECT title FROM tasks WHERE tasks.id=threads.task) WHERE title IS NULL;
--> statement-breakpoint
ALTER TABLE threads ADD COLUMN auto_title INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE tasks ADD COLUMN title_source TEXT;
