ALTER TABLE tasks ADD COLUMN badge TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX task_badge ON tasks(badge);
