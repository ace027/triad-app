import { eq } from "drizzle-orm";
import { UpdateSettingsInput, type Settings } from "@agenthub/shared";
import type { Db } from "../db/client.ts";
import { settings } from "../db/schema.ts";

export class InvalidError extends Error {
  constructor(public issues: unknown) {
    super("invalid");
  }
}

const DEFAULTS: Settings = { globalMaxParallel: 4 };

/** Stored values override defaults; each key is a JSON value. */
export function getSettings(db: Db): Settings {
  const out: Settings = { ...DEFAULTS };
  for (const r of db.select().from(settings).all()) {
    if (r.key === "globalMaxParallel") out.globalMaxParallel = JSON.parse(r.value) as number;
  }
  return out;
}

export function updateSettings(db: Db, input: unknown): Settings {
  const parsed = UpdateSettingsInput.safeParse(input);
  if (!parsed.success) throw new InvalidError(parsed.error.issues);
  for (const [key, v] of Object.entries(parsed.data)) {
    const value = JSON.stringify(v);
    db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } }).run();
  }
  return getSettings(db);
}
