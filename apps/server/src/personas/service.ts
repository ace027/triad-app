import { asc, and, eq, inArray, ne } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { CreatePersonaInput, UpdatePersonaInput, type Persona } from "@agenthub/shared";
import type { Db } from "../db/client.ts";
import { agentRuns, personas } from "../db/schema.ts";

export class NameTakenError extends Error {}
export class PersonaInUseError extends Error {}
export class InvalidError extends Error {
  constructor(public issues: unknown) {
    super("invalid");
  }
}

type Row = typeof personas.$inferSelect;
const toPersona = (r: Row): Persona => ({ ...r, allowedTools: JSON.parse(r.allowedTools) as string[] });

export function listPersonas(db: Db): Persona[] {
  return db.select().from(personas).orderBy(asc(personas.name)).all().map(toPersona);
}

export function getPersona(db: Db, id: string): Persona | undefined {
  const r = db.select().from(personas).where(eq(personas.id, id)).get();
  return r && toPersona(r);
}

const nameExists = (db: Db, name: string, exceptId?: string) =>
  !!db.select().from(personas)
    .where(exceptId ? and(eq(personas.name, name), ne(personas.id, exceptId)) : eq(personas.name, name)).get();

export function createPersona(db: Db, input: unknown): Persona {
  const parsed = CreatePersonaInput.safeParse(input);
  if (!parsed.success) throw new InvalidError(parsed.error.issues);
  const d = parsed.data;
  return db.transaction((tx) => {
    if (nameExists(tx as unknown as Db, d.name)) throw new NameTakenError(d.name);
    if (d.isOrchestrator) tx.update(personas).set({ isOrchestrator: false }).run();
    const now = new Date().toISOString();
    const row = { id: randomUUID(), ...d, allowedTools: JSON.stringify(d.allowedTools), createdAt: now, updatedAt: now };
    tx.insert(personas).values(row).run();
    return toPersona(row);
  });
}

export function updatePersona(db: Db, id: string, input: unknown): Persona | undefined {
  const parsed = UpdatePersonaInput.safeParse(input);
  if (!parsed.success) throw new InvalidError(parsed.error.issues);
  const d = parsed.data;
  return db.transaction((tx) => {
    if (!tx.select().from(personas).where(eq(personas.id, id)).get()) return undefined;
    if (d.name !== undefined && nameExists(tx as unknown as Db, d.name, id)) throw new NameTakenError(d.name);
    if (d.isOrchestrator) tx.update(personas).set({ isOrchestrator: false }).where(ne(personas.id, id)).run();
    const { allowedTools, ...rest } = d;
    tx.update(personas)
      .set({ ...rest, ...(allowedTools && { allowedTools: JSON.stringify(allowedTools) }), updatedAt: new Date().toISOString() })
      .where(eq(personas.id, id)).run();
    return toPersona(tx.select().from(personas).where(eq(personas.id, id)).get()!);
  });
}

export function deletePersona(db: Db, id: string): boolean {
  return db.transaction((tx) => {
    if (!tx.select().from(personas).where(eq(personas.id, id)).get()) return false;
    const busy = tx.select({ id: agentRuns.id }).from(agentRuns)
      .where(and(eq(agentRuns.personaId, id), inArray(agentRuns.status, ["queued", "running"]))).get();
    if (busy) throw new PersonaInUseError(id);
    tx.delete(personas).where(eq(personas.id, id)).run();
    return true;
  });
}
