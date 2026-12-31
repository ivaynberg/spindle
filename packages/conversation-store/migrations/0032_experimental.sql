CREATE TABLE experimental (
  id INTEGER PRIMARY KEY CHECK(id=1),
  decision_inbox INTEGER NOT NULL DEFAULT 0 CHECK(decision_inbox IN (0,1)),
  conflict_prediction INTEGER NOT NULL DEFAULT 0 CHECK(conflict_prediction IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 0
);
INSERT INTO experimental(id) VALUES(1);
