import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nifiGet, nifiPost, nifiDelete, handleApiError } from "../client.js";
import { ProvenanceEntity, ProvenanceEventDTO } from "../types.js";
import { CHARACTER_LIMIT } from "../constants.js";

const ResponseFormat = z.enum(["markdown", "json"]).default("markdown");

function truncate(text: string): string {
  if (text.length <= CHARACTER_LIMIT) return text;
  return text.slice(0, CHARACTER_LIMIT) + "\n\n[Response truncated. Use filters to narrow results.]";
}

export function registerProvenanceTools(server: McpServer): void {

  server.registerTool(
    "nifi_query_provenance",
    {
      title: "Query Provenance",
      description: `Submit a provenance query to search FlowFile lineage and event history. Polls until complete.

Args:
  - componentId (string): Filter by processor/component ID (optional)
  - componentName (string): Filter by component name (optional)
  - flowFileUuid (string): Filter by FlowFile UUID (optional)
  - filename (string): Filter by filename attribute (optional)
  - relationship (string): Filter by relationship name (optional)
  - transitUri (string): Filter by transit URI (optional)
  - startDate (string): Start date/time filter ISO8601 or 'MM/DD/YYYY HH:mm:ss' (optional)
  - endDate (string): End date/time filter (optional)
  - minimumFileSize (string): Minimum file size e.g. '1 KB' (optional)
  - maximumFileSize (string): Maximum file size (optional)
  - maxResults (number): Maximum events to return (default: 100, max: 1000)
  - clusterNodeId (string): Specific cluster node to query (optional)
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: Provenance events with timestamp, component, event type, FlowFile UUID, and attributes.`,
      inputSchema: z.object({
        componentId: z.string().optional().describe("Component/processor UUID"),
        componentName: z.string().optional().describe("Component name"),
        flowFileUuid: z.string().optional().describe("FlowFile UUID"),
        filename: z.string().optional().describe("Filename attribute value"),
        relationship: z.string().optional().describe("Relationship name"),
        transitUri: z.string().optional().describe("Transit URI"),
        startDate: z.string().optional().describe("Start date filter (ISO8601 or MM/DD/YYYY HH:mm:ss)"),
        endDate: z.string().optional().describe("End date filter"),
        minimumFileSize: z.string().optional().describe("Minimum file size e.g. '1 KB'"),
        maximumFileSize: z.string().optional().describe("Maximum file size"),
        maxResults: z.number().int().min(1).max(1000).default(100).describe("Maximum events"),
        clusterNodeId: z.string().optional().describe("Cluster node ID"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ componentId, componentName, flowFileUuid, filename, relationship, transitUri,
      startDate, endDate, minimumFileSize, maximumFileSize, maxResults, clusterNodeId, response_format }) => {
      try {
        const searchTerms: Record<string, { value: string; inverse: boolean }> = {};
        if (componentId) searchTerms["ProcessorID"] = { value: componentId, inverse: false };
        if (componentName) searchTerms["ProcessorName"] = { value: componentName, inverse: false };
        if (flowFileUuid) searchTerms["FlowFileUUID"] = { value: flowFileUuid, inverse: false };
        if (filename) searchTerms["Filename"] = { value: filename, inverse: false };
        if (relationship) searchTerms["Relationship"] = { value: relationship, inverse: false };
        if (transitUri) searchTerms["TransitURI"] = { value: transitUri, inverse: false };

        const requestBody = {
          provenance: {
            request: {
              searchTerms,
              ...(startDate ? { startDate } : {}),
              ...(endDate ? { endDate } : {}),
              ...(minimumFileSize ? { minimumFileSize } : {}),
              ...(maximumFileSize ? { maximumFileSize } : {}),
              maxResults,
              ...(clusterNodeId ? { clusterNodeId } : {}),
              summarize: false,
              incrementalResults: false,
            },
          },
        };

        // Submit query
        const submitData = await nifiPost<ProvenanceEntity>("/provenance", requestBody);
        const queryId = submitData.provenance?.id;
        if (!queryId) {
          return { content: [{ type: "text", text: "Error: Failed to submit provenance query." }] };
        }

        // Poll until finished
        let provenance = submitData.provenance;
        let attempts = 0;
        while (!provenance?.finished && attempts < 30) {
          await new Promise(r => setTimeout(r, 1000));
          const pollData = await nifiGet<ProvenanceEntity>(`/provenance/${queryId}`);
          provenance = pollData.provenance;
          attempts++;
        }

        // Clean up
        await nifiDelete(`/provenance/${queryId}`).catch(() => undefined);

        if (!provenance?.finished) {
          return { content: [{ type: "text", text: "Provenance query timed out. Try narrowing your search criteria." }] };
        }

        const events = provenance.results?.provenanceEvents ?? [];
        const total = provenance.results?.totalCount ?? 0;

        if (response_format === "json") {
          return { content: [{ type: "text", text: truncate(JSON.stringify(provenance.results, null, 2)) }] };
        }

        const lines = [
          `# Provenance Results`,
          `- **Total Events**: ${total}`,
          `- **Showing**: ${events.length}`,
          `- **Generated**: ${provenance.results?.generated ?? ""}`,
          `- **Oldest Event**: ${provenance.results?.oldestEvent ?? ""}`,
          "",
        ];

        if (provenance.results?.errors?.length) {
          lines.push("## Errors");
          for (const err of provenance.results.errors) lines.push(`- ${err}`);
          lines.push("");
        }

        if (!events.length) {
          lines.push("No provenance events found matching the search criteria.");
        } else {
          for (const e of events) {
            lines.push(`## Event ${e.eventId ?? e.id}`);
            lines.push(`- **Time**: ${e.eventTime ?? ""}`);
            lines.push(`- **Type**: ${e.eventType ?? "?"}`);
            lines.push(`- **Component**: ${e.componentName ?? e.componentId ?? "?"} (${e.componentType ?? "?"})`);
            lines.push(`- **FlowFile UUID**: ${e.flowFileUuid ?? ""}`);
            lines.push(`- **File Size**: ${e.fileSize ?? ""}`);
            lines.push(`- **Duration**: ${e.eventDuration ?? 0}ms`);
            if (e.transitUri) lines.push(`- **Transit URI**: ${e.transitUri}`);
            if (e.parentUuids?.length) lines.push(`- **Parent UUIDs**: ${e.parentUuids.join(", ")}`);
            if (e.childUuids?.length) lines.push(`- **Child UUIDs**: ${e.childUuids.join(", ")}`);
            lines.push("");
          }
        }

        return { content: [{ type: "text", text: truncate(lines.join("\n")) }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_get_provenance_event",
    {
      title: "Get Provenance Event",
      description: `Get details of a specific provenance event including all attributes and content claim info.

Args:
  - eventId (number): Numeric provenance event ID
  - clusterNodeId (string): Cluster node ID (optional)
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: Full event details including all attributes, before/after values, content claim, lineage.`,
      inputSchema: z.object({
        eventId: z.number().int().min(0).describe("Numeric provenance event ID"),
        clusterNodeId: z.string().optional().describe("Cluster node ID"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ eventId, clusterNodeId, response_format }) => {
      try {
        const params = clusterNodeId ? { clusterNodeId } : undefined;
        const data = await nifiGet<{ provenanceEvent?: ProvenanceEventDTO }>(
          `/provenance-events/${eventId}`,
          params
        );
        const e = data.provenanceEvent;
        if (response_format === "json") {
          return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
        }
        const lines = [
          `# Provenance Event ${eventId}`,
          `- **Type**: ${e?.eventType ?? "?"}`,
          `- **Time**: ${e?.eventTime ?? ""}`,
          `- **Duration**: ${e?.eventDuration ?? 0}ms`,
          `- **Component**: ${e?.componentName ?? e?.componentId ?? "?"} (${e?.componentType ?? "?"})`,
          `- **Group**: ${e?.groupId ?? ""}`,
          `- **FlowFile UUID**: ${e?.flowFileUuid ?? ""}`,
          `- **File Size**: ${e?.fileSize ?? ""}`,
          `- **Lineage Duration**: ${e?.lineageDuration ?? 0}ms`,
          "",
        ];
        if (e?.transitUri) {
          lines.push(`- **Transit URI**: ${e.transitUri}`);
          lines.push("");
        }
        if (e?.attributes?.length) {
          lines.push("## Attributes");
          for (const attr of e.attributes) {
            const changed = attr.value !== attr.previousValue ? " *(changed)*" : "";
            lines.push(`- **${attr.name}**: ${attr.value ?? ""}${changed}`);
            if (attr.value !== attr.previousValue) {
              lines.push(`  - Previous: ${attr.previousValue ?? "(not set)"}`);
            }
          }
          lines.push("");
        }
        if (e?.parentUuids?.length) {
          lines.push(`## Parent FlowFiles\n${e.parentUuids.join("\n")}\n`);
        }
        if (e?.childUuids?.length) {
          lines.push(`## Child FlowFiles\n${e.childUuids.join("\n")}\n`);
        }
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );
}
