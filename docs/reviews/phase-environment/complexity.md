# Agent environment variables · Code complexity

**Passed** by the independent complexity reviewer on 2026-12-26. Source tree `d99adf5`, based on `5a469a8`.

Settings → Agents owns the editor. ⌘K reuses it. The parser normalizes rules, the store checks revisions and consent, and the provider paths resolve the current rules when launching.

Minor maintenance consideration — a caller that omits the policy source receives the safe minimum but ignores configured rules. The provider integration owner should extend the fixture checks with each new launch path. This requirement is recorded in the [testing guide](../../testing.md#provider-environment).

All 15 focused tests passed. The reviewer inspected the approved walkthrough and browser tests. They did not independently run Chrome or live clients.
