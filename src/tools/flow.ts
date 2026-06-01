import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nifiGet, nifiPost, nifiDelete, handleApiError } from "../client.js";
import {
  AboutDTO,
  BulletinEntity,
  SearchResultsDTO,
  TemplateEntity,
  ReportingTaskEntity,
  ClusterSummaryDTO,
  ControllerStatusDTO,
} from "../types.js";
import { CHARACTER_LIMIT } from "../constants.js";

const ResponseFormat = z.enum(["markdown", "json"]).default("markdown");

function truncate(text: string): string {
  if (text.length <= CHARACTER_LIMIT) return text;
  return text.slice(0, CHARACTER_LIMIT) + "\n\n[Response truncated. Add filters to narrow results.]";
}

interface BulletinBoardEntity {
  bulletinBoard?: { bulletins?: BulletinEntity[]; generated?: string };
}
interface TemplatesEntity {
  templates?: TemplateEntity[];
}
interface ReportingTasksEntity {
  reportingTasks?: ReportingTaskEntity[];
}
interface CountersEntity {
  counters?: { aggregateSnapshot?: { counters?: Array<{ id: string; context?: string; name: string; value?: string; valueCount?: number }> } };
}
interface FlowStatusEntity {
  controllerStatus?: ControllerStatusDTO;
}
interface ClusterSummaryEntity {
  clusterSummary?: ClusterSummaryDTO;
}
interface SearchResultsEntity {
  searchResultsDTO?: SearchResultsDTO;
}
interface AboutEntity {
  about?: AboutDTO;
}
interface ProcessorTypesEntity {
  processorTypes?: Array<{
    type: string;
    bundle?: { group: string; artifact: string; version: string };
    description?: string;
    tags?: string[];
    restricted?: boolean;
    deprecated?: boolean;
  }>;
}

export function registerFlowTools(server: McpServer): void {

  server.registerTool(
    "nifi_get_about",
    {
      title: "Get NiFi Info",
      description: `Get NiFi version, build info, and server details.

Returns: NiFi version number, build tag, branch, revision, timezone, and content viewer URL.`,
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async () => {
      try {
        const data = await nifiGet<AboutEntity>("/flow/about");
        const a = data.about;
        const lines = [
          `# Apache NiFi`,
          `- **Version**: ${a?.version ?? "unknown"}`,
          `- **Title**: ${a?.title ?? "NiFi"}`,
          `- **Build Tag**: ${a?.buildTag ?? ""}`,
          `- **Build Branch**: ${a?.buildBranch ?? ""}`,
          `- **Build Revision**: ${a?.buildRevision ?? ""}`,
          `- **Build Timestamp**: ${a?.buildTimestamp ?? ""}`,
          `- **Timezone**: ${a?.timezone ?? ""}`,
          `- **URI**: ${a?.uri ?? ""}`,
        ];
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_get_flow_status",
    {
      title: "Get Flow Status",
      description: `Get overall NiFi controller status: running/stopped/invalid component counts, active threads, queued flow files.

Returns: Aggregate counts of running, stopped, invalid, and disabled components; total queued flow files and bytes; active threads.`,
      inputSchema: z.object({
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ response_format }) => {
      try {
        const data = await nifiGet<FlowStatusEntity>("/flow/status");
        if (response_format === "json") {
          return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
        }
        const s = data.controllerStatus;
        const lines = [
          `# NiFi Flow Status`,
          `- **Active Threads**: ${s?.activeThreadCount ?? 0}`,
          `- **Terminated Threads**: ${s?.terminatedThreadCount ?? 0}`,
          `- **Queued**: ${s?.queued ?? "0 (0 bytes)"}`,
          `- **Running Components**: ${s?.runningCount ?? 0}`,
          `- **Stopped Components**: ${s?.stoppedCount ?? 0}`,
          `- **Invalid Components**: ${s?.invalidCount ?? 0}`,
          `- **Disabled Components**: ${s?.disabledCount ?? 0}`,
          `- **Active Remote Ports**: ${s?.activeRemotePortCount ?? 0}`,
          `- **Inactive Remote Ports**: ${s?.inactiveRemotePortCount ?? 0}`,
        ];
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_get_cluster_summary",
    {
      title: "Get Cluster Summary",
      description: `Get NiFi cluster connectivity summary: whether clustered, connected node count, total nodes.

Returns: Cluster status, connected/total node counts.`,
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async () => {
      try {
        const data = await nifiGet<ClusterSummaryEntity>("/flow/cluster/summary");
        const s = data.clusterSummary;
        const lines = [
          `# NiFi Cluster Summary`,
          `- **Clustered**: ${s?.clustered ?? false}`,
          `- **Connected to Cluster**: ${s?.connectedToCluster ?? false}`,
          `- **Connected Nodes**: ${s?.connectedNodeCount ?? 0} / ${s?.totalNodeCount ?? 0}`,
          `- **Connected Nodes Detail**: ${s?.connectedNodes ?? "standalone"}`,
        ];
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_get_bulletins",
    {
      title: "Get Bulletins",
      description: `Get current NiFi bulletins (errors, warnings, and info messages from components).

Args:
  - sourceId (string): Filter by source component ID (optional)
  - groupId (string): Filter by process group ID (optional)
  - message (string): Filter by message text (optional)
  - after (number): Only return bulletins with ID > this value (optional)
  - limit (number): Maximum number of bulletins to return (default: 100, max: 1000)
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: List of bulletins with timestamp, component name, level, and message.`,
      inputSchema: z.object({
        sourceId: z.string().optional().describe("Filter by source component ID"),
        groupId: z.string().optional().describe("Filter by process group ID"),
        message: z.string().optional().describe("Filter by message text"),
        after: z.number().int().optional().describe("Return only bulletins with ID greater than this"),
        limit: z.number().int().min(1).max(1000).default(100).describe("Maximum bulletins to return"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ sourceId, groupId, message, after, limit, response_format }) => {
      try {
        const params: Record<string, unknown> = { limit };
        if (sourceId) params["sourceId"] = sourceId;
        if (groupId) params["groupId"] = groupId;
        if (message) params["message"] = message;
        if (after !== undefined) params["after"] = after;
        const data = await nifiGet<BulletinBoardEntity>("/flow/bulletin-board", params);
        const bulletins = data.bulletinBoard?.bulletins ?? [];
        if (response_format === "json") {
          return { content: [{ type: "text", text: truncate(JSON.stringify(data, null, 2)) }] };
        }
        if (!bulletins.length) {
          return { content: [{ type: "text", text: "No bulletins found." }] };
        }
        const lines = [`# Bulletins (${bulletins.length})`, `Generated: ${data.bulletinBoard?.generated ?? ""}`, ""];
        for (const b of bulletins) {
          const bull = b.bulletin;
          lines.push(`## [${bull?.level ?? "INFO"}] ${bull?.sourceName ?? "?"} — ${bull?.timestamp ?? ""}`);
          lines.push(`- **ID**: ${b.id}`);
          lines.push(`- **Group**: ${bull?.groupId ?? ""}`);
          lines.push(`- **Source ID**: ${bull?.sourceId ?? ""}`);
          lines.push(`- **Message**: ${bull?.message ?? ""}`);
          lines.push("");
        }
        return { content: [{ type: "text", text: truncate(lines.join("\n")) }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_search",
    {
      title: "Search NiFi",
      description: `Search across all NiFi components by name, ID, type, or property value.

Args:
  - query (string): Search string — matches against component names, IDs, types, property values
  - processGroupId (string): Restrict search to this process group (optional)
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: Matching processors, connections, process groups, ports, labels, remote process groups, controller services, and parameter contexts.

Examples:
  - "Find all GetFile processors" → query='GetFile'
  - "Find component named 'My ETL'" → query='My ETL'`,
      inputSchema: z.object({
        query: z.string().min(1).describe("Search string"),
        processGroupId: z.string().optional().describe("Restrict search to this process group"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ query, processGroupId, response_format }) => {
      try {
        const params: Record<string, unknown> = { q: query };
        if (processGroupId) params["a"] = processGroupId;
        const data = await nifiGet<SearchResultsEntity>("/flow/search-results", params);
        if (response_format === "json") {
          return { content: [{ type: "text", text: truncate(JSON.stringify(data, null, 2)) }] };
        }
        const r = data.searchResultsDTO;
        const lines = [`# Search Results for: '${query}'`, ""];
        const renderResults = (label: string, results?: Array<{ id?: string; name?: string; groupId?: string; matches?: string[] }>) => {
          if (!results?.length) return;
          lines.push(`## ${label} (${results.length})`);
          for (const res of results) {
            lines.push(`- **${res.name ?? res.id}** (${res.id})`);
            if (res.groupId) lines.push(`  - Group: ${res.groupId}`);
            if (res.matches?.length) lines.push(`  - Matches: ${res.matches.join("; ")}`);
          }
          lines.push("");
        };
        renderResults("Processors", r?.processorResults);
        renderResults("Process Groups", r?.processGroupResults);
        renderResults("Connections", r?.connectionResults);
        renderResults("Input Ports", r?.inputPortResults);
        renderResults("Output Ports", r?.outputPortResults);
        renderResults("Remote Process Groups", r?.remoteProcessGroupResults);
        renderResults("Controller Services", r?.controllerServiceNodeResults);
        renderResults("Parameter Contexts", r?.parameterContextResults);
        renderResults("Labels", r?.labelResults);
        renderResults("Funnels", r?.funnelResults);
        if (lines.length <= 2) lines.push("No results found.");
        return { content: [{ type: "text", text: truncate(lines.join("\n")) }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_list_processor_types",
    {
      title: "List Processor Types",
      description: `List all available processor types in this NiFi instance, with their bundle info and tags.

Args:
  - query (string): Filter by type name or tag (optional)
  - limit (number): Maximum results (default: 50, max: 500)
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: List of processor types with fully-qualified class name, bundle, description, and tags.`,
      inputSchema: z.object({
        query: z.string().optional().describe("Filter by type name or tag"),
        limit: z.number().int().min(1).max(500).default(50).describe("Maximum results to return"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ query, limit, response_format }) => {
      try {
        const params: Record<string, unknown> = {};
        if (query) params["bundleGroupFilter"] = query;
        const data = await nifiGet<ProcessorTypesEntity>("/flow/processor-types", params);
        let types = data.processorTypes ?? [];
        if (query) {
          const q = query.toLowerCase();
          types = types.filter(t =>
            t.type.toLowerCase().includes(q) ||
            t.description?.toLowerCase().includes(q) ||
            t.tags?.some(tag => tag.toLowerCase().includes(q))
          );
        }
        types = types.slice(0, limit);
        if (response_format === "json") {
          return { content: [{ type: "text", text: truncate(JSON.stringify({ processorTypes: types }, null, 2)) }] };
        }
        if (!types.length) {
          return { content: [{ type: "text", text: `No processor types found${query ? ` matching '${query}'` : ""}.` }] };
        }
        const lines = [`# Processor Types (${types.length})`, ""];
        for (const t of types) {
          lines.push(`## ${t.type.split(".").pop() ?? t.type}`);
          lines.push(`- **Full Type**: ${t.type}`);
          if (t.bundle) lines.push(`- **Bundle**: ${t.bundle.group}:${t.bundle.artifact}:${t.bundle.version}`);
          if (t.description) lines.push(`- **Description**: ${t.description.slice(0, 200)}`);
          if (t.tags?.length) lines.push(`- **Tags**: ${t.tags.slice(0, 10).join(", ")}`);
          lines.push("");
        }
        return { content: [{ type: "text", text: truncate(lines.join("\n")) }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_list_templates",
    {
      title: "List Templates",
      description: `List all available NiFi templates.

Args:
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: List of templates with ID, name, description, timestamp, and group ID.`,
      inputSchema: z.object({
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ response_format }) => {
      try {
        const data = await nifiGet<TemplatesEntity>("/flow/templates");
        const templates = data.templates ?? [];
        if (response_format === "json") {
          return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
        }
        if (!templates.length) {
          return { content: [{ type: "text", text: "No templates found." }] };
        }
        const lines = [`# Templates (${templates.length})`, ""];
        for (const t of templates) {
          lines.push(`## ${t.template?.name ?? t.id} (${t.id})`);
          lines.push(`- **Description**: ${t.template?.description ?? ""}`);
          lines.push(`- **Group**: ${t.template?.groupId ?? ""}`);
          lines.push(`- **Timestamp**: ${t.template?.timestamp ?? ""}`);
          lines.push("");
        }
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_delete_template",
    {
      title: "Delete Template",
      description: `Delete a NiFi template by ID.

Args:
  - templateId (string): UUID of the template to delete

Returns: Confirmation of deletion.`,
      inputSchema: z.object({
        templateId: z.string().describe("Template UUID"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    async ({ templateId }) => {
      try {
        await nifiDelete(`/templates/${templateId}`);
        return { content: [{ type: "text", text: `Template ${templateId} deleted successfully.` }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_get_counters",
    {
      title: "Get Counters",
      description: `Get all NiFi flow counters (user-defined counters from processors).

Args:
  - nodewise (boolean): If true, return per-node counters in a cluster (default: false)
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: List of counters with name, context, and current value.`,
      inputSchema: z.object({
        nodewise: z.boolean().default(false).describe("Return per-node counters"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ nodewise, response_format }) => {
      try {
        const params = nodewise ? { nodewise: true } : undefined;
        const data = await nifiGet<CountersEntity>("/counters", params);
        const counters = data.counters?.aggregateSnapshot?.counters ?? [];
        if (response_format === "json") {
          return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
        }
        if (!counters.length) {
          return { content: [{ type: "text", text: "No counters found." }] };
        }
        const lines = [`# Counters (${counters.length})`, ""];
        for (const c of counters) {
          lines.push(`- **${c.name}** (${c.id})`);
          lines.push(`  - Context: ${c.context ?? ""}`);
          lines.push(`  - Value: ${c.value ?? c.valueCount ?? 0}`);
        }
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_list_reporting_tasks",
    {
      title: "List Reporting Tasks",
      description: `List all reporting tasks in this NiFi instance.

Args:
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: List of reporting tasks with ID, name, type, state, and scheduling configuration.`,
      inputSchema: z.object({
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ response_format }) => {
      try {
        const data = await nifiGet<ReportingTasksEntity>("/flow/reporting-tasks");
        const tasks = data.reportingTasks ?? [];
        if (response_format === "json") {
          return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
        }
        if (!tasks.length) {
          return { content: [{ type: "text", text: "No reporting tasks found." }] };
        }
        const lines = [`# Reporting Tasks (${tasks.length})`, ""];
        for (const t of tasks) {
          const c = t.component;
          lines.push(`## ${c?.name ?? t.id} (${t.id})`);
          lines.push(`- **Type**: ${c?.type?.split(".").pop() ?? c?.type ?? "unknown"}`);
          lines.push(`- **State**: ${c?.state ?? "unknown"}`);
          lines.push(`- **Scheduling**: ${c?.schedulingPeriod ?? ""} (${c?.schedulingStrategy ?? ""})`);
          lines.push(`- **Validation**: ${c?.validationStatus ?? "unknown"}`);
          lines.push(`- **Revision**: ${t.revision?.version ?? 0}`);
          lines.push("");
        }
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_get_history",
    {
      title: "Get Configuration History",
      description: `Get the configuration change history for NiFi or a specific component.

Args:
  - componentId (string): Component UUID to get history for (optional — omit for all history)
  - offset (number): Offset for pagination (default: 0)
  - count (number): Number of actions to return (default: 25, max: 1000)
  - sortColumn (string): Column to sort by: 'timestamp', 'sourceId', 'sourceName', 'sourceType', 'operation', 'userIdentity' (optional)
  - sortOrder ('ASC'|'DESC'): Sort direction (default: 'DESC')
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: List of configuration change actions with timestamp, user, operation, component name and type.`,
      inputSchema: z.object({
        componentId: z.string().optional().describe("Component UUID for component-specific history"),
        offset: z.number().int().min(0).default(0).describe("Pagination offset"),
        count: z.number().int().min(1).max(1000).default(25).describe("Number of actions"),
        sortColumn: z.string().optional().describe("Sort column"),
        sortOrder: z.enum(["ASC", "DESC"]).default("DESC").describe("Sort order"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ componentId, offset, count, sortColumn, sortOrder, response_format }) => {
      try {
        const path = componentId ? `/flow/history/components/${componentId}` : `/flow/history`;
        const params: Record<string, unknown> = { offset, count, sortOrder };
        if (sortColumn) params["sortColumn"] = sortColumn;
        const data = await nifiGet<{ history?: { actions?: unknown[]; lastRefreshed?: string; total?: number } }>(path, params);
        if (response_format === "json") {
          return { content: [{ type: "text", text: truncate(JSON.stringify(data, null, 2)) }] };
        }
        const actions = (data.history?.actions ?? []) as Array<{
          id?: number; timestamp?: string; userIdentity?: string; operation?: string;
          sourceId?: string; sourceName?: string; sourceType?: string;
        }>;
        if (!actions.length) {
          return { content: [{ type: "text", text: "No history found." }] };
        }
        const lines = [`# Configuration History (${data.history?.total ?? actions.length} total, showing ${actions.length})`, ""];
        for (const a of actions) {
          lines.push(`- [${a.timestamp ?? ""}] **${a.operation ?? "?"}** ${a.sourceName ?? ""} (${a.sourceType ?? ""}) — ${a.userIdentity ?? "system"}`);
        }
        return { content: [{ type: "text", text: truncate(lines.join("\n")) }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );
}
