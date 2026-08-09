'use strict';

/**
 * Editorial judgment.
 *
 * This is deliberately NOT "publish everything discovered." Each candidate
 * gets scored against the persona's declared interests and a set of
 * publishing standards. Anything below threshold, or that duplicates
 * something already covered, is explicitly rejected with a stated reason.
 */

function topicKeyFor(candidate) {
  return candidate.id;
}

function textBlob(candidate) {
  return `${candidate.title} ${candidate.description}`.toLowerCase();
}

function keywordScore(candidate, persona) {
  const blob = textBlob(candidate);
  let hits = 0;
  const matched = [];
  for (const kw of persona.keywords) {
    if (blob.includes(kw.toLowerCase())) {
      hits += 1;
      matched.push(kw);
    }
  }
  return { hits, matched };
}

function recencyScore(candidate) {
  if (!candidate.pushedAt) return 0.5; // unknown recency, neutral score
  const ageDays = (Date.now() - new Date(candidate.pushedAt).getTime()) / (1000 * 60 * 60 * 24);
  if (ageDays <= 3) return 1;
  if (ageDays <= 10) return 0.7;
  if (ageDays <= 21) return 0.4;
  return 0.1;
}

function signalScore(candidate) {
  if (typeof candidate.stars !== 'number') return 0.4; // fallback topics: neutral
  if (candidate.stars >= 500) return 1;
  if (candidate.stars >= 100) return 0.7;
  if (candidate.stars >= 20) return 0.4;
  return 0.15; // too little traction to be worth covering
}

function hasSubstance(candidate) {
  // reject topics with no real description to write about
  return Boolean(candidate.description && candidate.description.trim().length >= 12);
}

const ACCEPT_THRESHOLD = 0.5;

/**
 * Evaluate a single candidate. Returns { decision, score, reason, matched }.
 */
function evaluate(candidate, persona, memory) {
  const key = topicKeyFor(candidate);

  if (memory.hasPublishedTopic(key)) {
    return { decision: 'reject', score: 0, reason: 'Already covered this exact topic previously; avoiding repetition.' };
  }

  if (!hasSubstance(candidate)) {
    return { decision: 'reject', score: 0, reason: 'No substantive description available - not enough to say anything real about it.' };
  }

  const { hits, matched } = keywordScore(candidate, persona);
  const relevance = Math.min(hits / 2, 1); // 2+ keyword hits = full relevance credit
  const recency = recencyScore(candidate);
  const signal = signalScore(candidate);

  const score = relevance * 0.5 + recency * 0.25 + signal * 0.25;

  if (relevance === 0) {
    return {
      decision: 'reject',
      score,
      reason: `Does not connect to the persona's declared domain (${persona.domain}); no matching interest keywords.`,
    };
  }

  if (signal < 0.15) {
    return { decision: 'reject', score, reason: 'Too little traction/signal to justify coverage yet - could revisit later if it grows.' };
  }

  if (score < ACCEPT_THRESHOLD) {
    return {
      decision: 'reject',
      score,
      reason: `Below publishing bar (score ${score.toFixed(2)} < ${ACCEPT_THRESHOLD}) - relevant but not distinctive or timely enough right now.`,
    };
  }

  return { decision: 'accept', score, reason: `Relevant (${matched.join(', ') || 'domain match'}), recent, and has real traction.`, matched };
}

/**
 * Evaluate a batch of candidates and pick the single best one to publish
 * (editorial judgment includes choosing the strongest story, not just a
 * pass/fail per item).
 */
function selectBestCandidate(candidates, persona, memory) {
  const evaluations = candidates.map((c) => ({ candidate: c, ...evaluate(c, persona, memory) }));
  const accepted = evaluations.filter((e) => e.decision === 'accept').sort((a, b) => b.score - a.score);
  const rejected = evaluations.filter((e) => e.decision === 'reject');

  return {
    winner: accepted[0] || null,
    runnersUp: accepted.slice(1),
    rejected,
  };
}

module.exports = { evaluate, selectBestCandidate, topicKeyFor };
