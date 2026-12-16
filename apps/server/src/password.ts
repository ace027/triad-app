import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const OPTS = { N: 16384, r: 8, p: 1 };
const KEYLEN = 64;

export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, KEYLEN, OPTS);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  try {
    const [tag, saltB64, hashB64, ...rest] = stored.split("$");
    if (tag !== "scrypt" || !saltB64 || !hashB64 || rest.length) return false;
    const salt = Buffer.from(saltB64, "base64");
    const expected = Buffer.from(hashB64, "base64");
    if (!salt.length || expected.length !== KEYLEN) return false;
    const actual = scryptSync(pw, salt, KEYLEN, OPTS);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
