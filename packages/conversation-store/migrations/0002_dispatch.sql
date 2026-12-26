ALTER TABLE sessions ADD COLUMN dispatched INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
UPDATE sessions SET dispatched=1 WHERE working=1 AND agent!='fixture';
