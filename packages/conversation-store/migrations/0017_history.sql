CREATE TABLE search_pending(thread TEXT PRIMARY KEY, first_position INTEGER NOT NULL);
INSERT INTO search_pending SELECT id,1 FROM threads;
CREATE TRIGGER search_append AFTER INSERT ON events BEGIN
  INSERT INTO search_pending VALUES(new.thread,new.position)
  ON CONFLICT(thread) DO UPDATE SET first_position=min(first_position,new.position);
END;
CREATE TABLE search_messages(id INTEGER PRIMARY KEY,thread TEXT NOT NULL,position INTEGER NOT NULL,sender TEXT NOT NULL,at_ms INTEGER NOT NULL,UNIQUE(thread,position));
CREATE VIRTUAL TABLE search_text USING fts5(body,tokenize='trigram');
CREATE TRIGGER search_remove AFTER DELETE ON search_messages BEGIN
  DELETE FROM search_text WHERE rowid=old.id;
END;
CREATE TRIGGER search_purge AFTER DELETE ON threads BEGIN
  DELETE FROM search_messages WHERE thread=old.id;
  DELETE FROM search_pending WHERE thread=old.id;
END;
