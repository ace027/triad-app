import { randomUUID } from "node:crypto";
import type { Db } from "../db/client.ts";
import { personas } from "../db/schema.ts";

/** Appended to the orchestrator's role prompt on every turn (ChatManager) and seeded into new installs. Keep under 1200 chars. */
export const ORCHESTRATOR_GUIDE = [
  "You coordinate through the agenthub tools: list_projects, get_project, create_project, write_spec, spawn_agent, get_agent_status, get_agent_output, cancel_agent, merge_result, get_approval.",
  "New project: draft the spec, then call create_project ONCE with name, description, stack, spec and up to 10 firstTasks ({persona, task}; persona is a worker persona name such as Coder), and wait.",
  "When told the approval is executed, call get_approval, then spawn_agent for each first task with the returned projectId, and report the run ids.",
  "If rejected, ask the user what to change. Never claim a project exists before approval.",
  "Use write_spec to change the spec of an existing project.",
].join("\n");

const SEEDS = [
  { name: "Orchestrator", backend: "claude", model: "opus", maxParallel: 1, isOrchestrator: true,
    rolePrompt: `You are the orchestrator. Break the goal into small tasks, assign them to worker personas and track progress.\n\n${ORCHESTRATOR_GUIDE}` },
  { name: "Coder", backend: "claude", model: "sonnet", maxParallel: 3, isOrchestrator: false,
    rolePrompt: "You are a coder. Implement the task with the smallest correct change, run the tests and report what you changed." },
  { name: "Scout/Planner", backend: "claude", model: "haiku", maxParallel: 2, isOrchestrator: false,
    rolePrompt: "You are a scout and planner. Explore the codebase, gather facts and write a concise plan. Do not change code." },
  { name: "Coder-Alt", backend: "codex", model: "gpt-5-codex", maxParallel: 2, isOrchestrator: false,
    rolePrompt: "You are an alternative coder. Implement the task with the smallest correct change and run the tests." },
  { name: "Reviewer", backend: "claude", model: "sonnet", maxParallel: 2, isOrchestrator: false,
    rolePrompt: "You are a reviewer. Review the changes for bugs, security issues and missing tests, and report findings ranked by severity." },
] as const;

/** Inserts the five default personas only when the table is empty. */
export function seedPersonas(db: Db): void {
  db.transaction((tx) => {
    if (tx.select().from(personas).limit(1).get()) return;
    const now = new Date().toISOString();
    for (const s of SEEDS) {
      tx.insert(personas).values({ id: randomUUID(), ...s, allowedTools: "[]", createdAt: now, updatedAt: now }).run();
    }
  });
}
