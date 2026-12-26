CREATE TABLE attachments(thread TEXT NOT NULL REFERENCES threads(id), id TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY(thread,id));
