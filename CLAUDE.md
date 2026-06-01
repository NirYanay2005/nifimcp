# NiFi MCP Server — Developer Context

## Project

TypeScript MCP server exposing the Apache NiFi 1.28.1 REST API as LLM tools. Entry point: `src/index.ts`. Output: `dist/index.js`.

## Commands

```bash
npm run build   # compile TypeScript → dist/
npm run dev     # tsx watch (no build needed)
npm start       # run dist/index.js
```

Always run `npm run build` after editing `.ts` files to verify no type errors.

## Architecture

```
src/
  index.ts               # McpServer init + transport selection (stdio/http)
  client.ts              # Axios instance, auth, nifiGet/Post/Put/Delete helpers
  constants.ts           # NIFI_URL default, CHARACTER_LIMIT, ROOT_PROCESS_GROUP_ID
  types.ts               # NiFi REST API entity interfaces
  tools/
    access.ts            # Auth: token creation, access status, logout
    process-groups.ts    # Process group CRUD + scheduling
    processors.ts        # Processor CRUD + run status + status polling
    connections.ts       # Connection CRUD + status
    controller-services.ts  # Controller service CRUD + enable/disable
    flow.ts              # Flow info, search, bulletins, history, templates, counters
    queues.ts            # FlowFile queue listing, inspection, drop
    provenance.ts        # Provenance query and event detail
```

Each `tools/*.ts` exports a single `register*Tools(server: McpServer)` function. All tools are registered in `index.ts`.

## NiFi API Conventions

- **Base URL**: `NIFI_URL` env var, default `http://localhost:8080/nifi-api`
- **Auth**: Bearer JWT (`NIFI_TOKEN`) or Basic (`NIFI_USERNAME`+`NIFI_PASSWORD`)
- **Revision locking**: Every PUT/DELETE requires `revision.version` from the prior GET. This is NiFi's optimistic concurrency control — always fetch current revision before mutating.
- **Root group**: The top-level process group ID is the string `"root"`.
- **Async ops**: Listing requests, drop requests, and provenance queries are submitted then polled. All three follow the same submit→poll→cleanup pattern in `queues.ts` and `provenance.ts`.

## Adding a New Tool

1. Identify the REST endpoint in the [NiFi 1.28 API docs](https://nifi.apache.org/docs/nifi-docs/rest-api/index.html).
2. Add the TypeScript interface to `src/types.ts` if needed.
3. Add the tool to the appropriate `src/tools/*.ts` file using `server.registerTool()`.
4. Run `npm run build` — fix any type errors before committing.

## Tool Conventions

- Tool names: `nifi_{verb}_{noun}` snake_case (e.g., `nifi_get_processor`, `nifi_set_processor_run_status`)
- All read-only tools set `readOnlyHint: true, destructiveHint: false`
- All tools support `response_format: 'markdown' | 'json'` where output is non-trivial
- Markdown format is the default — structured, human-readable, no raw JSON
- JSON format returns the full API response for programmatic use
- Responses over `CHARACTER_LIMIT` (25000 chars) are truncated with a message
- Error strings come from `handleApiError()` in `client.ts` — actionable messages only, no stack traces exposed to the caller

## Environment Variables

| Variable | Purpose |
|----------|---------|
| `NIFI_URL` | NiFi REST API base URL |
| `NIFI_TOKEN` | JWT bearer token |
| `NIFI_USERNAME` / `NIFI_PASSWORD` | Basic auth fallback |
| `TRANSPORT` | `stdio` (default) or `http` |
| `PORT` | HTTP listen port (default `3000`) |
