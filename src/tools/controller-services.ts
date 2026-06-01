import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nifiGet, nifiPost, nifiPut, nifiDelete, handleApiError } from "../client.js";
import { ControllerServiceEntity } from "../types.js";
import { CHARACTER_LIMIT } from "../constants.js";

const ResponseFormat = z.enum(["markdown", "json"]).default("markdown");

function truncate(text: string): string {
  if (text.length <= CHARACTER_LIMIT) return text;
  return text.slice(0, CHARACTER_LIMIT) + "\n\n[Response truncated.]";
}

interface ControllerServicesEntity {
  controllerServices?: ControllerServiceEntity[];
}

export function registerControllerServiceTools(server: McpServer): void {

  server.registerTool(
    "nifi_list_controller_services",
    {
      title: "List Controller Services",
      description: `List all controller services in a process group or at the controller level.

Args:
  - processGroupId (string): UUID of the process group, or 'root', or omit for controller-level services
  - includeAncestorGroups (boolean): Include services from ancestor groups (default: true)
  - includeDescendantGroups (boolean): Include services from descendant groups (default: false)
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: List of controller services with ID, name, type, state, and validation status.`,
      inputSchema: z.object({
        processGroupId: z.string().optional().describe("Process group UUID or 'root' (omit for controller-level)"),
        includeAncestorGroups: z.boolean().default(true).describe("Include ancestor group services"),
        includeDescendantGroups: z.boolean().default(false).describe("Include descendant group services"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ processGroupId, includeAncestorGroups, includeDescendantGroups, response_format }) => {
      try {
        const path = processGroupId
          ? `/flow/process-groups/${processGroupId}/controller-services`
          : `/flow/controller/controller-services`;
        const params: Record<string, unknown> = {};
        if (processGroupId) {
          params["includeAncestorGroups"] = includeAncestorGroups;
          params["includeDescendantGroups"] = includeDescendantGroups;
        }
        const data = await nifiGet<ControllerServicesEntity>(path, params);
        const services = data.controllerServices ?? [];
        if (response_format === "json") {
          return { content: [{ type: "text", text: truncate(JSON.stringify(data, null, 2)) }] };
        }
        if (!services.length) {
          return { content: [{ type: "text", text: "No controller services found." }] };
        }
        const lines = [`# Controller Services (${services.length})`, ""];
        for (const svc of services) {
          const c = svc.component;
          lines.push(`## ${c?.name ?? svc.id} (${svc.id})`);
          lines.push(`- **Type**: ${c?.type?.split(".").pop() ?? c?.type ?? "unknown"}`);
          lines.push(`- **State**: ${c?.state ?? "unknown"}`);
          lines.push(`- **Validation**: ${c?.validationStatus ?? "unknown"}`);
          if (c?.validationErrors?.length) lines.push(`- **Errors**: ${c.validationErrors.join("; ")}`);
          lines.push(`- **Group**: ${c?.parentGroupId ?? "controller"}`);
          lines.push(`- **Revision**: ${svc.revision?.version ?? 0}`);
          lines.push("");
        }
        return { content: [{ type: "text", text: truncate(lines.join("\n")) }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_get_controller_service",
    {
      title: "Get Controller Service",
      description: `Get detailed configuration of a specific controller service.

Args:
  - controllerServiceId (string): UUID of the controller service
  - response_format ('markdown'|'json'): Output format (default: 'markdown')

Returns: Controller service name, type, state, properties, referencing components, and validation errors.`,
      inputSchema: z.object({
        controllerServiceId: z.string().describe("Controller service UUID"),
        response_format: ResponseFormat.describe("Output format"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ controllerServiceId, response_format }) => {
      try {
        const data = await nifiGet<ControllerServiceEntity>(`/controller-services/${controllerServiceId}`);
        if (response_format === "json") {
          return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
        }
        const c = data.component;
        const lines = [
          `# Controller Service: ${c?.name ?? data.id}`,
          `- **ID**: ${data.id}`,
          `- **Type**: ${c?.type ?? "unknown"}`,
          `- **State**: ${c?.state ?? "unknown"}`,
          `- **Validation**: ${c?.validationStatus ?? "unknown"}`,
          `- **Group**: ${c?.parentGroupId ?? "controller"}`,
          `- **Revision**: ${data.revision?.version ?? 0}`,
          "",
        ];
        if (c?.properties && Object.keys(c.properties).length) {
          lines.push("## Properties");
          for (const [key, val] of Object.entries(c.properties)) {
            lines.push(`- **${key}**: ${val ?? "(not set)"}`);
          }
          lines.push("");
        }
        if (c?.referencingComponents?.length) {
          lines.push(`## Referencing Components (${c.referencingComponents.length})`);
          for (const ref of c.referencingComponents) {
            lines.push(`- ${ref.component?.name ?? ref.id} (${ref.component?.type ?? "?"})`);
          }
          lines.push("");
        }
        if (c?.validationErrors?.length) {
          lines.push("## Validation Errors");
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
    "nifi_create_controller_service",
    {
      title: "Create Controller Service",
      description: `Create a new controller service in a process group or at the controller level.

Args:
  - processGroupId (string): UUID of the process group, or omit for controller-level service
  - type (string): Fully-qualified controller service class name (e.g., 'org.apache.nifi.dbcp.DBCPConnectionPool')
  - name (string): Display name
  - bundleGroup (string): Bundle group (optional)
  - bundleArtifact (string): Bundle artifact (optional)
  - bundleVersion (string): Bundle version (optional)

Returns: Created controller service entity with new UUID.`,
      inputSchema: z.object({
        processGroupId: z.string().optional().describe("Process group UUID (omit for controller-level)"),
        type: z.string().describe("Fully-qualified controller service class name"),
        name: z.string().min(1).describe("Display name"),
        bundleGroup: z.string().optional().describe("Bundle group ID"),
        bundleArtifact: z.string().optional().describe("Bundle artifact ID"),
        bundleVersion: z.string().optional().describe("Bundle version"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ processGroupId, type, name, bundleGroup, bundleArtifact, bundleVersion }) => {
      try {
        const path = processGroupId
          ? `/process-groups/${processGroupId}/controller-services`
          : `/controller/controller-services`;
        const body = {
          revision: { version: 0 },
          component: {
            type,
            name,
            ...(bundleGroup && bundleArtifact && bundleVersion ? {
              bundle: { group: bundleGroup, artifact: bundleArtifact, version: bundleVersion },
            } : {}),
          },
        };
        const data = await nifiPost<ControllerServiceEntity>(path, body);
        return {
          content: [{
            type: "text",
            text: `Created controller service '${data.component?.name}' (${data.id})\nType: ${data.component?.type}\nRevision: ${data.revision?.version}`,
          }],
        };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_update_controller_service",
    {
      title: "Update Controller Service",
      description: `Update a controller service's name, comments, or properties. Requires current revision version. The service must be DISABLED before updating most properties.

Args:
  - controllerServiceId (string): UUID of the controller service
  - revisionVersion (number): Current revision version (from nifi_get_controller_service)
  - name (string): New name (optional)
  - comments (string): New comments (optional)
  - properties (object): Properties to update as key-value pairs (optional)
  - annotationData (string): Annotation data (optional)

Returns: Updated controller service entity with new revision version.`,
      inputSchema: z.object({
        controllerServiceId: z.string().describe("Controller service UUID"),
        revisionVersion: z.number().int().min(0).describe("Current revision version"),
        name: z.string().optional().describe("New name"),
        comments: z.string().optional().describe("New comments"),
        properties: z.record(z.string(), z.string().nullable()).optional().describe("Properties to update"),
        annotationData: z.string().optional().describe("Annotation data"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ controllerServiceId, revisionVersion, name, comments, properties, annotationData }) => {
      try {
        const current = await nifiGet<ControllerServiceEntity>(`/controller-services/${controllerServiceId}`);
        const body = {
          revision: { version: revisionVersion },
          id: controllerServiceId,
          component: {
            ...current.component,
            id: controllerServiceId,
            ...(name !== undefined ? { name } : {}),
            ...(comments !== undefined ? { comments } : {}),
            ...(annotationData !== undefined ? { annotationData } : {}),
            ...(properties !== undefined ? {
              properties: { ...(current.component?.properties ?? {}), ...properties },
            } : {}),
          },
        };
        const data = await nifiPut<ControllerServiceEntity>(`/controller-services/${controllerServiceId}`, body);
        return {
          content: [{
            type: "text",
            text: `Updated controller service '${data.component?.name}' (${data.id})\nNew revision: ${data.revision?.version}`,
          }],
        };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_set_controller_service_state",
    {
      title: "Enable or Disable Controller Service",
      description: `Enable or disable a controller service.

Args:
  - controllerServiceId (string): UUID of the controller service
  - revisionVersion (number): Current revision version
  - state ('ENABLED'|'DISABLED'): Target state
  - disconnectedNodeAcknowledged (boolean): Acknowledge disconnected node (default: false)

Returns: Confirmation of state change.`,
      inputSchema: z.object({
        controllerServiceId: z.string().describe("Controller service UUID"),
        revisionVersion: z.number().int().min(0).describe("Current revision version"),
        state: z.enum(["ENABLED", "DISABLED"]).describe("Target state"),
        disconnectedNodeAcknowledged: z.boolean().default(false).describe("Acknowledge disconnected node"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ controllerServiceId, revisionVersion, state, disconnectedNodeAcknowledged }) => {
      try {
        const body = {
          revision: { version: revisionVersion },
          state,
          disconnectedNodeAcknowledged,
        };
        const data = await nifiPut<ControllerServiceEntity>(`/controller-services/${controllerServiceId}/run-status`, body);
        return {
          content: [{
            type: "text",
            text: `Controller service '${data.component?.name ?? controllerServiceId}' state changed to ${data.component?.state ?? state}.\nNew revision: ${data.revision?.version}`,
          }],
        };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_delete_controller_service",
    {
      title: "Delete Controller Service",
      description: `Delete a controller service. Must be DISABLED and have no referencing components before deleting.

Args:
  - controllerServiceId (string): UUID of the controller service
  - revisionVersion (number): Current revision version

Returns: Confirmation of deletion.`,
      inputSchema: z.object({
        controllerServiceId: z.string().describe("Controller service UUID"),
        revisionVersion: z.number().int().min(0).describe("Current revision version"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    async ({ controllerServiceId, revisionVersion }) => {
      try {
        await nifiDelete(`/controller-services/${controllerServiceId}`, { version: revisionVersion });
        return { content: [{ type: "text", text: `Controller service ${controllerServiceId} deleted successfully.` }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );
}
