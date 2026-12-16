import { z } from "zod";

const bool = (def: "true" | "false") =>
  z.enum(["true", "false"]).default(def).transform((v) => v === "true");

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default("0.0.0.0"),
  DATA_DIR: z.string().default("./data"),
  AUTH_PASSWORD_HASH: z.string({ required_error: "AUTH_PASSWORD_HASH is required" }).min(1, "AUTH_PASSWORD_HASH is required"),
  SESSION_SECRET: z
    .string({ required_error: "SESSION_SECRET is required" })
    .min(32, "SESSION_SECRET must be at least 32 characters"),
  COOKIE_SECURE: bool("false"),
  GITHUB_ENABLED: bool("true"),
  GITHUB_OWNER: z.string().default(""),
  GH_BIN: z.string().default("gh"),
  GIT_BIN: z.string().default("git"),
  CLAUDE_BIN: z.string().default("claude"),
  CLAUDE_PERMISSION_MODE: z.string().default("acceptEdits"),
  RUN_KILL_GRACE_MS: z.coerce.number().int().min(0).default(5000),
  CODEX_BIN: z.string().default("codex"),
  CODEX_SANDBOX: z.string().default("workspace-write"),
  WEB_DIST: z.string().default(new URL("../../web/dist", import.meta.url).pathname),
});

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid configuration:\n${lines.join("\n")}`);
  }
  return parsed.data;
}
