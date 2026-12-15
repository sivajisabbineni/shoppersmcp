import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';

/** Loads KEY=VALUE pairs from config/mcp.properties; real env vars win. */
function loadPropertiesFile(filePath: string): void {
  let raw: string;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch {
    return; // no local file, e.g. Render sets env vars directly
  }
  for (const [key, value] of Object.entries(dotenv.parse(raw))) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadPropertiesFile(path.resolve(__dirname, '..', 'config', 'mcp.properties'));
dotenv.config(); // also honour a plain .env if present

export interface OktaConfig {
  issuer: string;
  audience: string;
  publicUrl: string;
  port: number;
}

export function loadConfig(): OktaConfig {
  const issuer = process.env.OKTA_ISSUER?.replace(/\/+$/, '');
  const audience = process.env.OKTA_AUDIENCE;
  if (!issuer || !audience) {
    throw new Error('OKTA_ISSUER and OKTA_AUDIENCE must be set (see config/mcp.properties.example)');
  }
  const port = Number(process.env.PORT ?? 3000);
  return {
    issuer,
    audience,
    port,
    publicUrl: (process.env.PUBLIC_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : `http://localhost:${port}`)).replace(/\/+$/, ''),
  };
}
