import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import type { UserClaims } from "./auth";
import { CATEGORIES, ORDERS, PRODUCTS, createdOrders, type Order } from "./mockData";

/** Tool -> required scope. server.ts also uses this to return HTTP 403 before dispatch. */
export const TOOL_SCOPES: Record<string, string> = {
  search_products: "shoppers.read",
  get_order_status: "shoppers.read",
  create_cart_checkout: "shoppers.write",
};

type Extra = { authInfo?: AuthInfo };

const text = (value: unknown, isError = false) => ({
  content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }],
  ...(isError ? { isError: true } : {}),
});

/** Defense in depth: re-check scope inside the tool even though HTTP layer already did. */
type ToolResult = ReturnType<typeof text>;
type AuthResult = { ok: false; error: ToolResult } | { ok: true; sub: string; uid?: string };

function authorize(tool: string, extra: Extra): AuthResult {
  const needed = TOOL_SCOPES[tool];
  const auth = extra.authInfo;
  if (!auth) return { ok: false, error: text("Unauthenticated", true) };
  if (!auth.scopes.includes(needed)) return { ok: false, error: text(`Forbidden: missing scope ${needed}`, true) };
  const claims = auth.extra?.claims as UserClaims | undefined;
  return { ok: true, sub: String(claims?.sub ?? auth.clientId), uid: claims?.uid as string | undefined };
}

export function registerTools(server: McpServer) {
  server.registerTool(
    "search_products",
    {
      description: "Search the product catalog. Requires scope shoppers.read.",
      inputSchema: {
        query: z.string().describe("Free-text search over product names; empty string matches all"),
        category: z.enum(CATEGORIES).optional().describe("Restrict to one category"),
        max_price: z.number().positive().optional().describe("Maximum unit price"),
      },
    },
    async ({ query, category, max_price }, extra) => {
      const a = authorize("search_products", extra);
      if (!a.ok) return a.error;
      const q = query.trim().toLowerCase();
      const results = PRODUCTS.filter(
        (p) =>
          (!q || p.name.toLowerCase().includes(q) || p.category.includes(q)) &&
          (!category || p.category === category) &&
          (max_price === undefined || p.price <= max_price),
      );
      return text({ count: results.length, results });
    },
  );

  server.registerTool(
    "get_order_status",
    {
      description: "Get tracking details for one of the authenticated user's orders. Requires scope shoppers.read.",
      inputSchema: { order_id: z.string().describe("Order id, e.g. ORD-1001") },
    },
    async ({ order_id }, extra) => {
      const a = authorize("get_order_status", extra);
      if (!a.ok) return a.error;
      const order: Order | undefined = [...ORDERS, ...createdOrders].find(
        (o) => o.orderId === order_id && (o.ownerSub === a.sub || o.ownerSub === "*"),
      );
      // Same message whether missing or owned by someone else: don't leak existence.
      if (!order) return text(`Order ${order_id} not found for this user`, true);
      const { ownerSub: _omit, ...visible } = order;
      return text({ ...visible, requestedBy: a.sub });
    },
  );

  server.registerTool(
    "create_cart_checkout",
    {
      description: "Create an order from cart items for the authenticated user. Requires scope shoppers.write.",
      inputSchema: {
        items: z
          .array(z.object({ product_id: z.string(), quantity: z.number().int().positive().max(100) }))
          .min(1),
        shipping_address: z.string().min(5),
      },
    },
    async ({ items, shipping_address }, extra) => {
      const a = authorize("create_cart_checkout", extra);
      if (!a.ok) return a.error;

      const unknown = items.filter((i) => !PRODUCTS.some((p) => p.id === i.product_id)).map((i) => i.product_id);
      if (unknown.length) return text(`Unknown product ids: ${unknown.join(", ")}`, true);
      const oos = items.filter((i) => !PRODUCTS.find((p) => p.id === i.product_id)!.inStock).map((i) => i.product_id);
      if (oos.length) return text(`Out of stock: ${oos.join(", ")}`, true);

      const lines = items.map((i) => {
        const p = PRODUCTS.find((x) => x.id === i.product_id)!;
        return { product_id: p.id, name: p.name, quantity: i.quantity, unit_price: p.price, line_total: +(p.price * i.quantity).toFixed(2) };
      });
      const total = +lines.reduce((s, l) => s + l.line_total, 0).toFixed(2);

      const orderId = `ORD-${Date.now().toString().slice(-6)}`;
      const now = new Date().toISOString();
      createdOrders.push({
        orderId,
        ownerSub: a.sub,
        status: "processing",
        carrier: "TBD",
        trackingNumber: "pending",
        eta: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10),
        items,
        total,
        events: [{ at: now, event: "Order placed" }],
      });
      return text({ confirmation: "ORDER_CONFIRMED", order_id: orderId, user: a.sub, shipping_address, lines, total, currency: "USD" });
    },
  );
}
