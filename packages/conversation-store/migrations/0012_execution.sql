CREATE TABLE provider_limits (
  id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL,
  codex INTEGER NOT NULL CHECK(codex>0), claude INTEGER NOT NULL CHECK(claude>0),
  fixture INTEGER NOT NULL CHECK(fixture>0)
);
INSERT INTO provider_limits VALUES(1,0,20,20,20);
CREATE TABLE executions (
  ticket INTEGER PRIMARY KEY AUTOINCREMENT,
  thread TEXT UNIQUE NOT NULL REFERENCES sessions(thread) ON DELETE CASCADE,
  queued INTEGER NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('user','sibling')),
  state TEXT NOT NULL CHECK(state IN ('pending','running','interrupted','approval','review')),
  approval TEXT,
  followup INTEGER NOT NULL DEFAULT 0
);
INSERT INTO executions(thread,queued,source,state)
SELECT thread,coalesce((SELECT json_extract(body,'$.atMs') FROM events WHERE events.thread=sessions.thread AND json_extract(body,'$.kind')='user' ORDER BY position DESC LIMIT 1),0),
'user', CASE WHEN dispatched THEN 'interrupted' ELSE 'pending' END
FROM sessions WHERE working ORDER BY rowid;
