# Development checks

Use Bun 1.5.0. Older Bun releases differ in their Node HTTP stream behavior.

```sh
bun install --frozen-lockfile --ignore-scripts
bun run typecheck
bun test
bun run build
```

Desktop loads `gui/init.ts` directly through `gui/plugin.toml`. The build checks the server and Desktop types and exercises the GUI contract with a simulated host. Keep the package and manifest versions aligned. Use `opencode-desktop --plugin-dir ./gui --plugin-index` to check host discovery on a development installation. Test real provider registration separately with an isolated OpenCode configuration.

Keep authentication in `agy`. Use only the documented ACP interface. Preserve prompt filtering, including the exclusions for `tools.opencode.*` and `session_move`. Never automatically retry quota, permission, or authentication failures. Loading another provider must not start an ACP process or relay. Keep tool sharing opt-in and cover both enabled and disabled behavior with fake processes in `test/`.

Review changes to network destinations, child process arguments, data storage and Desktop capabilities against [SECURITY.md](SECURITY.md). Install by full Git commit. This fork has no npm publishing workflow.
