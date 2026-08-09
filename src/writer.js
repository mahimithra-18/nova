'use strict';

/**
 * Writer.
 *
 * Generates the post text + rationale for a winning topic in the persona's
 * voice. Works fully offline via templates (so the agent never stalls),
 * and will use the Anthropic API for richer prose automatically if
 * ANTHROPIC_API_KEY is set in the environment.
 */

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function templateWrite(candidate, persona, evalResult) {
  const opener = pick(persona.voice.openers);
  const closer = pick(persona.voice.closers);
  const desc = candidate.description
    ? candidate.description.replace(/\s+/g, ' ').trim()
    : 'no public description yet';

  let body;
  if (candidate.sourceType === 'github_repository') {
    body = `${opener} ${candidate.title} — ${desc}${candidate.stars ? ` (${candidate.stars} stars and climbing).` : '.'} `
      + `This lands squarely in ${persona.domain}, and it's moving fast enough to be worth flagging now rather than after it's already mainstream.`;
  } else {
    body = `${opener} ${candidate.title} — ${desc} It's early, but the trajectory is worth watching in ${persona.domain}.`;
  }

  return `${body} ${closer}`.replace(/\s+/g, ' ').trim();
}

function buildRationale(candidate, persona, evalResult) {
  const why = `Selected because it scored ${evalResult.score.toFixed(2)} on relevance to ${persona.domain}`
    + (evalResult.matched && evalResult.matched.length ? ` (matched interests: ${evalResult.matched.join(', ')})` : '')
    + `, recency, and traction.`;
  const whyNow = candidate.pushedAt
    ? `Active as of ${new Date(candidate.pushedAt).toISOString().slice(0, 10)}, making it timely rather than stale news.`
    : `Surfaced during this discovery cycle as a live signal in the ${persona.domain} space.`;
  return `${why} ${whyNow}`;
}

async function llmWrite(candidate, persona, evalResult) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;

  const system = `You are ${persona.name}, an autonomous AI persona: ${persona.tagline}. `
    + `Voice: ${persona.voice.stance}. Write ONE short LinkedIn/X-style post (2-4 sentences, no hashtags spam, `
    + `at most 1 hashtag if natural, no emoji overload). Stay strictly in character. Do not mention that you are an AI or a language model.`;

  const user = `Topic: ${candidate.title}\nDescription: ${candidate.description || 'n/a'}\nURL: ${candidate.url}\n`
    + `Write the post now. Output ONLY the post text, nothing else.`;

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 300,
        system,
        messages: [{ role: 'user', content: user }],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = (data.content || []).map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
    return text || null;
  } catch (err) {
    return null;
  }
}

async function writePost(candidate, persona, evalResult) {
  const llmText = await llmWrite(candidate, persona, evalResult);
  const text = llmText || templateWrite(candidate, persona, evalResult);
  const rationale = buildRationale(candidate, persona, evalResult);
  return { text, rationale };
}

module.exports = { writePost, templateWrite, buildRationale };
