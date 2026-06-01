import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nifiGet, nifiPost, nifiPut, nifiDelete, handleApiError } from "../client.js";
import {
  ProcessGroupEntity,
  ProcessGroupFlowEntity,
  ScheduleComponentsEntity,
} from "../types.js";
import { CHARACTER_LIMIT, ROOT_PROCESS_GROUP_ID } from "../constants.js";

const ResponseFormat = z.enum(["markdown", "json"]).default("markdown");

function truncate(text: string): string {
  if (text.length <= CHARACTER_LIMIT) return text;
  return text.slice(0, CHARACTER_LIMIT) + "\n\n[Response truncated. Use pagination or filters to narrow results.]";
}

export function registerProcessGroupTools(server: McpServer): void {

  server.registerTool(
    "nifi_get_flow",
    {
      title: "Get NiFi Flow",
      description: `Retrieve the flow contents of a process group — all processors, connections, ports, child process groups, remote process groups, funnels, and labels.

Use this as the primary tool to explore and inspect a NiFi flow. Start with processGroupId='root' to see the top-level flow.

Args:
  - processGroupId (string): UUID of the process group, or 'root' for the top-level group (default: 'root')
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: Full flow snapshot including all child components with their IDs, names, types, states, and positions.

Examples:
  - "Show me the top-level flow" → processGroupId='root'
  - "What processors are in group abc-123?" → processGroupId='abc-123'`,
      inputSchema: z.object({
        processGroupId: z.string().default(ROOT_PROCESS_GROUP_ID).describe("Process group UUID or 'root'"),
        response_format: ResponseFormat.describe("Output format: 'markdown' or 'json'"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ processGroupId, response_format }) => {
      try {
        const data = await nifiGet<ProcessGroupFlowEntity>(`/flow/process-groups/${processGroupId}`);
        const flow = data.processGroupFlow?.flow;
        if (response_format === "json") {
          return { content: [{ type: "text", text: truncate(JSON.stringify(data, null, 2)) }] };
        }
        const lines: string[] = [`# Flow: ${data.processGroupFlow?.id ?? processGroupId}`, ""];
        const pg = data.processGroupFlow;
        if (pg?.breadcrumb?.breadcrumb?.name) lines.push(`**Name**: ${pg.breadcrumb.breadcrumb.name}`, "");
        if (flow?.processors?.length) {
          lines.push(`## Processors (${flow.processors.length})`);
          for (const p of flow.processors) {
            lines.push(`- **${p.component?.name ?? p.id}** (${p.id})`);
            lines.push(`  - Type: ${p.component?.type?.split(".").pop() ?? "unknown"}`);
            lines.push(`  - State: ${p.component?.state ?? "unknown"}`);
          }
          lines.push("");
        }
        if (flow?.processGroups?.length) {
          lines.push(`## Process Groups (${flow.processGroups.length})`);
          for (const g of flow.processGroups) {
            lines.push(`- **${g.component?.name ?? g.id}** (${g.id})`);
            lines.push(`  - Running: ${g.runningCount ?? 0}, Stopped: ${g.stoppedCount ?? 0}, Invalid: ${g.invalidCount ?? 0}`);
          }
          lines.push("");
        }
        if (flow?.connections?.length) {
          lines.push(`## Connections (${flow.connections.length})`);
          for (const c of flow.connections) {
            const src = c.component?.source?.name ?? c.component?.source?.id ?? "?";
            const dst = c.component?.destination?.name ?? c.component?.destination?.id ?? "?";
            lines.push(`- **${c.component?.name ?? c.id}** (${c.id}): ${src} → ${dst}`);
            if (c.component?.selectedRelationships?.length) {
              lines.push(`  - Relationships: ${c.component.selectedRelationships.join(", ")}`);
            }
          }
          lines.push("");
        }
        if (flow?.inputPorts?.length) {
          lines.push(`## Input Ports (${flow.inputPorts.length})`);
          for (const p of flow.inputPorts) lines.push(`- **${p.component?.name ?? p.id}** (${p.id}) — ${p.component?.state ?? "?"}`);
          lines.push("");
        }
        if (flow?.outputPorts?.length) {
          lines.push(`## Output Ports (${flow.outputPorts.length})`);
          for (const p of flow.outputPorts) lines.push(`- **${p.component?.name ?? p.id}** (${p.id}) — ${p.component?.state ?? "?"}`);
          lines.push("");
        }
        if (flow?.funnels?.length) {
          lines.push(`## Funnels (${flow.funnels.length})`);
          for (const f of flow.funnels) lines.push(`- ${f.id}`);
          lines.push("");
        }
        return { content: [{ type: "text", text: truncate(lines.join("\n")) }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_get_process_group",
    {
      title: "Get Process Group",
      description: `Get details of a specific process group by ID, including its component counts and status.

Args:
  - processGroupId (string): UUID of the process group, or 'root'
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: Process group name, ID, parent, running/stopped/invalid component counts, revision version.`,
      inputSchema: z.object({
        processGroupId: z.string().describe("Process group UUID or 'root'"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ processGroupId, response_format }) => {
      try {
        const data = await nifiGet<ProcessGroupEntity>(`/process-groups/${processGroupId}`);
        if (response_format === "json") {
          return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
        }
        const c = data.component;
        const lines = [
          `# Process Group: ${c?.name ?? data.id}`,
          `- **ID**: ${data.id}`,
          `- **Parent ID**: ${c?.parentGroupId ?? "none"}`,
          `- **Comments**: ${c?.comments ?? ""}`,
          `- **Running**: ${c?.runningCount ?? 0}`,
          `- **Stopped**: ${c?.stoppedCount ?? 0}`,
          `- **Invalid**: ${c?.invalidCount ?? 0}`,
          `- **Disabled**: ${c?.disabledCount ?? 0}`,
          `- **Input Ports**: ${c?.inputPortCount ?? 0}`,
          `- **Output Ports**: ${c?.outputPortCount ?? 0}`,
          `- **Revision Version**: ${data.revision?.version ?? 0}`,
        ];
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_create_process_group",
    {
      title: "Create Process Group",
      description: `Create a new process group inside a parent process group.

Args:
  - parentGroupId (string): UUID of the parent process group (use 'root' for top level)
  - name (string): Name for the new process group
  - positionX (number): X canvas position (default: 0)
  - positionY (number): Y canvas position (default: 0)
  - comments (string): Optional description

Returns: The created process group entity with its new UUID.`,
      inputSchema: z.object({
        parentGroupId: z.string().describe("Parent process group UUID or 'root'"),
        name: z.string().min(1).describe("Name for the new process group"),
        positionX: z.number().default(0).describe("X position on canvas"),
        positionY: z.number().default(0).describe("Y position on canvas"),
        comments: z.string().optional().describe("Optional description/comments"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ parentGroupId, name, positionX, positionY, comments }) => {
      try {
        const body = {
          revision: { version: 0 },
          component: {
            name,
            position: { x: positionX, y: positionY },
            ...(comments ? { comments } : {}),
          },
        };
        const data = await nifiPost<ProcessGroupEntity>(`/process-groups/${parentGroupId}/process-groups`, body);
        return {
          content: [{
            type: "text",
            text: `Created process group '${data.component?.name}' with ID: ${data.id}\nRevision version: ${data.revision?.version}`,
          }],
        };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_update_process_group",
    {
      title: "Update Process Group",
      description: `Update the name, comments, or position of a process group. You must provide the current revision version (get it from nifi_get_process_group).

Args:
  - processGroupId (string): UUID of the process group to update
  - revisionVersion (number): Current revision version (required for optimistic locking)
  - name (string): New name (optional)
  - comments (string): New comments (optional)
  - positionX (number): New X position (optional)
  - positionY (number): New Y position (optional)

Returns: Updated process group entity.`,
      inputSchema: z.object({
        processGroupId: z.string().describe("Process group UUID"),
        revisionVersion: z.number().int().min(0).describe("Current revision version from nifi_get_process_group"),
        name: z.string().optional().describe("New name"),
        comments: z.string().optional().describe("New comments"),
        positionX: z.number().optional().describe("New X position"),
        positionY: z.number().optional().describe("New Y position"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ processGroupId, revisionVersion, name, comments, positionX, positionY }) => {
      try {
        const current = await nifiGet<ProcessGroupEntity>(`/process-groups/${processGroupId}`);
        const body = {
          revision: { version: revisionVersion },
          id: processGroupId,
          component: {
            ...current.component,
            id: processGroupId,
            ...(name !== undefined ? { name } : {}),
            ...(comments !== undefined ? { comments } : {}),
            ...(positionX !== undefined || positionY !== undefined ? {
              position: {
                x: positionX ?? current.component?.position?.x ?? 0,
                y: positionY ?? current.component?.position?.y ?? 0,
              },
            } : {}),
          },
        };
        const data = await nifiPut<ProcessGroupEntity>(`/process-groups/${processGroupId}`, body);
        return {
          content: [{
            type: "text",
            text: `Updated process group '${data.component?.name}' (${data.id})\nNew revision version: ${data.revision?.version}`,
          }],
        };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_delete_process_group",
    {
      title: "Delete Process Group",
      description: `Delete a process group. The group must be stopped and empty of running components.

Args:
  - processGroupId (string): UUID of the process group to delete
  - revisionVersion (number): Current revision version (from nifi_get_process_group)

Returns: Confirmation of deletion.`,
      inputSchema: z.object({
        processGroupId: z.string().describe("Process group UUID"),
        revisionVersion: z.number().int().min(0).describe("Current revision version"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    async ({ processGroupId, revisionVersion }) => {
      try {
        await nifiDelete(`/process-groups/${processGroupId}`, { version: revisionVersion });
        return { content: [{ type: "text", text: `Process group ${processGroupId} deleted successfully.` }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_schedule_process_group",
    {
      title: "Schedule Process Group",
      description: `Start or stop all components within a process group.

Args:
  - processGroupId (string): UUID of the process group (use 'root' for all)
  - state ('RUNNING'|'STOPPED'): Target state for components
  - disconnectedNodeAcknowledged (boolean): Set true if operating on a disconnected cluster node (default: false)

Returns: Confirmation with the scheduled state.

Examples:
  - Start all processors: state='RUNNING'
  - Stop all processors: state='STOPPED'`,
      inputSchema: z.object({
        processGroupId: z.string().describe("Process group UUID or 'root'"),
        state: z.enum(["RUNNING", "STOPPED"]).describe("Target state: 'RUNNING' to start, 'STOPPED' to stop"),
        disconnectedNodeAcknowledged: z.boolean().default(false).describe("Acknowledge disconnected node"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ processGroupId, state, disconnectedNodeAcknowledged }) => {
      try {
        const body: ScheduleComponentsEntity = {
          id: processGroupId,
          state,
          disconnectedNodeAcknowledged,
        };
        await nifiPut<ScheduleComponentsEntity>(`/flow/process-groups/${processGroupId}`, body);
        return {
          content: [{
            type: "text",
            text: `Process group ${processGroupId} scheduled to ${state}.`,
          }],
        };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );
}
