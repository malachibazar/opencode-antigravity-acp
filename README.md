# Antigravity ACP for OpenCode Desktop

This fork uses the [OpenCode 2.7 Desktop plugin API](https://opencode.ai/docs/build/plugins/gui/) and Google's [Antigravity CLI](https://antigravity.google/docs/ide/extensions/acp/). The server plugin also works in the terminal. It starts in **Ask** mode with **Code Mode off** and an empty direct MCP server selection. Read the [trust and data flow review](SECURITY.md) before installing.

## Install

Use OpenCode 2.7.0 and a signed-in `agy` (tested CLI version: 1.6.4). Check `agy login --status`, or run `agy login` to sign in. If the upstream npm package is installed, remove it first: `opencode plugin remove opencode-antigravity-plugin`. Both plugins register the same provider.

Install a reviewed commit from this fork, replacing `COMMIT` with the full Git SHA:

```sh
opencode plugin add github:malachibazar/opencode-antigravity-acp#COMMIT
```

For local development, run `bun install --frozen-lockfile --ignore-scripts` with Bun 1.5.0 and add the absolute checkout directory as a string in the `plugins` array in `~/.config/opencode/opencode.json`. Use only one installation method. Global plugins run across workspaces.

Open a **new session** in the project you want to use. Select **Antigravity (ACP)** in the model picker. Use `/agy-reload` to refresh the initial model list from your account. The **ACP** button above the composer shows the session's approval mode and connection status. Click it to manage tools, check remaining quota, refresh models or reset the ACP session. If it's missing, check **Settings → Extensions → Plugins** and use **Reload**. The GUI switch only controls the interface.

## What is shared

- **Pure ACP** keeps OpenCode tools and third-party host tools out of the relay. Antigravity retains its own native tools, settings and MCP integrations. OpenCode can display questions and approval requests.
- **Code Mode** (`/agy-codemode on`) shares eligible OpenCode tools, connected services and selected instructions for this session. Disable it with `/agy-codemode off`. You can opt in for new sessions using the plugin option `"codeMode": true`.
- **Direct MCP** is separate. The selection is saved across sessions. Use `/agy-mcp off` to turn it off, or `/agy-mcp list` to review it. Existing selections from the upstream package are ignored.
- **Approvals** default to Ask (`/agy-mode ask`). Plan, Auto and Accept edits are also in the menu. Turbo skips approval checks and is intentionally omitted from the menu. Avoid enabling it through configuration or the CLI.
- **History**: switching a conversation from another provider can send earlier visible text to Google. Start a separate session to keep that history separate.

## Development and attribution

[Development checks](CONTRIBUTING.md) · [Upstream reference](UPSTREAM.md) · [上游参考资料](UPSTREAM.zh-CN.md)

Based on [AnotiaWang's 0.9.2 fork](https://github.com/AnotiaWang/opencode-antigravity-acp/tree/fab030b3ec3d2decbfb07463827f4dfac6546b54) of [system1970's plugin](https://github.com/system1970/opencode-antigravity-acp). The native TypeScript UI uses the same host API as [ynamlu's earlier Desktop port](https://github.com/AnotiaWang/opencode-antigravity-acp/pull/6). This independent fork is distributed through GitHub under the [MIT license](LICENSE).
