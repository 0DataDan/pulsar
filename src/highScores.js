const STORAGE_KEY = 'pulsar_highscores_v1';
const NAME_KEY = 'pulsar_player_name_v1';

export class HighScoreStore {
  constructor() {
    this.data = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  _save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {}
  }

  _key(trackId, difficulty) {
    return `${trackId}:${difficulty || 'standard'}`;
  }

  getLastName() {
    try {
      return localStorage.getItem(NAME_KEY) || '';
    } catch {
      return '';
    }
  }

  setLastName(name) {
    try {
      localStorage.setItem(NAME_KEY, name);
    } catch {}
  }

  getEntries(trackId, difficulty) {
    const list = this.data[this._key(trackId, difficulty)];
    return Array.isArray(list) ? list : [];
  }

  getBest(trackId, difficulty) {
    const list = this.getEntries(trackId, difficulty);
    return list.length ? list[0] : null;
  }

  isNewRecord(trackId, difficulty, score) {
    if (score <= 0) return false;
    const best = this.getBest(trackId, difficulty);
    return !best || score > best.score;
  }

  qualifies(trackId, difficulty, score) {
    if (score <= 0) return false;
    const list = this.getEntries(trackId, difficulty);
    if (list.length < 3) return true;
    return score > list[list.length - 1].score;
  }

  addScore(trackId, difficulty, { name, score, accuracy, isFlawless }) {
    const cleanName = (name || 'ANON').trim().toUpperCase().slice(0, 12) || 'ANON';
    this.setLastName(cleanName);

    const key = this._key(trackId, difficulty);
    const list = this.getEntries(trackId, difficulty).slice();
    list.push({
      name: cleanName,
      score: Math.round(score),
      accuracy: String(accuracy),
      isFlawless: Boolean(isFlawless),
      ts: Date.now(),
    });
    list.sort((a, b) => b.score - a.score || b.ts - a.ts);
    this.data[key] = list.slice(0, 3);
    this._save();
    return this.data[key];
  }
}
