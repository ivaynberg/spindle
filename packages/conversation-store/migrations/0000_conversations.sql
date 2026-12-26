CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY,title TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS threads(id TEXT PRIMARY KEY,task TEXT REFERENCES tasks(id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sessions(thread TEXT PRIMARY KEY REFERENCES threads(id),agent TEXT,model TEXT,working INTEGER);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS events(thread TEXT REFERENCES threads(id),position INTEGER,body TEXT,PRIMARY KEY(thread,position));
