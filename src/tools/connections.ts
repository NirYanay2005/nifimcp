import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nifiGet, nifiPost, nifiPut, nifiDelete, handleApiError } from "../client.js";
import { ConnectionEntity, ConnectionStatusDTO } from "../types.js";
import { CHARACTER_LIMIT } from "../constants.js";

const ResponseFormat = z.enum(["markdown", "json"]).default("markdown");

function truncate(text: string): string {
  if (text.length <= CHARACTER_LIMIT) return text;
  return text.slice(0, CHARACTER_LIMIT) + "\n\n[Response truncated.]";
}

interface ConnectionsEntity {
  connections?: ConnectionEntity[];
}

const ConnectableTypeSchema = z.enum([
  "PROCESSOR",
  "REMOTE_INPUT_PORT",
  "REMOTE_OUTPUT_PORT",
  "INPUT_PORT",
  "OUTPUT_PORT",
  "FUNNEL",
]);

export function registerConnectionTools(server: McpServer): void {

  server.registerTool(
    "nifi_list_connections",
    {
      title: "List Connections",
      description: `List all connections in a process group.

Args:
  - processGroupId (string): UUID of the process group, or 'root'
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: List of connections with source, destination, selected relationships, back-pressure thresholds, and queue stats.`,
      inputSchema: z.object({
        processGroupId: z.string().describe("Process group UUID or 'root'"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ processGroupId, response_format }) => {
      try {
        const data = await nifiGet<ConnectionsEntity>(`/process-groups/${processGroupId}/connections`);
        const connections = data.connections ?? [];
        if (response_format === "json") {
          return { content: [{ type: "text", text: truncate(JSON.stringify(data, null, 2)) }] };
        }
        if (!connections.length) {
          return { content: [{ type: "text", text: `No connections found in process group ${processGroupId}.` }] };
        }
        const lines = [`# Connections in ${processGroupId} (${connections.length})`, ""];
        for (const c of connections) {
          const comp = c.component;
          const src = comp?.source?.name ?? comp?.source?.id ?? "?";
          const dst = comp?.destination?.name ?? comp?.destination?.id ?? "?";
          lines.push(`## ${comp?.name ?? c.id} (${c.id})`);
          lines.push(`- **Source**: ${src} (${comp?.source?.type ?? "?"})`);
          lines.push(`- **Destination**: ${dst} (${comp?.destination?.type ?? "?"})`);
          if (comp?.selectedRelationships?.length) {
            lines.push(`- **Relationships**: ${comp.selectedRelationships.join(", ")}`);
          }
          lines.push(`- **Back Pressure**: ${comp?.backPressureObjectThreshold ?? 10000} objects / ${comp?.backPressureDataSizeThreshold ?? "1 GB"}`);
          lines.push(`- **Expiration**: ${comp?.flowFileExpiration ?? "0 sec"}`);
          lines.push(`- **Revision**: ${c.revision?.version ?? 0}`);
          lines.push("");
        }
        return { content: [{ type: "text", text: truncate(lines.join("\n")) }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_get_connection",
    {
      title: "Get Connection",
      description: `Get detailed information about a specific connection.

Args:
  - connectionId (string): UUID of the connection
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: Source, destination, relationships, back-pressure settings, prioritizers, and queue info.`,
      inputSchema: z.object({
        connectionId: z.string().describe("Connection UUID"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ connectionId, response_format }) => {
      try {
        const data = await nifiGet<ConnectionEntity>(`/connections/${connectionId}`);
        if (response_format === "json") {
          return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
        }
        const c = data.component;
        const lines = [
          `# Connection: ${c?.name ?? data.id}`,
          `- **ID**: ${data.id}`,
          `- **Source**: ${c?.source?.name ?? c?.source?.id ?? "?"} (${c?.source?.type ?? "?"})`,
          `- **Source Group**: ${c?.source?.groupId ?? ""}`,
          `- **Destination**: ${c?.destination?.name ?? c?.destination?.id ?? "?"} (${c?.destination?.type ?? "?"})`,
          `- **Destination Group**: ${c?.destination?.groupId ?? ""}`,
          `- **Relationships**: ${c?.selectedRelationships?.join(", ") ?? "none"}`,
          `- **Back Pressure Objects**: ${c?.backPressureObjectThreshold ?? 10000}`,
          `- **Back Pressure Size**: ${c?.backPressureDataSizeThreshold ?? "1 GB"}`,
          `- **FlowFile Expiration**: ${c?.flowFileExpiration ?? "0 sec"}`,
          `- **Prioritizers**: ${c?.prioritizers?.join(", ") ?? "none"}`,
          `- **Load Balance Strategy**: ${c?.loadBalanceStrategy ?? "DO_NOT_LOAD_BALANCE"}`,
          `- **Revision**: ${data.revision?.version ?? 0}`,
        ];
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_create_connection",
    {
      title: "Create Connection",
      description: `Create a connection between two components (processors, ports, funnels) in a process group.

Args:
  - processGroupId (string): UUID of the process group containing both components
  - sourceId (string): UUID of the source component
  - sourceType ('PROCESSOR'|'REMOTE_INPUT_PORT'|'REMOTE_OUTPUT_PORT'|'INPUT_PORT'|'OUTPUT_PORT'|'FUNNEL'): Source component type
  - sourceGroupId (string): Process group ID of the source (usually same as processGroupId)
  - destinationId (string): UUID of the destination component
  - destinationType: Destination component type
  - destinationGroupId (string): Process group ID of the destination
  - selectedRelationships (string[]): Relationship names to route (required for PROCESSOR sources, e.g., ['success', 'failure'])
  - name (string): Display name (optional)
  - backPressureObjectThreshold (number): Max queued objects before back pressure (default: 10000)
  - backPressureDataSizeThreshold (string): Max queued data size (default: '1 GB')
  - flowFileExpiration (string): Expiration period e.g., '0 sec' (default: '0 sec')

Returns: Created connection entity with new UUID.`,
      inputSchema: z.object({
        processGroupId: z.string().describe("Process group UUID containing both components"),
        sourceId: z.string().describe("Source component UUID"),
        sourceType: ConnectableTypeSchema.describe("Source component type"),
        sourceGroupId: z.string().describe("Process group ID of source"),
        destinationId: z.string().describe("Destination component UUID"),
        destinationType: ConnectableTypeSchema.describe("Destination component type"),
        destinationGroupId: z.string().describe("Process group ID of destination"),
        selectedRelationships: z.array(z.string()).default([]).describe("Relationship names to route"),
        name: z.string().optional().describe("Display name"),
        backPressureObjectThreshold: z.number().int().min(0).default(10000).describe("Back pressure object threshold"),
        backPressureDataSizeThreshold: z.string().default("1 GB").describe("Back pressure data size threshold e.g. '1 GB'"),
        flowFileExpiration: z.string().default("0 sec").describe("FlowFile expiration period"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ processGroupId, sourceId, sourceType, sourceGroupId, destinationId,
      destinationType, destinationGroupId, selectedRelationships, name,
      backPressureObjectThreshold, backPressureDataSizeThreshold, flowFileExpiration }) => {
      try {
        const body = {
          revision: { version: 0 },
          component: {
            ...(name ? { name } : {}),
            source: { id: sourceId, type: sourceType, groupId: sourceGroupId },
            destination: { id: destinationId, type: destinationType, groupId: destinationGroupId },
            selectedRelationships,
            backPressureObjectThreshold,
            backPressureDataSizeThreshold,
            flowFileExpiration,
          },
        };
        const data = await nifiPost<ConnectionEntity>(`/process-groups/${processGroupId}/connections`, body);
        return {
          content: [{
            type: "text",
            text: `Created connection (${data.id})\nSource: ${data.component?.source?.id} → Destination: ${data.component?.destination?.id}\nRelationships: ${data.component?.selectedRelationships?.join(", ") ?? "none"}\nRevision: ${data.revision?.version}`,
          }],
        };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_update_connection",
    {
      title: "Update Connection",
      description: `Update an existing connection's back pressure, expiration, relationships, or prioritizers. Requires current revision version.

Args:
  - connectionId (string): UUID of the connection
  - revisionVersion (number): Current revision version (from nifi_get_connection)
  - selectedRelationships (string[]): New list of relationship names (optional)
  - backPressureObjectThreshold (number): New back pressure threshold (optional)
  - backPressureDataSizeThreshold (string): New back pressure size e.g. '2 GB' (optional)
  - flowFileExpiration (string): New expiration e.g. '1 hour' (optional)
  - name (string): New display name (optional)
  - prioritizers (string[]): List of prioritizer class names (optional)

Returns: Updated connection entity with new revision version.`,
      inputSchema: z.object({
        connectionId: z.string().describe("Connection UUID"),
        revisionVersion: z.number().int().min(0).describe("Current revision version"),
        selectedRelationships: z.array(z.string()).optional().describe("Relationship names"),
        backPressureObjectThreshold: z.number().int().min(0).optional().describe("Back pressure object threshold"),
        backPressureDataSizeThreshold: z.string().optional().describe("Back pressure data size e.g. '2 GB'"),
        flowFileExpiration: z.string().optional().describe("FlowFile expiration e.g. '1 hour'"),
        name: z.string().optional().describe("Display name"),
        prioritizers: z.array(z.string()).optional().describe("Prioritizer class names"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ connectionId, revisionVersion, selectedRelationships, backPressureObjectThreshold,
      backPressureDataSizeThreshold, flowFileExpiration, name, prioritizers }) => {
      try {
        const current = await nifiGet<ConnectionEntity>(`/connections/${connectionId}`);
        const body = {
          revision: { version: revisionVersion },
          id: connectionId,
          component: {
            ...current.component,
            id: connectionId,
            ...(name !== undefined ? { name } : {}),
            ...(selectedRelationships !== undefined ? { selectedRelationships } : {}),
            ...(backPressureObjectThreshold !== undefined ? { backPressureObjectThreshold } : {}),
            ...(backPressureDataSizeThreshold !== undefined ? { backPressureDataSizeThreshold } : {}),
            ...(flowFileExpiration !== undefined ? { flowFileExpiration } : {}),
            ...(prioritizers !== undefined ? { prioritizers } : {}),
          },
        };
        const data = await nifiPut<ConnectionEntity>(`/connections/${connectionId}`, body);
        return {
          content: [{
            type: "text",
            text: `Updated connection ${data.id}\nNew revision: ${data.revision?.version}`,
          }],
        };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_delete_connection",
    {
      title: "Delete Connection",
      description: `Delete a connection. The connection's queue must be empty before deleting.

Args:
  - connectionId (string): UUID of the connection
  - revisionVersion (number): Current revision version

Returns: Confirmation of deletion.`,
      inputSchema: z.object({
        connectionId: z.string().describe("Connection UUID"),
        revisionVersion: z.number().int().min(0).describe("Current revision version"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    async ({ connectionId, revisionVersion }) => {
      try {
        await nifiDelete(`/connections/${connectionId}`, { version: revisionVersion });
        return { content: [{ type: "text", text: `Connection ${connectionId} deleted successfully.` }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_get_connection_status",
    {
      title: "Get Connection Status",
      description: `Get real-time queue status of a connection: queued flow files and bytes, input/output rates.

Args:
  - connectionId (string): UUID of the connection
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: Queue depth (count and size), input/output throughput, back pressure status.`,
      inputSchema: z.object({
        connectionId: z.string().describe("Connection UUID"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ connectionId, response_format }) => {
      try {
        const data = await nifiGet<{ connectionStatus: ConnectionStatusDTO }>(`/flow/connections/${connectionId}/status`);
        if (response_format === "json") {
          return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
        }
        const s = data.connectionStatus?.aggregateSnapshot;
        const lines = [
          `# Connection Status: ${data.connectionStatus?.name ?? connectionId}`,
          `- **Source**: ${data.connectionStatus?.sourceName ?? "?"}`,
          `- **Destination**: ${data.connectionStatus?.destinationName ?? "?"}`,
          `- **Queued**: ${s?.queued ?? "0 (0 bytes)"}`,
          `- **Queued Count**: ${s?.queuedCount ?? "0"}`,
          `- **Queued Size**: ${s?.queuedSize ?? "0 bytes"}`,
          `- **Input**: ${s?.input ?? "0 (0 bytes)"}`,
          `- **Output**: ${s?.output ?? "0 (0 bytes)"}`,
          `- **% Use (Count)**: ${s?.percentUseCount ?? 0}%`,
          `- **% Use (Bytes)**: ${s?.percentUseBytes ?? 0}%`,
        ];
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );
}
