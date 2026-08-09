'use strict';

/**
 * Topic discovery.
 *
 * Live source: GitHub's public search API (no auth required, generous rate
 * limits, and a legitimate "AI and technology" signal - new/trending repos
 * are a reasonable proxy for what's happening in the ecosystem right now).
 *
 * Each persona keyword set is used to build a handful of search queries so
 * discovery stays anchored to the persona's declared interests rather than
 * "AI news" in general.
 */

const GITHUB_SEARCH_URL = 'https://api.github.com/search/repositories';

// A rotating slice of persona keywords is used per discovery run so the
// agent doesn't ask the same question every time (adds variety over the
// 48h window without needing any external LLM call).
function pickQueryTerms(persona, count = 3) {
  const pool = persona.keywords.filter((k) => k.split(' ').length <= 2); // GitHub search likes short terms
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

function daysAgoISO(days) {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

async function fetchGithubCandidates(term) {
  const since = daysAgoISO(21); // repos created or pushed in the last 3 weeks
  const q = `${encodeURIComponent(term)} in:name,description,readme created:>${since}`;
  const url = `${GITHUB_SEARCH_URL}?q=${q}&sort=stars&order=desc&per_page=8`;

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'nova-autonomous-agent',
      Accept: 'application/vnd.github+json',
    },
  });

  if (!res.ok) {
    throw new Error(`GitHub API responded ${res.status}`);
  }
  const data = await res.json();
  return (data.items || []).map((repo) => ({
    id: `gh:${repo.full_name}`,
    title: repo.full_name,
    description: repo.description || '',
    url: repo.html_url,
    stars: repo.stargazers_count,
    createdAt: repo.created_at,
    pushedAt: repo.pushed_at,
    language: repo.language,
    matchedTerm: term,
    sourceType: 'github_repository',
  }));
}

// Local fallback candidates used only if GitHub is unreachable (keeps the
// agent operating autonomously even under network failure - the spec
// explicitly allows simulated publishing).
const FALLBACK_TOPICS = [
  { id: 'fallback:agentic-eval', title: 'Rise of agentic evaluation harnesses', description: 'Growing interest in benchmarks that test multi-step agent behavior rather than single-turn Q&A.', url: 'https://github.com/topics/agent-evaluation', sourceType: 'fallback' },
  { id: 'fallback:quantized-inference', title: 'Quantized inference on consumer hardware', description: 'Continued momentum behind running capable open-weight models locally at low bit-widths.', url: 'https://github.com/topics/quantization', sourceType: 'fallback' },
  { id: 'fallback:model-supply-chain', title: 'Model supply chain provenance', description: 'Increasing scrutiny of where model weights and training data actually come from.', url: 'https://github.com/topics/model-provenance', sourceType: 'fallback' },
];

async function discoverTopics(persona) {
  const terms = pickQueryTerms(persona, 3);
  const results = [];
  for (const term of terms) {
    try {
      const candidates = await fetchGithubCandidates(term);
      results.push(...candidates);
    } catch (err) {
      // swallow individual term failures, try the rest
      continue;
    }
  }

  if (results.length === 0) {
    // network unavailable or nothing found - fall back so the loop still runs
    return FALLBACK_TOPICS.map((t) => ({ ...t, matchedTerm: null }));
  }

  // de-dupe by id
  const seen = new Set();
  const deduped = results.filter((r) => {
    if (seen.has(r.id)) return false;
    seen.add(r.id);
    return true;
  });

  return deduped;
}

module.exports = { discoverTopics };
