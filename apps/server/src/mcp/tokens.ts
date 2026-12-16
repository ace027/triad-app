import { randomBytes } from "node:crypto";

const TTL_MS = 2 * 60 * 60 * 1000;

export interface TokenInfo {
  chatId: string;
  projectId: string | null;
}

/** In-memory per-turn MCP bearer tokens. `now` is injectable for tests. */
export class TokenStore {
  private tokens = new Map<string, TokenInfo & { exp: number }>();

  constructor(public now: () => number = Date.now) {}

  issue(info: TokenInfo): string {
    const token = randomBytes(32).toString("hex");
    this.tokens.set(token, { chatId: info.chatId, projectId: info.projectId, exp: this.now() + TTL_MS });
    return token;
  }

  resolve(token: string): TokenInfo | null {
    const t = this.tokens.get(token);
    if (!t) return null;
    if (t.exp <= this.now()) {
      this.tokens.delete(token);
      return null;
    }
    return { chatId: t.chatId, projectId: t.projectId };
  }

  revoke(token: string): void {
    this.tokens.delete(token);
  }
}
