CREATE TABLE merge_attempts(
 id INTEGER PRIMARY KEY,
 node TEXT NOT NULL,
 task TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
 head TEXT NOT NULL,
 target TEXT NOT NULL,
 revision INTEGER NOT NULL,
 started INTEGER NOT NULL,
 outcome TEXT NOT NULL
);
CREATE INDEX merge_node ON merge_attempts(node,id);
