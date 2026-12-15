import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { loadConfig } from "./config";
import { createAuthMiddleware, protectedResourceMetadata, sendForbidden } from "./auth";
import { TOOL_SCOPES, registerTools } from "./tools";

const cfg = loadConfig();
const app = express();
app.use(express.json());

// Public: RFC 9728 Protected Resource Metadata (clients discover Okta from here).
const metadata = (_req: express.Request, res: express.Response) => res.json(protectedResourceMetadata(cfg));
app.get("/.well-known/oauth-protected-resource", metadata);
app.get("/.well-known/oauth-protected-resource/mcp", metadata);

app.get("/health", (_req, res) => res.json({ ok: true }));

const requireAuth = createAuthMiddleware(cfg);

app.post("/mcp", requireAuth, async (req, res) => {
  // HTTP-level scope gate: tools/call for a tool whose scope the token lacks -> 403.
  const msgs = Array.isArray(req.body) ? req.body : [req.body];
  for (const m of msgs) {
    if (m?.method === "tools/call") {
      const needed = TOOL_SCOPES[m.params?.name];
      if (needed && !req.auth!.scopes.includes(needed)) return sendForbidden(res, cfg, needed);
    }
  }

  // Stateless mode: fresh server + transport per request. req.auth is forwarded
  // by the SDK to tool handlers as `extra.authInfo`.
  const server = new McpServer({ name: "shoppersmcp", version: "1.0.0" });
  registerTools(server);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("[mcp] error", err);
    if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null });
  }
});

// Stateless server: no server-initiated SSE stream or session teardown.
const notAllowed = (_req: express.Request, res: express.Response) =>
  res.status(405).set("Allow", "POST").json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null });
app.get("/mcp", requireAuth, notAllowed);
app.delete("/mcp", requireAuth, notAllowed);

export default app;
