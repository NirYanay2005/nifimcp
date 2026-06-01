#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express from "express";

import { registerAccessTools } from "./tools/access.js";
import { registerProcessGroupTools } from "./tools/process-groups.js";
import { registerProcessorTools } from "./tools/processors.js";
import { registerConnectionTools } from "./tools/connections.js";
import { registerControllerServiceTools } from "./tools/controller-services.js";
import { registerFlowTools } from "./tools/flow.js";
import { registerQueueTools } from "./tools/queues.js";
import { registerProvenanceTools } from "./tools/provenance.js";

function createServer(): McpServer {
  const server = new McpServer({
    name: "nifi-mcp-server",
    version: "1.0.0",
  });

  registerAccessTools(server);
  registerProcessGroupTools(server);
  registerProcessorTools(server);
  registerConnectionTools(server);
  registerControllerServiceTools(server);
  registerFlowTools(server);
  registerQueueTools(server);
  registerProvenanceTools(server);

  return server;
}

async function runStdio(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`NiFi MCP server running via stdio — targeting ${process.env.NIFI_URL ?? "http://localhost:8080/nifi-api"}`);
}

async function runHTTP(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.post("/mcp", async (req, res) => {
    const server = createServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => transport.close());
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", nifiUrl: process.env.NIFI_URL ?? "http://localhost:8080/nifi-api" });
  });

  const port = parseInt(process.env.PORT ?? "3000");
  app.listen(port, () => {
    console.error(`NiFi MCP server running on http://localhost:${port}/mcp`);
    console.error(`Targeting NiFi at: ${process.env.NIFI_URL ?? "http://localhost:8080/nifi-api"}`);
  });
}

const transportMode = process.env.TRANSPORT ?? "stdio";
if (transportMode === "http") {
  runHTTP().catch((err: unknown) => {
    console.error("Fatal error:", err);
    process.exit(1);
  });
} else {
  runStdio().catch((err: unknown) => {
    console.error("Fatal error:", err);
    process.exit(1);
  });
}
