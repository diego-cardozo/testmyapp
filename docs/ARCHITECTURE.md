# Architecture

## Principle: code decides, the LLM interprets

| Concern | Who does it | Why |
|---|---|---|
| Which pages exist, which links to follow | Deterministic crawler | Cheap, repeatable, safe |
| Locators (`getByRole('button', { name })`) | Playwright's accessibility tree | A locator is correct by construction; an LLM can invent one |
| Page Object / test **source code** | Templates | Same input → same output; reviewable diffs |
| Naming, grouping pages into business flows, Gherkin wording, expected results | **LLM** | This is semantic work, where a model is actually better than code |
| Does the generated test pass? | Playwright (run it) | The only honest validation |

The LLM never writes TypeScript. It returns **structured data** that the generator turns into code.

## Pipeline (phase 1, implemented)

```
testmyapp.config.yaml
        │  zod validation + ${ENV} interpolation          src/config
        ▼
   login (optional)  ── captures the login page first,    src/auth
        │               then signs in, saves storageState
        ▼
   crawler (BFS)     ── same origin, depth/page caps,     src/crawler
        │               URL normalisation, route patterns,
        │               exclusions, per-page aria snapshot
        ▼
   .testmyapp/site-map.json      ← contract between stages (SiteMap, schemaVersion 1)
        │
        ▼
   generator          ── Page Objects, shared nav component,   src/generator
        │                smoke specs, auth.setup, config
        ▼
   <output>/  (standalone Playwright project)  ──►  runner  src/runner  ──►  .testmyapp/runs/*.json
```

Every stage reads and writes plain JSON/files, so stages can be re-run, cached, or replaced independently.

## Adding an LLM (phase 2, design)

`src/llm` already contains the seam:

```ts
interface LlmProvider {
  readonly id: string;                       // part of the cache key
  generateJson<T>(req: { system; prompt; schema: z.ZodType<T>; schemaName }): Promise<T>;
}
```

Implemented: `AnthropicProvider` (Messages API; structured output by forcing a tool call whose input schema is the
zod schema, validated again locally, with one corrective retry), `CachedProvider` (disk cache by prompt hash),
`NoneProvider`. Adding OpenAI, Gemini or Ollama = one class implementing `generateJson`.

### Stage A — flow analysis

Input: for each page, the **aria snapshot** (already in `site-map.json`, text, cheap) plus its Page Object member names
and the link graph. Screenshots are optional and only for pages the aria tree cannot explain (canvas).

Output schema — the LLM can only *refer to* things that exist:

```ts
const Flow = z.object({
  name: z.string(),                  // "Add a product to the cart"
  goal: z.string(),
  steps: z.array(z.discriminatedUnion('action', [
    z.object({ action: z.literal('goto'),          page: z.string() }),
    z.object({ action: z.literal('fill'),          page: z.string(), element: z.string(), valueHint: z.string() }),
    z.object({ action: z.literal('click'),         page: z.string(), element: z.string() }),
    z.object({ action: z.literal('expectVisible'), page: z.string(), element: z.string() }),
    z.object({ action: z.literal('expectUrl'),     page: z.string() }),
  ])),
});
```

Code then checks that every `page` is a real Page Object and every `element` is a real member of it. A hallucinated
reference is rejected and sent back to the model as an error, exactly like a schema violation.

### Stage B — Gherkin and step definitions

A deterministic renderer turns validated flows into `features/*.feature` and `steps/*.ts` for `playwright-bdd`,
with step implementations that call the Page Object members. The LLM supplies the human wording
(`Given/When/Then` text, scenario titles), never the implementation.

### Stage C — validate by running

```
run → failures? → send (error + aria snapshot of the failing page) → LLM proposes a locator patch for a Page Object member
    → apply → re-run (max 2–3 attempts) → run 3× to detect flakiness → still failing: move to quarantine/
```

This loop is the real differentiator against "ask a model to write tests": every delivered test has been executed.

### Cost and determinism

- Text (aria snapshot) instead of images wherever possible.
- Disk cache keyed by provider + model + prompts + schema: re-running on an unchanged page costs nothing and
  produces the same flows.
- Per-stage model choice is a natural next config knob (a small model for classification, a larger one for
  Gherkin writing). Model names live in config, not in code.

### Other ways to plug Claude in

- **API key (implemented):** `llm.provider: anthropic` + `ANTHROPIC_API_KEY`.
- **Claude Code CLI as a provider (idea):** Claude Code's non-interactive mode can return JSON that follows a supplied
  JSON Schema, which would let people use their existing login instead of an API key. See the Claude Code docs
  ("Run Claude Code programmatically") before implementing; it needs care with shell quoting on Windows.
- **Playwright MCP (idea):** useful for *exploratory* sessions where an agent has to interact with the UI to discover a
  flow. Keep it optional: the deterministic crawler stays the default because it is cheaper and reproducible.

## Regeneration contract

- Files with an `@generated by testmyapp` line in their first lines are rewritten on every `generate`.
- Remove that line → the file is yours; it is never touched again.
- Scaffolding (`package.json`, `tsconfig.json`, `README.md`, `.env.example`, `.gitignore`) is written once.

## Known limitations / next steps

- Phase 3: `serve` (REST + dashboard) can be built on `.testmyapp/runs/*.json` and `generate()`/`runSuite()`, which are
  plain async functions with no CLI coupling. Suggested stack: Fastify + SSE for live logs + one static page.
- Dedicated cross-page component detection beyond links (header/footer buttons).
- Client-side navigation discovery (click-based exploration of buttons that route via `pushState`).
