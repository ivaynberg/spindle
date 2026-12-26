ALTER TABLE threads ADD COLUMN title TEXT;
--> statement-breakpoint
CREATE TABLE checkouts(thread TEXT REFERENCES threads(id),repo TEXT,branch TEXT,base TEXT,PRIMARY KEY(thread,repo));
