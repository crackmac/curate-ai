import { db } from "@/lib/db";
import {
  contentItems,
  curatedItems,
  interactions,
  userPreferences,
  sources,
} from "@/lib/db/schema";
import {
  eq,
  desc,
  and,
  isNull,
  isNotNull,
  inArray,
  notInArray,
  gte,
  lt,
} from "drizzle-orm";
import {
  generateEmbedding,
  embeddingToBuffer,
  bufferToEmbedding,
} from "./embeddings";
import {
  demoteLookalikes,
  rankBySimilarity,
  weightedInterestVector,
} from "./similarity";
import { positiveSignalWeights, topicSignalWeight } from "./signals";
import { excludedFromCuration } from "./exclusion";
import { rankWithLLM, type RankedItem } from "./ranker";

const MAX_CANDIDATES = 100;
const CANDIDATE_POOL_SIZE = 400;
const RECENT_LOOKBACK_DAYS = 7;
const FRESHNESS_HALF_LIFE_DAYS = 5;
const FRESHNESS_FLOOR = 0.45;
const FALLBACK_PUBLISHED_AT = "1970-01-01T00:00:00.000Z";

export async function runCurationPipeline(userId: number, category?: string) {
  const today = new Date().toISOString().split("T")[0];

  // Items the User has interacted with never appear in a later Digest. Read
  // today's Digest before its slice is cleared, for the same-day exception.
  const todaysDigestIds = new Set(
    db
      .select({ id: curatedItems.contentItemId })
      .from(curatedItems)
      .where(
        and(
          eq(curatedItems.userId, userId),
          eq(curatedItems.digestDate, today),
        ),
      )
      .all()
      .map((r) => r.id),
  );
  const excludedIds = [
    ...excludedFromCuration(
      db
        .select({
          contentItemId: interactions.contentItemId,
          type: interactions.type,
        })
        .from(interactions)
        .where(eq(interactions.userId, userId))
        .all(),
      todaysDigestIds,
    ),
  ];
  // shortcut: passes every excluded id as a bound parameter; fine at
  // single-user scale, switch to a subquery past ~30k interacted items.
  const notExcluded =
    excludedIds.length > 0
      ? notInArray(contentItems.id, excludedIds)
      : undefined;

  // Clear any existing curation for today so we can re-curate. When scoped to
  // a category, only clear that category's slice so other categories'
  // same-day digests aren't disturbed.
  if (category) {
    const categoryItemIds = db
      .select({ id: contentItems.id })
      .from(contentItems)
      .innerJoin(sources, eq(contentItems.sourceId, sources.id))
      .where(eq(sources.category, category))
      .all()
      .map((r) => r.id);

    db.delete(curatedItems)
      .where(
        and(
          eq(curatedItems.userId, userId),
          eq(curatedItems.digestDate, today),
          inArray(curatedItems.contentItemId, categoryItemIds),
        ),
      )
      .run();
  } else {
    db.delete(curatedItems)
      .where(
        and(
          eq(curatedItems.userId, userId),
          eq(curatedItems.digestDate, today),
        ),
      )
      .run();
  }

  // 1. Generate embeddings for items that don't have them yet, scoped to this
  // category so a category with a small backlog isn't starved behind a
  // larger category's backlog when each curates on its own cadence.
  const embedded = await generateMissingEmbeddings(category);
  console.log(`[curate] Embedded ${embedded} previously-unembedded items`);

  // 2. Build the Interest Profile from Topics and Positive Signals
  const prefs = db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .get();
  const userTopics: string[] = prefs ? JSON.parse(prefs.topics) : [];
  const interestVector = await buildInterestVector(userId, userTopics);

  // 3. Get recent content with embeddings, with older backfill when needed.
  const recentCutoffIso = new Date(
    Date.now() - RECENT_LOOKBACK_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  const recentCandidates = db
    .select({
      id: contentItems.id,
      title: contentItems.title,
      summary: contentItems.summary,
      type: contentItems.type,
      author: contentItems.author,
      embedding: contentItems.embedding,
      sourceId: contentItems.sourceId,
      sourceName: sources.name,
      sourceType: sources.type,
      publishedAt: contentItems.publishedAt,
    })
    .from(contentItems)
    .innerJoin(sources, eq(contentItems.sourceId, sources.id))
    .where(
      category
        ? and(
            isNotNull(contentItems.embedding),
            notExcluded,
            eq(sources.category, category),
            gte(contentItems.publishedAt, recentCutoffIso),
          )
        : and(
            isNotNull(contentItems.embedding),
            notExcluded,
            gte(contentItems.publishedAt, recentCutoffIso),
          ),
    )
    .orderBy(desc(contentItems.publishedAt))
    .limit(CANDIDATE_POOL_SIZE)
    .all();

  const olderSlots = CANDIDATE_POOL_SIZE - recentCandidates.length;
  const olderBackfill =
    olderSlots > 0
      ? db
          .select({
            id: contentItems.id,
            title: contentItems.title,
            summary: contentItems.summary,
            type: contentItems.type,
            author: contentItems.author,
            embedding: contentItems.embedding,
            sourceId: contentItems.sourceId,
            sourceName: sources.name,
            sourceType: sources.type,
            publishedAt: contentItems.publishedAt,
          })
          .from(contentItems)
          .innerJoin(sources, eq(contentItems.sourceId, sources.id))
          .where(
            category
              ? and(
                  isNotNull(contentItems.embedding),
                  notExcluded,
                  eq(sources.category, category),
                  lt(contentItems.publishedAt, recentCutoffIso),
                )
              : and(
                  isNotNull(contentItems.embedding),
                  notExcluded,
                  lt(contentItems.publishedAt, recentCutoffIso),
                ),
          )
          .orderBy(desc(contentItems.publishedAt))
          .limit(olderSlots)
          .all()
      : [];

  const candidates = [...recentCandidates, ...olderBackfill];

  console.log(
    `[curate] ${candidates.length} embedded candidates available (${recentCandidates.length} recent, ${olderBackfill.length} backfill)`,
  );
  if (candidates.length === 0) return { curated: 0 };

  // 4. Stage 1 — embedding similarity filter
  const hasInterest = interestVector.some((v) => v !== 0);
  const vectors = candidates.map((c) => ({
    id: c.id,
    embedding: bufferToEmbedding(c.embedding as Buffer),
  }));
  const ranked = hasInterest ? rankBySimilarity(vectors, interestVector) : [];
  const similarityMap = new Map(ranked.map((r) => [r.id, r.similarity]));
  const vectorById = new Map(vectors.map((v) => [v.id, v]));
  // With no interest signal, recency order stands in for similarity.
  const ordered = hasInterest ? ranked.map((r) => vectorById.get(r.id)!) : vectors;

  // Lookalikes of Less Like This items sink below the rest before the cut.
  const topIds = new Set(
    demoteLookalikes(ordered, dislikedEmbeddings(userId))
      .slice(0, MAX_CANDIDATES)
      .map((v) => v.id),
  );

  const topCandidates = candidates
    .filter((c) => topIds.has(c.id))
    .map((c) => ({
      ...c,
      similarityScore: hasInterest ? (similarityMap.get(c.id) ?? 0) : 0.5,
    }));

  // 4b. Cross-source signal detection
  const crossSourceMap = detectCrossSourceSignals(
    topCandidates.map((c) => c.id),
    category,
  );

  // 5. Stage 2 — Claude ranking
  const digestSize: number = prefs?.digestSize ?? 20;

  const recentSaves = db
    .select({ title: contentItems.title })
    .from(interactions)
    .innerJoin(contentItems, eq(interactions.contentItemId, contentItems.id))
    .where(and(eq(interactions.userId, userId), eq(interactions.type, "save")))
    .orderBy(desc(interactions.id)) // newest first; ids follow insert order, the ordering convention for "most recent"
    .limit(10)
    .all()
    .map((r) => r.title);

  const recentDislikes = db
    .select({ title: contentItems.title })
    .from(interactions)
    .innerJoin(contentItems, eq(interactions.contentItemId, contentItems.id))
    .where(
      and(
        eq(interactions.userId, userId),
        eq(interactions.type, "less_like_this"),
      ),
    )
    .orderBy(desc(interactions.id)) // newest first; ids follow insert order, the ordering convention for "most recent"
    .limit(10)
    .all()
    .map((r) => r.title);

  let rankedItems;

  console.log(
    `[curate] Ranking ${topCandidates.length} candidates via ${process.env.ANTHROPIC_API_KEY ? "Anthropic" : "Ollama"}...`,
  );

  try {
    rankedItems = await rankWithLLM(
      topCandidates.map((c) => ({
        id: c.id,
        title: c.title,
        summary: c.summary,
        type: c.type,
        source: c.sourceName,
        author: c.author,
        publishedAt: normalizePublishedAt(c.publishedAt),
        similarityScore: c.similarityScore,
        crossSourceCount: crossSourceMap.get(c.id) ?? 1,
      })),
      userTopics,
      recentSaves,
      recentDislikes,
    );
    console.log(
      `[curate] LLM ranking succeeded for ${rankedItems.length} items`,
    );
  } catch (err) {
    console.error(
      "[curate] LLM ranking failed, falling back to trending:",
      err,
    );
    rankedItems = topCandidates.map((c) => ({
      id: c.id,
      score: Math.round(c.similarityScore * 100),
      explanation: `Trending on ${c.sourceName}`,
      reason: "trending" as const,
    }));
  }

  // 6. Stage 3 — diversity-aware digest assembly
  const scoreMap = new Map(rankedItems.map((r) => [r.id, r]));
  const sourceCount = new Map<string, number>();
  const digest: {
    contentItemId: number;
    score: number;
    explanation: string;
    reason: string;
    position: number;
  }[] = [];

  const uniqueSources = new Set(topCandidates.map((c) => c.sourceType));
  const maxPerSource = Math.max(3, Math.ceil(digestSize / uniqueSources.size));

  const defaultRanked = (id: number): RankedItem => ({
    id,
    score: 0,
    explanation: "",
    reason: "topic_match",
  });

  const sorted = topCandidates
    .map((c) => {
      const ranked = scoreMap.get(c.id) ?? defaultRanked(c.id);
      const crossCount = crossSourceMap.get(c.id) ?? 1;
      const boostedScore = ranked.score * (1 + 0.15 * (crossCount - 1));
      const ageDays = daysSince(normalizePublishedAt(c.publishedAt));
      const finalScore = Math.round(boostedScore * freshnessWeight(ageDays));
      return { ...c, ranked, finalScore };
    })
    .sort((a, b) => b.finalScore - a.finalScore);

  const usedIds = new Set<number>();

  for (const item of sorted) {
    if (digest.length >= digestSize) break;

    const count = sourceCount.get(item.sourceType) ?? 0;
    if (count >= maxPerSource) continue;

    digest.push({
      contentItemId: item.id,
      score: item.finalScore,
      explanation: item.ranked.explanation,
      reason: item.ranked.reason,
      position: digest.length,
    });

    usedIds.add(item.id);
    sourceCount.set(item.sourceType, count + 1);
  }

  // Fill remaining slots from any source type (overflow pass)
  for (const item of sorted) {
    if (digest.length >= digestSize) break;
    if (usedIds.has(item.id)) continue;

    digest.push({
      contentItemId: item.id,
      score: item.finalScore,
      explanation: item.ranked.explanation,
      reason: item.ranked.reason,
      position: digest.length,
    });
  }

  // 7. Write to curated_items
  for (const entry of digest) {
    db.insert(curatedItems)
      .values({
        userId,
        contentItemId: entry.contentItemId,
        score: entry.score,
        explanation: entry.explanation,
        reason: entry.reason,
        digestDate: today,
        position: entry.position,
      })
      .onConflictDoNothing()
      .run();
  }

  console.log(`[curate] Wrote ${digest.length} curated items for ${today}`);
  return { curated: digest.length, date: today };
}

async function generateMissingEmbeddings(category?: string) {
  const items = category
    ? db
        .select({
          id: contentItems.id,
          title: contentItems.title,
          summary: contentItems.summary,
        })
        .from(contentItems)
        .innerJoin(sources, eq(contentItems.sourceId, sources.id))
        .where(
          and(isNull(contentItems.embedding), eq(sources.category, category)),
        )
        .limit(100)
        .all()
    : db
        .select({
          id: contentItems.id,
          title: contentItems.title,
          summary: contentItems.summary,
        })
        .from(contentItems)
        .where(isNull(contentItems.embedding))
        .limit(100)
        .all();

  // ponytail: onnxruntime-node's per-call tensor buffers pile up faster than
  // V8 reclaims them on a memory-constrained machine — low concurrency and a
  // small per-run cap keep peak RSS bounded regardless of backlog size.
  const BATCH_SIZE = 3;
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (item) => {
        const text = `${item.title}${item.summary ? `. ${item.summary}` : ""}`;
        const embedding = await generateEmbedding(text);
        db.update(contentItems)
          .set({ embedding: embeddingToBuffer(embedding) })
          .where(eq(contentItems.id, item.id))
          .run();
      }),
    );
    console.log(
      `[curate] Embedded batch ${i / BATCH_SIZE + 1}/${Math.ceil(items.length / BATCH_SIZE)} (${Math.min(i + BATCH_SIZE, items.length)}/${items.length}), rss=${Math.round(process.memoryUsage().rss / 1024 / 1024)}MB`,
    );
  }

  return items.length;
}

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function titlesMatchFuzzy(a: string, b: string): boolean {
  const wordsA = a.split(" ");
  const wordsB = b.split(" ");
  for (let i = 0; i <= wordsA.length - 3; i++) {
    const trigram = wordsA.slice(i, i + 3).join(" ");
    if (wordsB.length >= 3 && b.includes(trigram)) return true;
  }
  return false;
}

function detectCrossSourceSignals(
  candidateIds: number[],
  category?: string,
): Map<number, number> {
  const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  const recentItems = db
    .select({
      id: contentItems.id,
      title: contentItems.title,
      sourceId: contentItems.sourceId,
    })
    .from(contentItems)
    .innerJoin(sources, eq(contentItems.sourceId, sources.id))
    .where(
      category
        ? and(
            gte(contentItems.publishedAt, cutoff),
            eq(sources.category, category),
          )
        : gte(contentItems.publishedAt, cutoff),
    )
    .all();

  const candidateSet = new Set(candidateIds);
  const groups: { ids: number[]; sourceIds: Set<number> }[] = [];

  for (const item of recentItems) {
    const norm = normalizeTitle(item.title);
    let matched = false;
    for (const group of groups) {
      const representative = normalizeTitle(
        recentItems.find((r) => r.id === group.ids[0])!.title,
      );
      if (titlesMatchFuzzy(norm, representative)) {
        group.ids.push(item.id);
        group.sourceIds.add(item.sourceId);
        matched = true;
        break;
      }
    }
    if (!matched) {
      groups.push({ ids: [item.id], sourceIds: new Set([item.sourceId]) });
    }
  }

  const result = new Map<number, number>();
  for (const group of groups) {
    if (group.sourceIds.size < 2) continue;
    for (const id of group.ids) {
      if (candidateSet.has(id)) {
        result.set(id, group.sourceIds.size);
      }
    }
  }
  return result;
}

function daysSince(isoTimestamp: string): number {
  const then = new Date(isoTimestamp).getTime();
  if (Number.isNaN(then)) return 0;
  const days = (Date.now() - then) / (24 * 60 * 60 * 1000);
  return Math.max(0, days);
}

function normalizePublishedAt(isoTimestamp: string | null): string {
  return isoTimestamp ?? FALLBACK_PUBLISHED_AT;
}

function freshnessWeight(ageDays: number): number {
  const decay = Math.pow(2, -ageDays / FRESHNESS_HALF_LIFE_DAYS);
  return Math.max(FRESHNESS_FLOOR, decay);
}

// Embeddings of the items currently marked Less Like This; withdrawing one
// deletes its row, so its demotion ends on the next Curation Run.
function dislikedEmbeddings(userId: number): Float32Array[] {
  return db
    .select({ embedding: contentItems.embedding })
    .from(interactions)
    .innerJoin(contentItems, eq(interactions.contentItemId, contentItems.id))
    .where(
      and(
        eq(interactions.userId, userId),
        eq(interactions.type, "less_like_this"),
        isNotNull(contentItems.embedding),
      ),
    )
    .all()
    .map((r) => bufferToEmbedding(r.embedding as Buffer));
}

// Topics seed the profile for curation; the Topic Score chart omits them so a
// Topic isn't scored against itself.
export async function buildInterestVector(
  userId: number,
  topics: string[] = [],
): Promise<Float32Array> {
  // shortcut: reads all of the User's signal Interactions, fine at single-user
  // scale; add a limit if the Click history ever grows into the tens of thousands.
  const rows = db
    .select({
      contentItemId: interactions.contentItemId,
      type: interactions.type,
      embedding: contentItems.embedding,
    })
    .from(interactions)
    .innerJoin(contentItems, eq(interactions.contentItemId, contentItems.id))
    .where(
      and(
        eq(interactions.userId, userId),
        inArray(interactions.type, ["click", "save", "less_like_this"]),
        isNotNull(contentItems.embedding),
      ),
    )
    .orderBy(desc(interactions.id)) // newest first; ids follow insert order, the ordering convention for "most recent"
    .all();

  const embeddingById = new Map(
    rows.map((r) => [r.contentItemId, r.embedding as Buffer]),
  );
  const signals = [...positiveSignalWeights(rows)].map(([id, weight]) => ({
    embedding: bufferToEmbedding(embeddingById.get(id)!),
    weight,
  }));
  const topicWeight = topicSignalWeight(topics.length, signals.length);
  for (const topic of topics) {
    signals.push({ embedding: await generateEmbedding(topic), weight: topicWeight });
  }

  return weightedInterestVector(signals);
}
