ALTER TABLE provider_limits ADD COLUMN sibling_policy TEXT NOT NULL DEFAULT 'Ask me first'
  CHECK(sibling_policy IN ('Ask me first','Never','Automatically'));
ALTER TABLE provider_limits ADD COLUMN question_minutes INTEGER NOT NULL DEFAULT 15
  CHECK(question_minutes > 0);
