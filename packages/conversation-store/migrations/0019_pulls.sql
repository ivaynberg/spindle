CREATE TABLE task_pulls(
 task TEXT REFERENCES tasks(id) ON DELETE CASCADE,
 repo TEXT NOT NULL, number INTEGER NOT NULL, snapshot TEXT NOT NULL,
 PRIMARY KEY(task,repo,number)
);
CREATE TABLE pending_pulls(
 task TEXT REFERENCES tasks(id) ON DELETE CASCADE,
 repo TEXT NOT NULL, branch TEXT NOT NULL, head TEXT NOT NULL, target TEXT NOT NULL, parent INTEGER, repository TEXT NOT NULL,
 PRIMARY KEY(task,repo,branch)
);
