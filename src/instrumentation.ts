export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { passwordWarning } = await import("./lib/auth-core");
    const warning = passwordWarning(process.env.ADMIN_PASSWORD);
    if (warning) console.warn(`[auth] ${warning.message}`);

    const { runMigrations } = await import("./lib/db/migrate");
    runMigrations();

    const { seed } = await import("./lib/db/seed");
    seed();

    const { startScheduler } = await import("./lib/scheduler");
    startScheduler();
  }
}
