ALTER TABLE task_documents ADD COLUMN writer TEXT;
CREATE TABLE document_subscriptions(
  thread TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  task TEXT NOT NULL,
  name TEXT NOT NULL,
  version INTEGER NOT NULL,
  PRIMARY KEY(thread,task,name),
  FOREIGN KEY(task,name) REFERENCES task_documents(task,name) ON DELETE CASCADE
);
