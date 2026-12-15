import cron, { type ScheduledTask } from "node-cron";
import { db } from "@/lib/db";
import { categories } from "@/lib/db/schema";

const USER_ID = 1;

declare global {
  var __curateScheduledTasks: ScheduledTask[] | undefined;
}

// Jobs import the pipeline at fire time, keeping the boot path free of the
// embeddings and LLM stack; a failed load only logs and never crashes the server.
function ingestCategory(category: string) {
  return async () => {
    try {
      const { runIngest } = await import("@/lib/ingest");
      console.log(`[scheduler] ingest (${category}):`, await runIngest(category));
    } catch (err) {
      console.error(`[scheduler] ingest (${category}) failed:`, err);
    }
  };
}

function curateCategory(category: string) {
  return async () => {
    try {
      const { runCurationPipeline } = await import("@/lib/curation/pipeline");
      console.log(
        `[scheduler] curate (${category}):`,
        await runCurationPipeline(USER_ID, category),
      );
    } catch (err) {
      console.error(`[scheduler] curate (${category}) failed:`, err);
    }
  };
}

// Held on `globalThis` so a second evaluation of this module reuses the same
// handles instead of double-registering every job.
function scheduledTasks(): ScheduledTask[] {
  if (!globalThis.__curateScheduledTasks) globalThis.__curateScheduledTasks = [];
  return globalThis.__curateScheduledTasks;
}

export function reconcileSchedules() {
  const tasks = scheduledTasks();
  for (const task of tasks) task.destroy();
  tasks.length = 0;

  const cats = db.select().from(categories).all();
  tasks.push(
    ...cats.flatMap((cat) => [
      cron.schedule(cat.ingestCron, ingestCategory(cat.slug)),
      cron.schedule(cat.curateCron, curateCategory(cat.slug)),
    ]),
  );

  console.log(
    `[scheduler] Registered ${cats.length} categories [${cats
      .map((c) => c.slug)
      .join(", ")}]: ingest+curate crons`
  );
}

export function startScheduler() {
  reconcileSchedules();
}
