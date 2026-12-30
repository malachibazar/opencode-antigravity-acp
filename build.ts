// Desktop loads TypeScript directly. A package.json "build" script makes
// npm prepare Git dependencies, which fails inside the bundled OpenCode CLI.
import { $ } from "bun"

await $`bun run typecheck`
await $`bun test test/desktop.test.ts`
