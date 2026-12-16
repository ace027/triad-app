import { buildApp } from "./app.ts";
import { loadConfig, type Config } from "./config.ts";

let config: Config;
try {
  config = loadConfig();
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}

const app = await buildApp(config);
for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, () => {
    app.close().then(() => process.exit(0));
  });
}
await app.listen({ host: config.HOST, port: config.PORT });
