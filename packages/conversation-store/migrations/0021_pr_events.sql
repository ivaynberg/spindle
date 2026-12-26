CREATE TABLE pr_poll (seconds INTEGER NOT NULL, revision INTEGER NOT NULL);
INSERT INTO pr_poll VALUES(-1,0);
CREATE TABLE pr_events (
 task TEXT NOT NULL, repo TEXT NOT NULL, number INTEGER NOT NULL,
 identity TEXT NOT NULL, body TEXT NOT NULL, unread INTEGER NOT NULL,
 PRIMARY KEY(task,repo,number,identity),
 FOREIGN KEY(task,repo,number) REFERENCES task_pulls(task,repo,number) ON DELETE CASCADE
);
CREATE INDEX pr_identity ON pr_events(repo,number,identity);
CREATE INDEX pr_unread ON pr_events(unread) WHERE unread=1;
