CREATE TABLE trusted_github_organizations(login TEXT PRIMARY KEY NOT NULL);
CREATE TABLE organization_revision(id INTEGER PRIMARY KEY CHECK(id=1), revision TEXT NOT NULL);
