ALTER TABLE tasks ADD COLUMN sibling_policy TEXT NOT NULL DEFAULT 'Ask me first';
ALTER TABLE tasks ADD COLUMN parent_task TEXT REFERENCES tasks(id) ON DELETE SET NULL;
ALTER TABLE task_documents ADD COLUMN visibility TEXT NOT NULL DEFAULT 'Descendants';
CREATE TABLE batches(
 id TEXT PRIMARY KEY, planner TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
 request_key TEXT NOT NULL, proposal TEXT NOT NULL, status TEXT NOT NULL, notify TEXT NOT NULL DEFAULT 'all',
 UNIQUE(planner,request_key)
);
CREATE TABLE assignments(
 worker TEXT PRIMARY KEY REFERENCES threads(id) ON DELETE CASCADE,
 batch TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
 brief TEXT NOT NULL, phase TEXT NOT NULL DEFAULT 'Assigned', revision INTEGER NOT NULL DEFAULT 1,
 report TEXT NOT NULL DEFAULT '', unread INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE assignment_openings(
 ticket INTEGER PRIMARY KEY REFERENCES executions(ticket) ON DELETE CASCADE,
 source TEXT NOT NULL, plan TEXT NOT NULL, version INTEGER NOT NULL
);
CREATE TABLE assignment_wakes(
 thread TEXT PRIMARY KEY REFERENCES threads(id) ON DELETE CASCADE, reason TEXT NOT NULL
);
CREATE TABLE document_grants(
 source TEXT NOT NULL, name TEXT NOT NULL, recipient TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, worker TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
 mode TEXT NOT NULL, version INTEGER NOT NULL, snapshot TEXT,
 PRIMARY KEY(source,name,recipient,scope),
 FOREIGN KEY(source,name) REFERENCES task_documents(task,name) ON DELETE CASCADE
);
CREATE TABLE access_requests(
 id TEXT PRIMARY KEY, worker TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
 source TEXT NOT NULL, name TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Pending',
 FOREIGN KEY(source,name) REFERENCES task_documents(task,name) ON DELETE CASCADE
);
CREATE UNIQUE INDEX one_pending_access ON access_requests(worker,source,name) WHERE status='Pending';
CREATE TABLE assignment_reports(
 worker TEXT NOT NULL REFERENCES assignments(worker) ON DELETE CASCADE,
 revision INTEGER NOT NULL, phase TEXT NOT NULL, body TEXT NOT NULL,
 PRIMARY KEY(worker,revision)
);
