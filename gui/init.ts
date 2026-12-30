import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import type { AcpSessionState, AgyUsageRpcResult } from "../src/rpc"

const id = "antigravity-acp"
const modes = [
  { value: "default", label: "Ask" },
  { value: "plan", label: "Plan" },
  { value: "accept-edits", label: "Accept edits" },
  { value: "auto", label: "Auto" },
]
const sharing = [
  { value: "off", label: "Off" },
  { value: "manual", label: "Selected servers" },
  { value: "dedup", label: "All except duplicates" },
  { value: "all", label: "All servers" },
]

function modeLabel(state: AcpSessionState) {
  return modes.find(m => m.value === state.mode)?.label ?? state.mode
}

function status(state: AcpSessionState) {
  if (state.busy) return "Running"
  if (state.starting) return "Connecting"
  if (state.cooldownUntil && state.cooldownUntil > Date.now()) return "Cooling down"
  if (state.lastError) return "Error"
  return state.connected ? "Connected" : "Ready"
}

interface Target extends ComposerPillProps {
  server?: string
  state?: AcpSessionState
  quota?: AgyUsageRpcResult
  pending?: string
  error?: string
  revision: number
  confirmReset?: boolean
}

export default plugin.defineWindow(ctx => {
  const server = ctx.GetService("Server")
  const servers = ctx.GetService("Servers")
  const composer = ctx.GetService("Composer")
  const changed = ctx.CreateSignal()
  let current: Target | undefined
  let disposed = false
  ctx.Disposing.Connect(() => { disposed = true; current = undefined })

  // Keep only the visible composer's data. Never launch agy on a render.
  function request(t: Target, method: string, args: Record<string, unknown> = {}) {
    if (disposed || current !== t || t.pending || composer.Model()?.providerId !== id) return
    const revision = t.revision
    const input = method === "getUsage" || method === "reloadModels"
      ? args : { sessionID: t.sessionId, ...args }
    t.error = undefined
    t.pending = method
    t.confirmReset = false
    task.spawn(async () => {
      try {
        if (disposed || current !== t) return
        const res = await server.RpcAsync(id, method, input, {
          directory: t.directory, server: t.server,
        })
        if (disposed || current !== t) return
        const body = res.json
        if (!res.ok || !body || body._tag === "RpcError") {
          throw new Error(body?.message || res.error || `Request failed (${res.status})`)
        }
        const result = body.output ?? body
        if (method === "getUsage") {
          t.quota = result
        } else if (method === "reloadModels") {
          if (t.state) t.state = { ...t.state, modelCount: result.modelCount }
        } else if (result.sessionID === t.sessionId && (method !== "getState" || t.revision === revision)) {
          t.state = result
        }
      } catch (err) {
        t.error = err instanceof Error ? err.message : "Antigravity request failed"
      } finally {
        t.pending = undefined
        if (!disposed && current === t) changed.Fire()
      }
    })
  }

  server.OnEvent<AcpSessionState>(`rpc.${id}.`).Connect(event => {
    const t = current
    if (!t || event.type !== `rpc.${id}.stateChanged` || event.data?.sessionID !== t.sessionId ||
        (event.directory && event.directory !== t.directory) || (t.server && event.serverId !== t.server)) return
    t.state = event.data
    t.revision++
    changed.Fire()
  })

  function target(props: ComposerPillProps) {
    const server = servers.Current() ?? undefined
    if (!current || current.sessionId !== props.sessionId ||
        current.directory !== props.directory || current.server !== server) {
      current = { sessionId: props.sessionId, directory: props.directory, server, revision: 0 }
      if (props.sessionId) request(current, "getState")
    }
    return current
  }

  const hint = (text: string) => ui.text(text, { size: 12, color: "text-weak", wrap: true })
  const row = (label: string, control: UiNode) =>
    ui.row({ w: "full", align: "center", justify: "between", gap: 8 }, [
      ui.text(label, { size: 13, wrap: true, shrink: true }), control,
    ])

  function menu(t: Target) {
    const st = t.state
    const locked = !!t.pending || !!st?.busy || !!st?.starting
    const button = (text: string, onPress: () => void, disabled = !!t.pending) =>
      ui.button({ text, size: "small", variant: "outline", disabled, onPress })
    const content: UiNode[] = [
      row("Antigravity ACP", button("Refresh", () => request(t, "getState"))),
    ]
    if (t.error) content.push(ui.text(t.error, { color: "status-danger", wrap: true }))
    if (st) {
      const usage = st.contextUsage
      const context = usage?.size ? ` · ${Math.round(100 * usage.used / usage.size)}% context` : ""
      content.push(
        hint(`${status(st)}${context} · ${st.sandboxEnabled ? "Sandbox flag on" : "Sandbox flag off"}`),
        ui.divider(),
        row("Approvals", ui.select({
          key: "approvals", value: st.mode, disabled: locked,
          options: st.mode === "turbo" ? [...modes, { value: "turbo", label: "Turbo" }] : modes,
          onChange: e => {
            if (modes.some(m => m.value === e.value) && e.value !== st.mode) request(t, "setMode", { mode: e.value })
          },
        })),
        row("Code Mode", ui.switch({
          key: "code", checked: st.codeModeEnabled, disabled: locked,
          onChange: e => request(t, "setCodeMode", { codeModeEnabled: e.checked === true }),
        })),
        hint(st.codeModeEnabled ? `OpenCode tools shared: ${st.relayedToolCount}` :
          "Enable to share OpenCode tools and connected services with this session."),
        ui.divider(),
        row("Direct MCP", ui.select({
          key: "sharing", value: st.mcpPassthroughMode, options: sharing, disabled: locked,
          onChange: e => {
            if (sharing.some(m => m.value === e.value) && e.value !== st.mcpPassthroughMode) {
              request(t, "setMcpPassthroughMode", { mode: e.value })
            }
          },
        })),
        hint(`${st.passthroughMcpServers.length} selected · Saved across sessions, independent of Code Mode.`),
      )
      if (st.mcpPassthroughMode === "manual") {
        for (const m of st.availableMcpServers) {
          content.push(row(m.name, ui.switch({
            key: `mcp-${m.name}`, checked: st.passthroughMcpServers.includes(m.name),
            disabled: locked || m.disabled, onChange: e =>
              request(t, "setPassthroughMcp", { serverName: m.name, enabled: e.checked === true }),
          })))
        }
      }
      content.push(ui.divider(), row("Remaining quota", button(t.quota ? "Refresh" : "Check", () =>
        request(t, "getUsage", { force: true }))))
      if (t.quota?.error) content.push(hint(t.quota.error))
      for (const group of t.quota?.snapshot?.groups ?? []) {
        content.push(ui.text(group.name, { weight: "medium", size: 13 }))
        for (const bucket of group.buckets) {
          const remaining = bucket.disabled ? "Disabled" : bucket.remainingPercent != null
            ? `${Math.round(bucket.remainingPercent)}%` : String(bucket.remainingAmount ?? "Unknown")
          content.push(row(bucket.window || bucket.name, hint(remaining)))
          if (bucket.resetAt) content.push(hint(`Resets ${bucket.resetAt}`))
        }
      }
      if (st.lastError) content.push(hint(st.lastError))
      content.push(ui.divider(), ui.row({ gap: 8, justify: "between", w: "full" }, [
        button(`Reload models (${st.modelCount})`, () => request(t, "reloadModels"), locked),
        button(t.confirmReset ? "Confirm reset" : "Reset session", () => {
          if (t.confirmReset) request(t, "resetSession")
          else { t.confirmReset = true; changed.Fire() }
        }, locked),
      ]))
    }
    if (t.pending) content.push(hint("Working…"))
    return ui.col({ w: "full", maxH: 500, scrollY: true, gap: 10, pad: 10 }, content)
  }

  ctx.AddComposerPill({
    id: "controls",
    show(props) {
      changed.Version()
      if (composer.Model()?.providerId !== id) { current = undefined; return }
      const t = target(props)
      const st = t.state
      return {
        title: "Antigravity ACP", icon: "brain",
        label: st ? `ACP · ${modeLabel(st)} · ${status(st)}` : t.error ? "ACP · Error" : "ACP",
        tone: st?.lastError || t.error ? "danger" : st?.connected ? "success" : undefined,
      }
    },
    renderMenu(_view, props) {
      changed.Version()
      if (composer.Model()?.providerId !== id) return
      if (!props.sessionId) return hint("Start a session to manage Antigravity.")
      return menu(target(props))
    },
  })
})
