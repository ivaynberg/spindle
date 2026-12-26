ALTER TABLE threads ADD COLUMN wake INTEGER;
--> statement-breakpoint
ALTER TABLE threads ADD COLUMN settled INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE checkouts ADD COLUMN restore TEXT;
