-- Each Spindle database belongs to one trusted user.
CREATE TABLE pins (
  position INTEGER PRIMARY KEY,
  task TEXT UNIQUE REFERENCES tasks(id) ON DELETE CASCADE,
  thread TEXT UNIQUE REFERENCES threads(id) ON DELETE CASCADE,
  CHECK ((task IS NULL) <> (thread IS NULL))
);
