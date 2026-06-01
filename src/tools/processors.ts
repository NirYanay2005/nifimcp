import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nifiGet, nifiPost, nifiPut, nifiDelete, handleApiError } from "../client.js";
import { ProcessorEntity, ProcessorStatusDTO } from "../types.js";
import { CHARACTER_LIMIT } from "../constants.js";

const ResponseFormat = z.enum(["markdown", "json"]).default("markdown");

function truncate(text: string): string {
  if (text.length <= CHARACTER_LIMIT) return text;
  return text.slice(0, CHARACTER_LIMIT) + "\n\n[Response truncated. Use pagination or filters to narrow results.]";
}

interface ProcessorsEntity {
  processors?: ProcessorEntity[];
}

export function registerProcessorTools(server: McpServer): void {

  server.registerTool(
    "nifi_list_processors",
    {
      title: "List Processors",
      description: `List all processors in a process group.

Args:
  - processGroupId (string): UUID of the process group, or 'root'
  - includeDescendantGroups (boolean): Include processors from all nested groups (default: false)
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: List of processors with ID, name, type, state, and validation status.`,
      inputSchema: z.object({
        processGroupId: z.string().describe("Process group UUID or 'root'"),
        includeDescendantGroups: z.boolean().default(false).describe("Include processors from nested groups"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ processGroupId, includeDescendantGroups, response_format }) => {
      try {
        const data = await nifiGet<ProcessorsEntity>(
          `/process-groups/${processGroupId}/processors`,
          includeDescendantGroups ? { includeDescendantGroups: true } : undefined
        );
        const processors = data.processors ?? [];
        if (response_format === "json") {
          return { content: [{ type: "text", text: truncate(JSON.stringify(data, null, 2)) }] };
        }
        if (!processors.length) {
          return { content: [{ type: "text", text: `No processors found in process group ${processGroupId}.` }] };
        }
        const lines = [`# Processors in ${processGroupId} (${processors.length})`, ""];
        for (const p of processors) {
          const c = p.component;
          lines.push(`## ${c?.name ?? p.id} (${p.id})`);
          lines.push(`- **Type**: ${c?.type?.split(".").pop() ?? c?.type ?? "unknown"}`);
          lines.push(`- **State**: ${c?.state ?? "unknown"}`);
          lines.push(`- **Validation**: ${c?.validationStatus ?? "unknown"}`);
          if (c?.validationErrors?.length) {
            lines.push(`- **Errors**: ${c.validationErrors.join("; ")}`);
          }
          lines.push(`- **Revision**: ${p.revision?.version ?? 0}`);
          lines.push("");
        }
        return { content: [{ type: "text", text: truncate(lines.join("\n")) }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_get_processor",
    {
      title: "Get Processor",
      description: `Get detailed configuration of a specific processor by ID.

Args:
  - processorId (string): UUID of the processor
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: Processor name, type, state, all configuration properties, scheduling, relationships, and validation errors.`,
      inputSchema: z.object({
        processorId: z.string().describe("Processor UUID"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ processorId, response_format }) => {
      try {
        const data = await nifiGet<ProcessorEntity>(`/processors/${processorId}`);
        if (response_format === "json") {
          return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
        }
        const c = data.component;
        const cfg = c?.config;
        const lines = [
          `# Processor: ${c?.name ?? data.id}`,
          `- **ID**: ${data.id}`,
          `- **Type**: ${c?.type ?? "unknown"}`,
          `- **State**: ${c?.state ?? "unknown"}`,
          `- **Validation Status**: ${c?.validationStatus ?? "unknown"}`,
          `- **Group ID**: ${c?.parentGroupId ?? ""}`,
          `- **Revision**: ${data.revision?.version ?? 0}`,
          "",
          `## Scheduling`,
          `- **Strategy**: ${cfg?.schedulingStrategy ?? "TIMER_DRIVEN"}`,
          `- **Period**: ${cfg?.schedulingPeriod ?? "0 sec"}`,
          `- **Tasks**: ${cfg?.concurrentlySchedulableTaskCount ?? 1}`,
          `- **Run Duration**: ${cfg?.runDurationMillis ?? 0}ms`,
          `- **Execution Node**: ${cfg?.executionNode ?? "ALL"}`,
          "",
        ];
        if (c?.relationships?.length) {
          lines.push(`## Relationships`);
          for (const r of c.relationships) {
            lines.push(`- **${r.name}**: auto-terminate=${r.autoTerminate ?? false}, retry=${r.retry ?? false}`);
          }
          lines.push("");
        }
        if (cfg?.properties && Object.keys(cfg.properties).length) {
          lines.push(`## Properties`);
          for (const [key, val] of Object.entries(cfg.properties)) {
            lines.push(`- **${key}**: ${val ?? "(not set)"}`);
          }
          lines.push("");
        }
        if (c?.validationErrors?.length) {
          lines.push(`## Validation Errors`);
          for (const err of c.validationErrors) lines.push(`- ${err}`);
          lines.push("");
        }
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_create_processor",
    {
      title: "Create Processor",
      description: `Create a new processor in a process group.

Args:
  - processGroupId (string): UUID of the parent process group
  - type (string): Fully-qualified processor class name (e.g., 'org.apache.nifi.processors.standard.GetFile')
  - name (string): Display name for the processor
  - positionX (number): X canvas position (default: 0)
  - positionY (number): Y canvas position (default: 0)
  - bundleGroup (string): Bundle group (e.g., 'org.apache.nifi')
  - bundleArtifact (string): Bundle artifact (e.g., 'nifi-standard-nar')
  - bundleVersion (string): Bundle version (e.g., '1.28.1')

Returns: Created processor entity with new UUID.

Tip: Use nifi_search or nifi_list_processor_types to find the correct type and bundle information.`,
      inputSchema: z.object({
        processGroupId: z.string().describe("Parent process group UUID"),
        type: z.string().describe("Fully-qualified processor class name"),
        name: z.string().min(1).describe("Display name for the processor"),
        positionX: z.number().default(0).describe("X canvas position"),
        positionY: z.number().default(0).describe("Y canvas position"),
        bundleGroup: z.string().optional().describe("Bundle group ID (e.g., 'org.apache.nifi')"),
        bundleArtifact: z.string().optional().describe("Bundle artifact ID"),
        bundleVersion: z.string().optional().describe("Bundle version"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ processGroupId, type, name, positionX, positionY, bundleGroup, bundleArtifact, bundleVersion }) => {
      try {
        const body = {
          revision: { version: 0 },
          component: {
            type,
            name,
            position: { x: positionX, y: positionY },
            ...(bundleGroup && bundleArtifact && bundleVersion ? {
              bundle: { group: bundleGroup, artifact: bundleArtifact, version: bundleVersion },
            } : {}),
          },
        };
        const data = await nifiPost<ProcessorEntity>(`/process-groups/${processGroupId}/processors`, body);
        return {
          content: [{
            type: "text",
            text: `Created processor '${data.component?.name}' (${data.id})\nType: ${data.component?.type}\nRevision: ${data.revision?.version}`,
          }],
        };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_update_processor",
    {
      title: "Update Processor",
      description: `Update processor configuration: name, properties, scheduling, relationships, or comments. Requires current revision version.

Args:
  - processorId (string): UUID of the processor
  - revisionVersion (number): Current revision version (from nifi_get_processor)
  - name (string): New display name (optional)
  - comments (string): New comments (optional)
  - properties (object): Properties to update as key-value pairs — only specified keys are changed (optional)
  - schedulingPeriod (string): e.g., '5 sec', '1 min', '0 sec' for event-driven (optional)
  - schedulingStrategy (string): 'TIMER_DRIVEN' or 'EVENT_DRIVEN' or 'CRON_DRIVEN' (optional)
  - concurrentlySchedulableTaskCount (number): Number of concurrent tasks (optional)
  - autoTerminatedRelationships (string[]): List of relationship names to auto-terminate (optional)
  - penaltyDuration (string): e.g., '30 sec' (optional)
  - yieldDuration (string): e.g., '1 sec' (optional)
  - bulletinLevel (string): 'DEBUG','INFO','WARN','ERROR' (optional)
  - runDurationMillis (number): Run duration hint in ms (optional)

Returns: Updated processor entity with new revision version.`,
      inputSchema: z.object({
        processorId: z.string().describe("Processor UUID"),
        revisionVersion: z.number().int().min(0).describe("Current revision version"),
        name: z.string().optional().describe("New display name"),
        comments: z.string().optional().describe("New comments"),
        properties: z.record(z.string(), z.string().nullable()).optional().describe("Properties to update (key-value pairs)"),
        schedulingPeriod: z.string().optional().describe("Scheduling period e.g., '5 sec'"),
        schedulingStrategy: z.enum(["TIMER_DRIVEN", "EVENT_DRIVEN", "CRON_DRIVEN"]).optional().describe("Scheduling strategy"),
        concurrentlySchedulableTaskCount: z.number().int().min(1).optional().describe("Number of concurrent tasks"),
        autoTerminatedRelationships: z.array(z.string()).optional().describe("Relationship names to auto-terminate"),
        penaltyDuration: z.string().optional().describe("Penalty duration e.g., '30 sec'"),
        yieldDuration: z.string().optional().describe("Yield duration e.g., '1 sec'"),
        bulletinLevel: z.enum(["DEBUG", "INFO", "WARN", "ERROR"]).optional().describe("Bulletin level"),
        runDurationMillis: z.number().int().min(0).optional().describe("Run duration hint in milliseconds"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ processorId, revisionVersion, name, comments, properties, schedulingPeriod,
      schedulingStrategy, concurrentlySchedulableTaskCount, autoTerminatedRelationships,
      penaltyDuration, yieldDuration, bulletinLevel, runDurationMillis }) => {
      try {
        const current = await nifiGet<ProcessorEntity>(`/processors/${processorId}`);
        const currentConfig = current.component?.config ?? {};
        const currentProps = currentConfig.properties ?? {};
        const body = {
          revision: { version: revisionVersion },
          id: processorId,
          component: {
            ...current.component,
            id: processorId,
            ...(name !== undefined ? { name } : {}),
            config: {
              ...currentConfig,
              ...(comments !== undefined ? { comments } : {}),
              ...(properties !== undefined ? { properties: { ...currentProps, ...properties } } : {}),
              ...(schedulingPeriod !== undefined ? { schedulingPeriod } : {}),
              ...(schedulingStrategy !== undefined ? { schedulingStrategy } : {}),
              ...(concurrentlySchedulableTaskCount !== undefined ? { concurrentlySchedulableTaskCount } : {}),
              ...(autoTerminatedRelationships !== undefined ? { autoTerminatedRelationships } : {}),
              ...(penaltyDuration !== undefined ? { penaltyDuration } : {}),
              ...(yieldDuration !== undefined ? { yieldDuration } : {}),
              ...(bulletinLevel !== undefined ? { bulletinLevel } : {}),
              ...(runDurationMillis !== undefined ? { runDurationMillis } : {}),
            },
          },
        };
        const data = await nifiPut<ProcessorEntity>(`/processors/${processorId}`, body);
        return {
          content: [{
            type: "text",
            text: `Updated processor '${data.component?.name}' (${data.id})\nNew revision: ${data.revision?.version}`,
          }],
        };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_set_processor_run_status",
    {
      title: "Set Processor Run Status",
      description: `Start, stop, or terminate a processor.

Args:
  - processorId (string): UUID of the processor
  - revisionVersion (number): Current revision version (from nifi_get_processor)
  - state ('RUNNING'|'STOPPED'|'TERMINATED'): Target state
    - RUNNING: Start the processor
    - STOPPED: Stop the processor gracefully
    - TERMINATED: Force-terminate all active threads

Returns: Confirmation of the state change.`,
      inputSchema: z.object({
        processorId: z.string().describe("Processor UUID"),
        revisionVersion: z.number().int().min(0).describe("Current revision version"),
        state: z.enum(["RUNNING", "STOPPED", "TERMINATED"]).describe("Target run state"),
        disconnectedNodeAcknowledged: z.boolean().default(false).describe("Acknowledge disconnected cluster node"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ processorId, revisionVersion, state, disconnectedNodeAcknowledged }) => {
      try {
        const body = {
          revision: { version: revisionVersion },
          state,
          disconnectedNodeAcknowledged,
        };
        const data = await nifiPut<ProcessorEntity>(`/processors/${processorId}/run-status`, body);
        return {
          content: [{
            type: "text",
            text: `Processor '${data.component?.name ?? processorId}' is now ${data.component?.state ?? state}.\nNew revision: ${data.revision?.version}`,
          }],
        };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_delete_processor",
    {
      title: "Delete Processor",
      description: `Delete a processor. The processor must be in STOPPED state before deleting.

Args:
  - processorId (string): UUID of the processor
  - revisionVersion (number): Current revision version

Returns: Confirmation of deletion.`,
      inputSchema: z.object({
        processorId: z.string().describe("Processor UUID"),
        revisionVersion: z.number().int().min(0).describe("Current revision version"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    async ({ processorId, revisionVersion }) => {
      try {
        await nifiDelete(`/processors/${processorId}`, { version: revisionVersion });
        return { content: [{ type: "text", text: `Processor ${processorId} deleted successfully.` }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_get_processor_status",
    {
      title: "Get Processor Status",
      description: `Get real-time status and statistics of a processor: run status, throughput, threads, bytes read/written.

Args:
  - processorId (string): UUID of the processor
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: Run status, active threads, input/output flow file counts, bytes read/written.`,
      inputSchema: z.object({
        processorId: z.string().describe("Processor UUID"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ processorId, response_format }) => {
      try {
        const data = await nifiGet<{ processorStatus: ProcessorStatusDTO }>(`/flow/processors/${processorId}/status`);
        if (response_format === "json") {
          return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
        }
        const s = data.processorStatus?.aggregateSnapshot;
        const lines = [
          `# Processor Status: ${data.processorStatus?.name ?? processorId}`,
          `- **Run Status**: ${data.processorStatus?.runStatus ?? s?.runStatus ?? "unknown"}`,
          `- **Active Threads**: ${s?.activeThreadCount ?? 0}`,
          `- **Terminated Threads**: ${s?.terminatedThreadCount ?? 0}`,
          `- **Input**: ${s?.input ?? "0 (0 bytes)"}`,
          `- **Output**: ${s?.output ?? "0 (0 bytes)"}`,
          `- **Read**: ${s?.read ?? "0 bytes"}`,
          `- **Written**: ${s?.written ?? "0 bytes"}`,
          `- **Tasks**: ${s?.tasks ?? "0"}`,
          `- **Task Duration**: ${s?.tasksDuration ?? "00:00:00.000"}`,
        ];
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );
}
