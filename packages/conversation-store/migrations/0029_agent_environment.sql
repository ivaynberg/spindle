CREATE TABLE agent_environment (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  patterns TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
INSERT INTO agent_environment (id) VALUES (1);
