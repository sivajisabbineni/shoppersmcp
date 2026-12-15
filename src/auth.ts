import type { NextFunction, Request, Response } from "express";
import type { OktaConfig } from "./config";
import { createRemoteJWKSet, errors as joseErrors, jwtVerify, type JWTPayload } from "jose";

/** Claims we expose to tools. */
export interface UserClaims extends JWTPayload {
  uid?: string;
  scp?: string[];
  cid?: string;
}

/** Shape the MCP SDK reads from `req.auth` and forwards to tool handlers as `extra.authInfo`. */
export interface AuthInfo {
  token: string;
  clientId: string;
  scopes: string[];
  expiresAt?: number;
  extra?: Record<string, unknown>;
}

declare module "express-serve-static-core" {
  interface Request {
    auth?: AuthInfo;
  }
}

export const resourceMetadataUrl = (cfg: OktaConfig) =>
  `${cfg.publicUrl}/.well-known/oauth-protected-resource`;

export function protectedResourceMetadata(cfg: OktaConfig) {
  return {
    resource: `${cfg.publicUrl}/mcp`,
    authorization_servers: [cfg.issuer],
    scopes_supported: ["shoppers.read", "shoppers.write"],
    bearer_methods_supported: ["header"],
    resource_name: "shoppersmcp",
  };
}

function challenge(cfg: OktaConfig, error?: string, description?: string, scope?: string): string {
  const parts = [`Bearer realm="shoppersmcp"`, `resource_metadata="${resourceMetadataUrl(cfg)}"`];
  if (error) parts.push(`error="${error}"`);
  if (description) parts.push(`error_description="${description.replace(/"/g, "'")}"`);
  if (scope) parts.push(`scope="${scope}"`);
  return parts.join(", ");
}

export function sendUnauthorized(res: Response, cfg: OktaConfig, error?: string, description?: string) {
  res
    .status(401)
    .set("WWW-Authenticate", challenge(cfg, error, description))
    .json({ error: error ?? "unauthorized", error_description: description ?? "Bearer token required" });
}

export function sendForbidden(res: Response, cfg: OktaConfig, scope: string) {
  res
    .status(403)
    .set("WWW-Authenticate", challenge(cfg, "insufficient_scope", `Missing required scope: ${scope}`, scope))
    .json({ error: "insufficient_scope", error_description: `Missing required scope: ${scope}` });
}

/** Normalises Okta's `scp` (array) – falls back to space-delimited `scope` if present. */
function extractScopes(p: UserClaims): string[] {
  if (Array.isArray(p.scp)) return p.scp;
  if (typeof p.scp === "string") return (p.scp as string).split(" ").filter(Boolean);
  const scope = (p as Record<string, unknown>).scope;
  return typeof scope === "string" ? scope.split(" ").filter(Boolean) : [];
}

export function createAuthMiddleware(cfg: OktaConfig) {
  // Okta custom auth server JWKS endpoint. jose caches keys and refreshes on unknown `kid`.
  const jwks = createRemoteJWKSet(new URL(`${cfg.issuer}/v1/keys`));

  return async function requireAuth(req: Request, res: Response, next: NextFunction) {
    const header = req.header("authorization");
    const match = header?.match(/^Bearer\s+(.+)$/i);
    if (!match) return sendUnauthorized(res, cfg);

    const token = match[1];
    try {
      const { payload } = await jwtVerify(token, jwks, {
        issuer: cfg.issuer,
        audience: cfg.audience,
        algorithms: ["RS256"],
      });
      const claims = payload as UserClaims;
      req.auth = {
        token,
        clientId: String(claims.cid ?? claims.sub ?? "unknown"),
        scopes: extractScopes(claims),
        expiresAt: claims.exp,
        extra: { claims },
      };
      next();
    } catch (err) {
      const reason =
        err instanceof joseErrors.JWTExpired
          ? "Token expired"
          : err instanceof joseErrors.JWTClaimValidationFailed
            ? `Invalid claim: ${err.claim}`
            : "Invalid token";
      console.warn(`[auth] rejected token: ${err instanceof Error ? err.message : err}`);
      sendUnauthorized(res, cfg, "invalid_token", reason);
    }
  };
}
