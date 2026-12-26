# Security policy

Spindle is a developer preview for a single user on a trusted machine. Use the current development version and disposable repositories while [provider checks](docs/release-checklist.md) remain open.

## Report a vulnerability privately

If the repository offers **Security → Report a vulnerability**, use that private form. Otherwise, contact the maintainer through an existing private channel. If you have no private contact, ask for a secure reporting channel without disclosing the issue. Never post exploit details, credentials, private code, or logs in a public issue or pull request.

Include the affected revision, operating system, agent CLI and permission mode, impact, and minimal steps using synthetic data. State whether the issue requires a live provider or GitHub access. Redact launch URLs, browser storage, environment values and repository identities. Avoid attaching a database or a full transcript.

## Before starting a live client

Start Spindle without unrelated credentials. By default, [agent environment rules](docs/settings.md#agent-environment-variables) pass only basic runtime variables. Exact names and wildcards can grant sensitive access to both clients. Confirming `*` grants every inherited variable, including GitHub credentials and Spindle configuration. Removing a rule does not retract access from running processes. Stop those processes and rotate exposed credentials if needed. CLI sign-ins and files can still grant separate authority.

The browser remembers client choices. New Claude Code threads start in Auto mode. Review the selected client and permissions before sending, including on later visits. The opening message may be sent separately for naming. See [provider settings and recovery](docs/agent-integrations.md).

## Trust boundaries

- **Local server.** Keep the server on loopback. Do not expose it through a tunnel, port forward or shared proxy. The one-time URL grants browser access. Stop the server if a link or browser credential leaks. Restarting invalidates server credentials.
- **Agents.** Separate working directories do not enforce filesystem isolation. Only run trusted CLI installations. Check the selected provider, permissions and repository contents before sending. A live agent can read files, run tools and transmit context under its own permissions. Automatic titles can trigger a separate provider request.
- **Repositories.** Only add trusted GitHub owners. Review changes before pushing or approving merges. Use a disposable account or repository for experiments. Treat repository instructions and agent output as untrusted input.
- **Stored data.** Protect `~/.spindle` or your configured `SPINDLE_HOME`, including backups. It can contain SQLite conversations, tool activity, repository copies and workspaces. Browser storage holds preferences, drafts and session credentials. Provider history may persist separately.

If sensitive data was exposed, stop affected processes, revoke or rotate exposed credentials at their issuer, and review provider activity and GitHub changes. Removing a local file does not revoke credentials or erase remote history.

See the [browser access model](docs/architecture.md#local-browser-access) and [agent boundary](docs/architecture.md#cli-and-server-boundary) for design details.
