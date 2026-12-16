import { createInterface } from "node:readline";
import { hashPassword } from "../src/password.ts";

async function readLine(): Promise<string> {
  const rl = createInterface({ input: process.stdin });
  for await (const line of rl) {
    rl.close();
    return line;
  }
  return "";
}

const pw = process.argv[2] ?? (await readLine());
if (!pw) {
  console.error("usage: hash-password <password> (or pipe it on stdin)");
  process.exit(1);
}
console.log(hashPassword(pw));
