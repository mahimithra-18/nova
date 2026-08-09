'use strict';

const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const { buildPersona } = require('./src/persona');
const { Memory } = require('./src/memory');
const { startAutonomousLoop } = require('./src/scheduler');

const app = express();
app.use(express.json());

// agentId -> Memory instance (running agents)
const agents = new Map();

// --- Resume any agents that were already initialized (survives restarts) ---
const DATA_DIR = path.join(__dirname, 'data');
if (fs.existsSync(DATA_DIR)) {
  for (const file of fs.readdirSync(DATA_DIR)) {
    if (!file.endsWith('.json')) continue;
    const agentId = file.replace(/\.json$/, '');
    const memory = Memory.load(agentId);
    if (memory) {
      agents.set(agentId, memory);
      startAutonomousLoop(memory); // resume autonomous publishing
    }
  }
}

// --- POST /api/agent/init ------------------------------------------------
app.post('/api/agent/init', (req, res) => {
  const body = req.body || {};
  const personaInput = body.persona || {};

  const persona = buildPersona(personaInput);
  const agentId = crypto.randomUUID();

  const memory = Memory.create(agentId, persona);
  agents.set(agentId, memory);

  startAutonomousLoop(memory);

  res.status(201).json({ agentId });
});

// --- GET /api/agent/feed ---------------------------------------------------
app.get('/api/agent/feed', (req, res) => {
  const agentId = req.query.agentId;
  if (!agentId) {
    return res.status(400).json({ error: 'agentId query parameter is required' });
  }

  const memory = agents.get(agentId) || Memory.load(agentId);
  if (!memory) {
    return res.status(404).json({ error: 'unknown agentId' });
  }
  if (!agents.has(agentId)) {
    agents.set(agentId, memory);
    startAutonomousLoop(memory);
  }

  const posts = memory.state.posts.map((p) => ({
    id: p.id,
    createdAt: p.createdAt,
    text: p.text,
    rationale: p.rationale,
    sources: p.sources,
  }));

  res.json({ posts });
});

// --- Convenience/debug endpoints (not required by the spec, harmless) -----
app.get('/api/agent/status', (req, res) => {
  const agentId = req.query.agentId;
  const memory = agents.get(agentId) || Memory.load(agentId);
  if (!memory) return res.status(404).json({ error: 'unknown agentId' });
  res.json({
    agentId,
    persona: memory.state.persona,
    stats: memory.state.stats,
    schedule: memory.state.schedule,
    recentRejections: memory.state.rejections.slice(0, 10),
  });
});

app.get('/', (req, res) => {
  res.json({
    name: 'Nova',
    description: 'Autonomous AI & technology persona agent',
    endpoints: ['POST /api/agent/init', 'GET /api/agent/feed?agentId=...', 'GET /api/agent/status?agentId=... (debug)'],
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Nova is running on port ${PORT}`);
});
