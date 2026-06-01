import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { nifiGet, nifiPost, nifiDelete, handleApiError, setAuthToken } from "../client.js";

export function registerAccessTools(server: McpServer): void {

  server.registerTool(
    "nifi_create_access_token",
    {
      title: "Create Access Token",
      description: `Authenticate with NiFi using username and password to obtain a JWT access token. The token will be used for all subsequent requests in this session.

Args:
  - username (string): NiFi username
  - password (string): NiFi password

Returns: Confirmation that the access token has been set.

Note: Alternatively, set NIFI_TOKEN environment variable with a pre-existing token, or NIFI_USERNAME + NIFI_PASSWORD for Basic auth.`,
      inputSchema: z.object({
        username: z.string().min(1).describe("NiFi username"),
        password: z.string().min(1).describe("NiFi password"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ username, password }) => {
      try {
        const formData = new URLSearchParams();
        formData.append("username", username);
        formData.append("password", password);

        const { getClient } = await import("../client.js");
        const response = await getClient().post<string>("/access/token", formData.toString(), {
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
        });

        const token = response.data;
        setAuthToken(token);
        return {
          content: [{
            type: "text",
            text: `Successfully authenticated as '${username}'. JWT token set for session. Token preview: ${token.slice(0, 20)}...`,
          }],
        };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_get_access_status",
    {
      title: "Get Access Status",
      description: `Check the current authentication status and user identity for this NiFi session.

Returns: Authentication status, user identity, and whether authentication is required.`,
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async () => {
      try {
        const data = await nifiGet<{ accessStatus?: { status?: string; identity?: string; message?: string } }>("/access");
        const s = data.accessStatus;
        const lines = [
          `# NiFi Access Status`,
          `- **Status**: ${s?.status ?? "unknown"}`,
          `- **Identity**: ${s?.identity ?? "anonymous"}`,
          `- **Message**: ${s?.message ?? ""}`,
        ];
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_get_current_user",
    {
      title: "Get Current User",
      description: `Get the identity and permissions of the currently authenticated NiFi user.

Returns: User identity and global/component-level permissions.`,
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async () => {
      try {
        const data = await nifiGet<{
          identity?: string;
          anonymous?: boolean;
          componentAccess?: Record<string, { canRead: boolean; canWrite: boolean }>;
          restricted?: { restrictedComponents?: Array<{ requiredPermission?: { id?: string; label?: string }; canRead?: boolean; canWrite?: boolean }> };
        }>("/flow/current-user");
        const lines = [
          `# Current NiFi User`,
          `- **Identity**: ${data.identity ?? "anonymous"}`,
          `- **Anonymous**: ${data.anonymous ?? false}`,
        ];
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );

  server.registerTool(
    "nifi_logout",
    {
      title: "Logout",
      description: `Log out of the current NiFi session, invalidating the access token.

Returns: Confirmation of logout.`,
      inputSchema: z.object({}),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async () => {
      try {
        await nifiDelete("/access/logout");
        return { content: [{ type: "text", text: "Logged out successfully." }] };
      } catch (e) {
        return { content: [{ type: "text", text: handleApiError(e) }] };
      }
    }
  );
}
