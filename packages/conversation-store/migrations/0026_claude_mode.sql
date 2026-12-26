ALTER TABLE sessions ADD COLUMN claude_mode TEXT;
UPDATE sessions SET claude_mode='manual' WHERE agent='claude';
