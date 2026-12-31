CREATE TABLE user_decisions (
 id TEXT PRIMARY KEY,
 thread TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
 request_key TEXT NOT NULL,
 question TEXT NOT NULL,
 created INTEGER NOT NULL,
 answer TEXT,
 UNIQUE(thread, request_key)
);
CREATE UNIQUE INDEX pending_decision ON user_decisions(thread) WHERE answer IS NULL;
