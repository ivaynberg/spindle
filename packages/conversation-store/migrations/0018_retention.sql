CREATE TABLE result_retention(id INTEGER PRIMARY KEY CHECK(id=1), days INTEGER NOT NULL CHECK(days>0), revision INTEGER NOT NULL);
INSERT INTO result_retention VALUES(1,7,0);

-- Older tools had no timestamp. Use the first recorded turn end after
-- each call, or allow a full retention period from upgrade for unfinished turns.
CREATE INDEX retention_turn_ends ON events(thread,position)
WHERE json_extract(body,'$.kind') IN ('done','failure');
UPDATE events SET body=json_set(body,'$.atMs',coalesce(
  (SELECT json_extract(e.body,'$.atMs') FROM events e
   WHERE e.thread=events.thread AND e.position>events.position
   AND json_extract(e.body,'$.kind') IN ('done','failure')
   ORDER BY e.position LIMIT 1),CAST(unixepoch('subsec')*1000 AS INTEGER)))
WHERE json_extract(body,'$.kind') IN ('tool','toolEnd') AND json_type(body,'$.result')='text'
AND json_extract(body,'$.atMs') IS NULL;

DROP INDEX retention_turn_ends;
CREATE INDEX result_completion ON events(json_extract(body,'$.atMs'))
WHERE json_extract(body,'$.kind') IN ('tool','toolEnd') AND json_type(body,'$.result')='text';
