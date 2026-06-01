import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nifiGet, nifiPost, nifiDelete, handleApiError } from "../client.js";
import { DropRequestEntity, ListingRequestEntity, FlowFileDTO } from "../types.js";
import { CHARACTER_LIMIT } from "../constants.js";

const ResponseFormat = z.enum(["markdown", "json"]).default("markdown");

function truncate(text: string): string {
  if (text.length <= CHARACTER_LIMIT) return text;
  return text.slice(0, CHARACTER_LIMIT) + "\n\n[Response truncated.]";
}

export function registerQueueTools(server: McpServer): void {

  server.registerTool(
    "nifi_list_flowfiles",
    {
      title: "List FlowFiles in Queue",
      description: `List FlowFiles queued in a connection. This submits an async listing request and polls until done.

Args:
  - connectionId (string): UUID of the connection
  - maxResults (number): Maximum number of FlowFiles to list (default: 100, max: 10000)
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: List of FlowFiles with UUID, filename, size, queue position, duration, and penalty status.

Note: For large queues, this is a sampling — it does not enumerate the entire queue.`,
      inputSchema: z.object({
        connectionId: z.string().describe("Connection UUID"),
        maxResults: z.number().int().min(1).max(10000).default(100).describe("Max FlowFiles to list"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ connectionId, maxResults, response_format }) => {
      try {
        // Submit listing request
        const submitData = await nifiPost<ListingRequestEntity>(
          `/flowfile-queues/${connectionId}/listing-requests`,
          { maxResults }
        );
        const requestId = submitData.listingRequest?.id;
        if (!requestId) {
          return { content: [{ type: "text", text: "Error: Failed to submit listing request — no request ID returned." }] };
        }

        // Poll until finished (up to 30 seconds)
        let listing = submitData.listingRequest;
        let attempts = 0;
        while (!listing?.finished && attempts < 30) {
          await new Promise(r => setTimeout(r, 1000));
          const pollData = await nifiGet<ListingRequestEntity>(
            `/flowfile-queues/${connectionId}/listing-requests/${requestId}`
          );
          listing = pollData.listingRequest;
          attempts++;
        }

        // Clean up the request
        await nifiDelete(`/flowfile-queues/${connectionId}/listing-requests/${requestId}`).catch(() => undefined);

        if (!listing?.finished) {
          return { content: [{ type: "text", text: `Listing request timed out after ${attempts}s. Queue may be very large.` }] };
        }

        const flowFiles = listing.flowFileSummaries ?? [];
        if (response_format === "json") {
          return { content: [{ type: "text", text: truncate(JSON.stringify(listing, null, 2)) }] };
        }
        const queueSize = listing.queueSize;
        const lines = [
          `# FlowFiles in Connection ${connectionId}`,
          `- **Total Queued**: ${queueSize?.objectCount ?? 0} objects (${queueSize?.byteCount ?? 0} bytes)`,
          `- **Listed**: ${flowFiles.length}`,
          "",
        ];
        if (!flowFiles.length) {
          lines.push("Queue is empty.");
        } else {
          for (const ff of flowFiles) {
            lines.push(`## ${ff.filename} (${ff.uuid})`);
            lines.push(`- **Position**: ${ff.position ?? "?"}`);
            lines.push(`- **Size**: ${ff.size ?? 0} bytes`);
            lines.push(`- **Queued Duration**: ${ff.queuedDuration ?? 0}ms`);
            lines.push(`- **Lineage Duration**: ${ff.lineageDuration ?? 0}ms`);
            lines.push(`- **Penalized**: ${ff.penalized ?? false}`);
            if (ff.clusterNodeAddress) lines.push(`- **Node**: ${ff.clusterNodeAddress}`);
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
    "nifi_get_flowfile",
    {
      title: "Get FlowFile Details",
      description: `Get detailed attributes of a specific FlowFile in a connection queue.

Args:
  - connectionId (string): UUID of the connection containing the FlowFile
  - flowFileUuid (string): UUID of the FlowFile
  - clusterNodeId (string): Node ID in a cluster (optional)
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: FlowFile attributes, content claim info, size, and lineage duration.`,
      inputSchema: z.object({
        connectionId: z.string().describe("Connection UUID"),
        flowFileUuid: z.string().describe("FlowFile UUID"),
        clusterNodeId: z.string().optional().describe("Cluster node ID"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ connectionId, flowFileUuid, clusterNodeId, response_format }) => {
      try {
        const params = clusterNodeId ? { clusterNodeId } : undefined;
        const data = await nifiGet<{ flowFile?: FlowFileDTO }>(
          `/flowfile-queues/${connectionId}/flowfiles/${flowFileUuid}`,
          params
        );
        const ff = data.flowFile;
        if (response_format === "json") {
          return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
        }
        const lines = [
          `# FlowFile: ${ff?.filename ?? flowFileUuid}`,
          `- **UUID**: ${ff?.uuid ?? flowFileUuid}`,
          `- **Size**: ${ff?.size ?? 0} bytes`,
          `- **Position**: ${ff?.position ?? "?"}`,
          `- **Queued Duration**: ${ff?.queuedDuration ?? 0}ms`,
          `- **Lineage Duration**: ${ff?.lineageDuration ?? 0}ms`,
          `- **Penalized**: ${ff?.penalized ?? false}`,
          `- **Content Claim Size**: ${ff?.contentClaimFileSize ?? "?"}`,
          "",
        ];
        if (ff?.attributes && Object.keys(ff.attributes).length) {
          lines.push("## Attributes");
          for (const [key, val] of Object.entries(ff.attributes)) {
            lines.push(`- **${key}**: ${val}`);
          }
        }
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_drop_queue",
    {
      title: "Drop Queue (Empty Connection)",
      description: `Drop all FlowFiles in a connection queue. This is irreversible — the data will be deleted.

Args:
  - connectionId (string): UUID of the connection whose queue to drop

Returns: Drop request status with count of dropped flow files.`,
      inputSchema: z.object({
        connectionId: z.string().describe("Connection UUID"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    async ({ connectionId }) => {
      try {
        // Submit drop request
        const submitData = await nifiPost<DropRequestEntity>(
          `/flowfile-queues/${connectionId}/drop-requests`,
          {}
        );
        const requestId = submitData.dropRequest?.id;
        if (!requestId) {
          return { content: [{ type: "text", text: "Error: Failed to submit drop request." }] };
        }

        // Poll until finished
        let drop = submitData.dropRequest;
        let attempts = 0;
        while (!drop?.finished && attempts < 60) {
          await new Promise(r => setTimeout(r, 1000));
          const pollData = await nifiGet<DropRequestEntity>(
            `/flowfile-queues/${connectionId}/drop-requests/${requestId}`
          );
          drop = pollData.dropRequest;
          attempts++;
        }

        // Clean up
        await nifiDelete(`/flowfile-queues/${connectionId}/drop-requests/${requestId}`).catch(() => undefined);

        if (drop?.failureReason) {
          return { content: [{ type: "text", text: `Drop failed: ${drop.failureReason}` }] };
        }

        return {
          content: [{
            type: "text",
            text: `Queue dropped for connection ${connectionId}\nDropped: ${drop?.dropped ?? "?"}\nOriginal: ${drop?.original ?? "?"}\nState: ${drop?.state ?? "complete"}`,
          }],
        };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );
}
