import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import pkg from "../package.json"

const manifest = Bun.TOML.parse(readFileSync(new URL("../gui/plugin.toml", import.meta.url), "utf8"))
const source = readFileSync(new URL(`../gui/${manifest.entry}`, import.meta.url), "utf8")

test("Desktop loads source with only the server RPC capability", () => {
  expect(pkg.exports["./gui-experimental"]).toBe("./gui/plugin.toml")
  expect(pkg.files).toContain("gui")
  for (const hook of ["preinstall", "install", "postinstall", "build", "prepack", "prepare"]) {
    expect(pkg.scripts).not.toHaveProperty(hook)
  }
  expect(manifest).toMatchObject({
    id: "antigravity-acp", contract: "1.22", version: pkg.version, capabilities: ["server-rpc"],
  })
})

// Exercise the same synchronous render callbacks and async RPC boundary as Desktop.
function desktop() {
  const requests: any[] = []
  const pending: Promise<void>[] = []
  const props = { sessionId: "test", directory: "/project" }
  let providerId = "other"
  let pill: any
  let push: any
  let dispose: any
  const state = {
    sessionID: props.sessionId, mode: "default", connected: false, codeModeEnabled: false,
    mcpPassthroughMode: "manual", passthroughMcpServers: [], availableMcpServers: [
      { name: "example", disabled: false },
    ], relayedToolCount: 0, modelCount: 8,
  }
  const services: any = {
    Composer: { Model: () => ({ providerId }) },
    Servers: { Current: () => "local" },
    Server: {
      OnEvent: () => ({ Connect: (f: any) => { push = f } }),
      RpcAsync: async (id: string, method: string, input: any, options: any) => {
        requests.push({ id, method, input, options })
        if (method === "getUsage") return { ok: true, json: { output: { snapshot: {
          groups: [{ name: "Weekly", buckets: [{ window: "7d", remainingPercent: 78 }] }],
        } } } }
        return { ok: true, json: { output: { ...state, ...input } } }
      },
    },
  }
  const ui = Object.fromEntries(["text", "row", "col", "divider", "switch", "select", "button"]
    .map(kind => [kind, (props: any, children: any) => ({ kind, props, children })]))
  const js = new Bun.Transpiler({ loader: "ts" }).transformSync(source)
    .replace(/^import (plugin|ui) from "@opencode\/(plugin|ui)";$/gm, "")
    .replace("export default plugin.defineWindow", "plugin.defineWindow")
  runInNewContext(js, {
    plugin: { defineWindow: (setup: any) => setup({
      GetService: (name: string) => services[name],
      CreateSignal: () => ({ Version: () => 1, Fire: () => {} }),
      Disposing: { Connect: (fn: any) => { dispose = fn } },
      AddComposerPill: (p: any) => { pill = p },
    }) },
    ui, task: { spawn: (fn: any) => pending.push(fn()) },
  })
  return {
    requests, props, services, dispose,
    show: (provider = manifest.id) => { providerId = provider; return pill.show(props) },
    menu: () => pill.renderMenu({}, props),
    flush: () => Promise.all(pending.splice(0)),
    push: (data: any) => push({ data: { ...state, ...data }, serverId: "local", type: "rpc.antigravity-acp.stateChanged" }),
  }
}

test("no warmup, quota lookup or RPC for other models and unsaved drafts", async () => {
  const host = desktop()
  expect(host.show("other")).toBeUndefined()
  host.props.sessionId = ""
  expect(host.show().label).toBe("ACP")
  host.menu()
  await host.flush()
  expect(host.requests).toEqual([])
})

test("only the current session can update the status; stale reads and old controls are ignored", async () => {
  const host = desktop()
  host.show()
  host.push({ mode: "plan", connected: true })
  await host.flush()
  host.push({ sessionID: "other", mode: "auto" })
  expect(host.show().label).toBe("ACP · Plan · Connected")
  expect(host.requests).toEqual([{
    id: manifest.id, method: "getState", input: { sessionID: "test" },
    options: { directory: "/project", server: "local" },
  }])
  const menu = host.menu()
  host.show("other")
  menu.children[0].children[1].props.onPress()
  expect(host.requests).toHaveLength(1)
})

test("approval, sharing, quota and reset controls use the intended RPCs", async () => {
  const host = desktop()
  host.show()
  await host.flush()
  const controls = () => host.menu().children.flatMap((n: any) => n.children ?? []).map((n: any) => n.props)
  const change = async (key: string, value: any) => {
    controls().find((p: any) => p?.key === key).onChange(value)
    await host.flush()
  }
  const press = async (text: string) => {
    controls().find((p: any) => p?.text === text).onPress()
    await host.flush()
  }
  await change("approvals", { value: "plan" })
  await change("code", { checked: true })
  await change("mcp-example", { checked: true })
  await change("sharing", { value: "off" })
  await press("Check")
  expect(JSON.stringify(host.menu())).toContain("78%")
  await press("Reset session")
  expect(host.requests.at(-1).method).toBe("getUsage")
  await press("Confirm reset")
  expect(host.requests.map(r => [r.method, r.input])).toEqual([
    ["getState", { sessionID: "test" }],
    ["setMode", { sessionID: "test", mode: "plan" }],
    ["setCodeMode", { sessionID: "test", codeModeEnabled: true }],
    ["setPassthroughMcp", { sessionID: "test", serverName: "example", enabled: true }],
    ["setMcpPassthroughMode", { sessionID: "test", mode: "off" }],
    ["getUsage", { force: true }],
    ["resetSession", { sessionID: "test" }],
  ])
})

test("RPC failures allow manual refresh without starting a retry loop", async () => {
  const host = desktop()
  host.services.Server.RpcAsync = async () => ({ ok: false, status: 400, json: { message: "Unavailable" } })
  host.show()
  await host.flush()
  expect(host.show().label).toBe("ACP · Error")
  expect(JSON.stringify(host.menu())).toContain("Unavailable")
  host.dispose()
  expect(await host.flush()).toEqual([])
})
