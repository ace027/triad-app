import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { FastifyPluginAsync } from "fastify";
import { registerTools } from "./tools.ts";

/** Stateless Streamable HTTP MCP endpoint guarded by per-turn bearer tokens (outside the cookie guard). */
export const mcpPlugin: FastifyPluginAsync = async (app) => {
  app.route({
    method: ["POST", "GET", "DELETE"],
    url: "/mcp",
    handler: async (req, reply) => {
      const m = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "");
      const ctx = m ? app.mcpTokens.resolve(m[1]!) : null;
      if (!ctx) return reply.code(401).send({ error: "unauthorized" });
      if (req.method !== "POST") return reply.code(405).header("Allow", "POST").send({ error: "method_not_allowed" });

      const server = new McpServer({ name: "agenthub", version: "0.1.0" });
      registerTools(server, { app, chatId: ctx.chatId, projectId: ctx.projectId });
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      reply.hijack();
      reply.raw.on("close", () => {
        void transport.close();
        void server.close();
      });
      try {
        await server.connect(transport);
        await transport.handleRequest(req.raw, reply.raw, req.body);
      } catch (e) {
        req.log.error(e);
        if (!reply.raw.headersSent) {
          reply.raw.writeHead(500, { "Content-Type": "application/json" });
          reply.raw.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32603, message: "Internal server error" }, id: null }));
        } else if (!reply.raw.writableEnded) reply.raw.end();
      }
    },
  });
};
