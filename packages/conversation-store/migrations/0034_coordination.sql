ALTER TABLE experimental ADD COLUMN coordination INTEGER NOT NULL DEFAULT 0
 CHECK(coordination IN (0,1) AND coordination<=conflict_prediction);
CREATE TABLE conflict_notices (
 id TEXT PRIMARY KEY,
 task TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
 first TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
 second TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
 repo TEXT NOT NULL, path TEXT NOT NULL, base TEXT NOT NULL, line INTEGER NOT NULL,
 first_vote TEXT, second_vote TEXT, decision TEXT,
 resolved INTEGER NOT NULL DEFAULT 0,
 CHECK(first<>second),
 CHECK(first_vote IN (first,second)),
 CHECK(second_vote IN (first,second)),
 CHECK(decision IN (first,second))
);
CREATE UNIQUE INDEX active_overlap ON conflict_notices(task,first,second,repo,path,base,line) WHERE resolved=0;
