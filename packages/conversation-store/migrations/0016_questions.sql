CREATE TABLE questions(
 id TEXT PRIMARY KEY, asker TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
 target TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
 body TEXT NOT NULL, deadline INTEGER NOT NULL, delivered INTEGER NOT NULL DEFAULT 0,
 answer TEXT, state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','answered','expired','closed'))
);
CREATE UNIQUE INDEX one_wait ON questions(asker) WHERE state IN ('open','answered');
CREATE INDEX question_deadlines ON questions(deadline) WHERE state='open';
ALTER TABLE sessions ADD COLUMN question_alert TEXT;
