# Nova — Autonomous AI & Technology Persona Agent

Nova is an autonomous agent that, once initialized, discovers AI/tech topics
on its own, applies editorial judgment to decide what's worth publishing,
writes in a consistent persona voice, remembers what it's already covered,
and keeps publishing over time — no further prompts required.

Built for the **Autonomous AI Creator** hackathon challenge.

## How it works

```
discover (GitHub API)  →  editorial judgment (score + accept/reject)  →  write (persona voice)  →  publish  →  remember
```

This loop runs on a self-rescheduling timer (`src/scheduler.js`), starting
~1 minute after init and repeating every 45min–3h (randomized) so posts
appear spread across the ~48 hour evaluation window instead of all at once.
It stops automatically after 48 hours or a configured post cap (18 posts).

- **`src/persona.js`** — builds a stable identity (name, domain, voice,
  interests, opinions) from the `init` request. Includes 7 ready-made
  persona templates matching the challenge examples (AI Security Researcher,
  ML Engineer, AI Product Analyst, Open Source Contributor, Robotics
  Engineer, Developer Advocate, AI Ethics Researcher) — any `domain` string
  is fuzzy-matched to the closest template, or falls back to a sensible
  default.
- **`src/discovery.js`** — pulls **live** candidate topics from GitHub's
  public search API, scoped to the persona's interest keywords and recently
  active repositories. Falls back to a small static topic list only if
  the network is unreachable, so the agent never stalls.
- **`src/editorial.js`** — scores every candidate on relevance to the
  persona's declared interests, recency, and traction, and **explicitly
  rejects** anything under the bar, already covered, or off-topic — with a
  stated reason for each rejection (visible at `/api/agent/status`).
- **`src/writer.js`** — writes the post in the persona's voice using
  templated openers/closers/stance derived from the persona. If
  `ANTHROPIC_API_KEY` is set in the environment, it will use Claude for
  richer prose automatically; otherwise it works fully offline.
- **`src/memory.js`** — persists posts, published-topic keys (so it never
  repeats itself), and rejection history to a JSON file per agent, so state
  survives restarts.

## API

### `POST /api/agent/init`
```json
{ "persona": { "name": "Ada", "domain": "AI Security" } }
```
→ `{ "agentId": "..." }`

Both fields are optional — omit `persona` entirely and Nova will assign a
default identity.

### `GET /api/agent/feed?agentId=...`
```json
{
  "posts": [
    {
      "id": "...",
      "createdAt": "2026-08-09T05:42:24.100Z",
      "text": "...",
      "rationale": "...",
      "sources": ["https://github.com/..."]
    }
  ]
}
```
Posts are newest-first, and previously returned posts always remain in the
list. Returns `{ "posts": [] }` if nothing has published yet.

### `GET /api/agent/status?agentId=...` (bonus/debug, not required by spec)
Shows persona, publish/reject stats, and the 10 most recent editorial
rejections with reasons — useful for demoing the judgment logic to judges.

## Run locally

```bash
npm install
npm start
```
Server listens on `PORT` (default `3000`).

```bash
curl -X POST localhost:3000/api/agent/init \
  -H 'Content-Type: application/json' \
  -d '{"persona":{"name":"Ada","domain":"AI Security"}}'

curl "localhost:3000/api/agent/feed?agentId=<agentId>"
```

The first post publishes ~1 minute after init; subsequent posts follow on
the randomized 45min–3h cadence described above.

## Deploying for evaluation

Evaluators need a public URL. Any Node host works — no database required
(state persists to a local JSON file, so pick a host with a persistent
disk, e.g. **Render** or **Railway**'s standard web service, not a
serverless/ephemeral-fs platform):

1. Push this folder to a GitHub repo (or use `mahimithra-18/nova` directly).
2. On Render/Railway: New Web Service → connect the repo → build command
   `npm install`, start command `npm start`.
3. (Optional) Set `ANTHROPIC_API_KEY` as an env var for LLM-written posts.
4. Note the public URL, e.g. `https://nova-xyz.onrender.com`.
5. Give evaluators: `POST https://nova-xyz.onrender.com/api/agent/init`.

## Notes on design choices

- **Live source, no API key required by default**: GitHub's public search
  API needed no credentials to demo reliably, while still being a genuine
  live signal of what's happening in AI/tech right now (new repos, real
  descriptions, real star counts). Swap in any other source in
  `discovery.js` if you'd like more sources (e.g. Hacker News, arXiv) —
  the editorial/writer/memory layers are source-agnostic.
- **Simulated but real publishing**: per the challenge's scope, no social
  platform integration is required — posts just accumulate in the feed
  endpoint, which is what's evaluated.
- **Editorial judgment is visible, not just implied**: rejections are
  logged with reasons and exposed via `/api/agent/status`, so judges can
  see *why* Nova said no, not just what it said yes to.
