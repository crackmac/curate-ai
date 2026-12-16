// App-side timestamp writes must match the schema defaults' strftime
// expression in src/lib/db/schema.ts; this helper is the single source of
// that format for JavaScript.
export function nowTimestamp(date = new Date()): string {
  return date.toISOString();
}
