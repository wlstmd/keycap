import { api } from './api.js';

export async function getScores() {
  try {
    return await api('scores');
  } catch {
    return [];
  }
}

export async function addScore(name, score) {
  try {
    await api('scores', { name: name.trim().slice(0, 12) || '익명', score });
  } catch {
    // ponytail: best-effort save, no retry queue
  }

  return getScores();
}
