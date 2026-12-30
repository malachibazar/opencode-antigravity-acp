# Trust and data flow review

**Scope: December 30, 2026.** This review covers the origin of the upstream 0.9.2 package, the plugin's main data paths, the fork's defaults and the Desktop integration. It does not certify the software, Google's CLI, every dependency or future commits. No live customer conversation or Google inference was needed for the checks.

## Origin and execution

The 39 files in the installed upstream package matched the npm tarball and [source commit](https://github.com/AnotiaWang/opencode-antigravity-acp/tree/fab030b3ec3d2decbfb07463827f4dfac6546b54). The tarball matched npm's published integrity value. npm lists a GitHub Actions publisher and provenance metadata. File equality establishes which code was installed; it says nothing about the publisher's future behavior.

The fork removes the compiled Electron bundle, Vite build and automatic npm release workflow. The runtime dependency `diff` is pinned to 8.0.4. OpenCode provides plugin and Effect APIs. Review the [manifest](package.json) and [lockfile](bun.lock) when updating.

The [Desktop interface](gui/plugin.toml) requests only `server-rpc`. It can call the server plugin, including operations that change sharing. The [server plugin](src/index.ts) runs with OpenCode's user privileges. It sees session hooks, including context cleanup for other providers. Disabling the Desktop UI or turning off Code Mode does not isolate the server code. Remove the plugin from the configuration to stop loading it.

## Data paths and decisions

- **Google and the local CLI.** [The ACP client](src/acp-client.ts) spawns `agy` over standard input/output. Google sign-in stays with the CLI. The child inherits the process environment, with selected Google variables removed for OAuth. `AGY_BIN` changes which executable runs. Use a trusted executable and a limited environment. The plugin requests disabled telemetry for ACP; prompts and model inputs still go to Google's service.
- **Conversations.** [The handoff logic](src/history-sanitizer.ts) can forward bounded visible text from a conversation when changing providers or rebuilding a session. Current inputs can include attachments. [Optional preambles](src/preamble.ts) can add local text. Treat all of this as data sent to the selected provider. Use a fresh conversation for unrelated or sensitive work.
- **Files and permissions.** [Session startup](src/session-bridge.ts) requests Ask by default and passes only explicitly configured extra directories. The upstream implementation also added sibling worktrees. Ask governs approval requests reported by `agy`; it is not operating-system isolation. The explicit sandbox flag is off by default. Existing CLI rules, environment variables and configuration can change behavior. Prefer a separate OS account or isolated development environment for sensitive work.
- **Tool access.** [Pure ACP](src/bridge-mcp-passthrough.ts) suppresses the OpenCode relay, including custom host tools. Enabling Code Mode shares eligible tools, tool descriptions and selected host instructions. Direct MCP selection is independent and persisted under a fork-specific key. Selected local servers can run configured commands; selected remote servers can receive requests through the [loopback relay](src/mcp-relay.ts). Review the actual services and their permissions before enabling either path. Antigravity's own integrations remain available.
- **Local state.** The bridge stores native session references, context synchronization information, model metadata and sharing choices in OpenCode storage. It can read Antigravity's local conversation databases for [usage and checkpoint information](src/agy-usage-db.ts) and [subagent progress](src/agy-subagent-transcript.ts). [Debug tool logging](src/debug-tools-log.ts) is opt-in and can include sensitive snippets. Keep it off for private work.
- **Startup and quota.** Cached or bundled models populate the picker. Loading the server and rendering the composer no longer prewarm `agy`. Model reload, quota requests and actual ACP turns can launch the CLI. Quota checks in the Desktop menu require a click.

## Verification and limits

The tests use fake ACP processes and simulated Desktop controls to check defaults, explicit sharing, session changes and stale replies. A separate OpenCode 2.7.0 server check exercised provider registration and the state, approval and Code Mode RPCs with the real CLI disabled. Desktop 2.7.0 recognized the manifest. These checks do not demonstrate live inference, account quota accuracy or every interaction in the graphical app.

Report concerns privately to the fork maintainer. Omit credentials, customer data and private transcripts from reports.
