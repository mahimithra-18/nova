'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function filePathFor(agentId) {
  return path.join(DATA_DIR, `${agentId}.json`);
}

/**
 * In-memory cache of agent state, backed by a JSON file per agent so state
 * survives process restarts. Shape:
 * {
 *   agentId, persona, posts: [...], publishedTopicKeys: [...],
 *   rejections: [...], stats: {...}, schedule: {...}
 * }
 */
class Memory {
  constructor(agentId, initialState) {
    this.agentId = agentId;
    this.state = initialState;
    this._save();
  }

  static load(agentId) {
    const fp = filePathFor(agentId);
    if (!fs.existsSync(fp)) return null;
    const state = JSON.parse(fs.readFileSync(fp, 'utf8'));
    return new Memory(agentId, state);
  }

  static create(agentId, persona) {
    const state = {
      agentId,
      persona,
      posts: [],
      publishedTopicKeys: [],
      rejections: [],
      stats: { discovered: 0, published: 0, rejected: 0 },
      schedule: { nextRunAt: null, maxPosts: 18, windowHours: 48, startedAt: new Date().toISOString() },
    };
    return new Memory(agentId, state);
  }

  _save() {
    fs.writeFileSync(filePathFor(this.agentId), JSON.stringify(this.state, null, 2));
  }

  hasPublishedTopic(topicKey) {
    return this.state.publishedTopicKeys.includes(topicKey);
  }

  addPost(post) {
    this.state.posts.unshift(post); // newest first
    this.state.publishedTopicKeys.push(post.topicKey);
    this.state.stats.published += 1;
    this._save();
  }

  addRejection(rejection) {
    this.state.rejections.unshift(rejection);
    // keep rejection log bounded
    if (this.state.rejections.length > 200) this.state.rejections.length = 200;
    this.state.stats.rejected += 1;
    this._save();
  }

  incrementDiscovered(n = 1) {
    this.state.stats.discovered += n;
    this._save();
  }

  setNextRunAt(iso) {
    this.state.schedule.nextRunAt = iso;
    this._save();
  }

  getRecentPostSummaries(limit = 25) {
    return this.state.posts.slice(0, limit).map((p) => ({ text: p.text, topicKey: p.topicKey, createdAt: p.createdAt }));
  }

  postCount() {
    return this.state.posts.length;
  }

  isWithinPublishingWindow() {
    const started = new Date(this.state.schedule.startedAt).getTime();
    const windowMs = this.state.schedule.windowHours * 60 * 60 * 1000;
    return Date.now() - started < windowMs;
  }

  hasReachedMaxPosts() {
    return this.state.posts.length >= this.state.schedule.maxPosts;
  }
}

module.exports = { Memory };
