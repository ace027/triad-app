export const TOOL_OUTPUT_LIMIT = 4000;
export const SUMMARY_LIMIT = 2000;

export const trunc = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);
