import app from "./app";
import { loadConfig } from "./config";

// Local / long-running entry point. On Vercel, api/index.ts exports the app instead.
const cfg = loadConfig();
app.listen(cfg.port, () => {
  console.log(`shoppersmcp listening on ${cfg.publicUrl}/mcp`);
  console.log(`  issuer:   ${cfg.issuer}\n  audience: ${cfg.audience}`);
});
