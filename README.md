# shoppersmcp

Test MCP server (Streamable HTTP, stateless) protected by an **Okta Custom Authorization Server**.

```
src/server.ts    Express app, /mcp endpoint, PRM endpoint, HTTP 403 scope gate
src/config.ts    properties/env loading
src/auth.ts      jose JWKS verification, WWW-Authenticate challenges, req.auth
src/tools.ts     search_products, get_order_status, create_cart_checkout
src/mockData.ts  in-memory catalog and orders
```

## Run

```bash
npm install
cp config/mcp.properties.example config/mcp.properties   # fill in OKTA_ISSUER / OKTA_AUDIENCE
./start.sh               # = npm run dev, http://localhost:3000/mcp
```

## Okta setup checklist

1. **Custom Authorization Server**: Admin Console > Security > API > Authorization Servers > *Add Authorization Server*.
   - Name `shoppersmcp`, Audience `api://shoppersmcp`, Description anything.
   - Copy the **Issuer URI** (`https://<org>.okta.com/oauth2/<id>`) into `OKTA_ISSUER`.
   - (Requires the API Access Management feature; the built-in `default` server also works.)
2. **Scopes** (server > Scopes tab > *Add Scope*): `shoppers.read` and `shoppers.write`. Leave "Required" unchecked, tick "Include in public metadata".
3. **Test app**: Applications > *Create App Integration* > **API Services** (client credentials). Copy Client ID and Secret.
   - For user-context testing (real `sub`/`uid` of a person), also create an **OIDC Web/SPA app** with Authorization Code + PKCE and redirect URI `http://localhost:6274/oauth/callback` (MCP Inspector).
4. **Access Policy** (server > Access Policies > *Add New Access Policy*): name `shoppers-policy`, assign to the test app(s).
5. **Policy Rule** (*Add Rule*): grant types Client Credentials (and Authorization Code if used), scopes `shoppers.read` + `shoppers.write` (or a subset, to test 403), lifetime default.
6. **Optional**: Settings tab > Issuer = "Okta URL" (default). Claims `scp`, `cid`, `uid` are present by default in access tokens.

Note: the client-credentials `sub` is the client ID. `get_order_status` returns demo order `ORD-1001` for any authenticated caller.

## Testing

```bash
set -a; source config/mcp.properties; set +a

# 1. Discovery (public)
curl -s localhost:3000/.well-known/oauth-protected-resource | jq

# 2. No token -> 401 + WWW-Authenticate
curl -si -X POST localhost:3000/mcp -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | head -12

# 3. Get a token (client credentials)
TOKEN=$(curl -s -X POST "$OKTA_ISSUER/v1/token" \
  -u "$OKTA_CLIENT_ID:$OKTA_CLIENT_SECRET" \
  -d grant_type=client_credentials -d 'scope=shoppers.read shoppers.write' | jq -r .access_token)

# 4. List tools
curl -s -X POST localhost:3000/mcp -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# 5. search_products
curl -s -X POST localhost:3000/mcp -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"search_products","arguments":{"query":"coffee","max_price":30}}}'

# 6. get_order_status
curl -s -X POST localhost:3000/mcp -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_order_status","arguments":{"order_id":"ORD-1001"}}}'

# 7. create_cart_checkout
curl -s -X POST localhost:3000/mcp -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"create_cart_checkout","arguments":{"items":[{"product_id":"P-1003","quantity":2}],"shipping_address":"1 Main St, Springfield"}}}'

# 8. 403: request a read-only token, then call the write tool
RO=$(curl -s -X POST "$OKTA_ISSUER/v1/token" -u "$OKTA_CLIENT_ID:$OKTA_CLIENT_SECRET" \
  -d grant_type=client_credentials -d scope=shoppers.read | jq -r .access_token)
curl -si -X POST localhost:3000/mcp -H "Authorization: Bearer $RO" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"create_cart_checkout","arguments":{"items":[{"product_id":"P-1003","quantity":1}],"shipping_address":"1 Main St"}}}' | head -8

# 9. 401: garbage token
curl -si -X POST localhost:3000/mcp -H 'Authorization: Bearer abc.def.ghi' \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | head -6
```

### MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

Transport **Streamable HTTP**, URL `http://localhost:3000/mcp`. Either paste `$TOKEN` under *Authentication > Bearer Token*, or use the OAuth flow (the Inspector discovers Okta from the Protected Resource Metadata). Note that Okta does not support Dynamic Client Registration, so the OAuth flow requires pre-registering the Inspector as the OIDC app from step 3 and supplying its client ID.

## Deploy to Vercel

The Express app lives in `src/app.ts`. `api/index.ts` exports it as a serverless function and `vercel.json` rewrites all paths to it. The server is stateless, so it fits serverless.

1. Import the GitHub repo in Vercel (Framework preset: Other).
2. Set environment variables: `OKTA_ISSUER`, `OKTA_AUDIENCE`, and optionally `PUBLIC_URL` (defaults to the project's production URL).
3. Deploy, then verify: `curl https://<project>.vercel.app/.well-known/oauth-protected-resource`.
4. Optional: set `OKTA_AUDIENCE`/Okta resource settings to match the deployed URL if you use it as the audience.

Or via CLI: `npx vercel --prod`. Notes: in-memory orders reset between invocations, and Vercel deployment protection must be disabled for the MCP endpoint to be reachable by clients.
