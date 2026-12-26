ALTER TABLE sessions ADD COLUMN working_since INTEGER;
-- Keep the clock across queue promotion, dispatch and sibling waits.
CREATE TRIGGER working_transition AFTER UPDATE OF working, preparation ON sessions
WHEN OLD.working != NEW.working OR
 (json_extract(OLD.preparation,'$.failed') = 1 AND coalesce(json_extract(NEW.preparation,'$.failed'),0) = 0)
BEGIN
 UPDATE sessions SET working_since = CASE WHEN NEW.working THEN cast(unixepoch('subsec')*1000 AS INTEGER) END WHERE thread=NEW.thread;
END;
CREATE TRIGGER working_resumed AFTER UPDATE OF state ON executions
WHEN OLD.state IN ('approval','review') AND NEW.state NOT IN ('approval','review')
BEGIN
 UPDATE sessions SET working_since=cast(unixepoch('subsec')*1000 AS INTEGER) WHERE thread=NEW.thread;
END;
CREATE TRIGGER working_woken AFTER UPDATE OF wake ON threads
WHEN OLD.wake > 0 AND coalesce(NEW.wake,0)=0
BEGIN
 UPDATE sessions SET working_since=max(working_since,min(OLD.wake,cast(unixepoch('subsec')*1000 AS INTEGER))) WHERE thread=NEW.id;
END;
