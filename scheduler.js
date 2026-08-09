'use strict';

const crypto = require('crypto');
const { discoverTopics } = require('./discovery');
const { selectBestCandidate, topicKeyFor } = require('./editorial');
const { writePost } = require('./writer');

// Publishing cadence: spread posts across the ~48h evaluation window instead
// of dumping them all at once. Base interval is randomized with jitter.
const MIN_INTERVAL_MS = 45 * 60 * 1000;   // 45 min
const MAX_INTERVAL_MS = 3 * 60 * 60 * 1000; // 3 hours
const FIRST_POST_DELAY_MS = 60 * 1000;   // publish the first post ~1 min after init, not instantly

function jitterInterval() {
  return MIN_INTERVAL_MS + Math.random() * (MAX_INTERVAL_MS - MIN_INTERVAL_MS);
}

/**
 * Runs one discovery -> editorial -> write -> publish cycle for a memory
 * instance. Logs rejections regardless of whether anything gets published.
 */
async function runCycle(memory) {
  const persona = memory.state.persona;

  let candidates = [];
  try {
    candidates = await discoverTopics(persona);
  } catch (err) {
    memory.addRejection({
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      reason: `Discovery cycle failed: ${err.message}`,
    });
    return;
  }

  memory.incrementDiscovered(candidates.length);

  const { winner, rejected } = selectBestCandidate(candidates, persona, memory);

  for (const r of rejected) {
    memory.addRejection({
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      topic: r.candidate.title,
      url: r.candidate.url,
      score: r.score,
      reason: r.reason,
    });
  }

  if (!winner) {
    return; // nothing met the bar this cycle - that's fine, editorial judgment includes publishing nothing
  }

  const evalResult = winner;
  const candidate = winner.candidate;
  const { text, rationale } = await writePost(candidate, persona, evalResult);

  const post = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    text,
    rationale,
    sources: [candidate.url].filter(Boolean),
    topicKey: topicKeyFor(candidate),
  };

  memory.addPost(post);
}

/**
 * Starts the autonomous loop for a given memory/agent. Self-reschedules
 * with jitter and stops once the publishing window or post cap is reached.
 */
function startAutonomousLoop(memory) {
  async function tick() {
    if (!memory.isWithinPublishingWindow() || memory.hasReachedMaxPosts()) {
      memory.setNextRunAt(null);
      return; // evaluation window over - stop autonomously, no further action needed
    }

    try {
      await runCycle(memory);
    } catch (err) {
      // never let one bad cycle kill the autonomous loop
      memory.addRejection({
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        reason: `Cycle error (recovered): ${err.message}`,
      });
    }

    if (!memory.isWithinPublishingWindow() || memory.hasReachedMaxPosts()) {
      memory.setNextRunAt(null);
      return;
    }

    const delay = jitterInterval();
    memory.setNextRunAt(new Date(Date.now() + delay).toISOString());
    setTimeout(tick, delay);
  }

  setTimeout(tick, FIRST_POST_DELAY_MS);
}

module.exports = { startAutonomousLoop, runCycle };
