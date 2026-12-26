# Agent environment variables · Software architecture

**Passed** by the independent architecture reviewer on 2026-12-26. Source tree `d99adf5`, based on `5a469a8`.

Settings owns the server-wide policy. Shared parsing, revision checks, explicit full-access consent and SQLite persistence keep rules consistent. The settings API returns patterns and revision, never resolved values. ⌘K reuses the editor without bypassing confirmation. Sessions, discovery and background requests read the current rules at launch. Running processes retain their existing environment.

Workspace boundaries and 15 focused tests passed. No blocking findings. Live CLI compatibility remains part of release verification. Unrestricted access includes credentials by design.
