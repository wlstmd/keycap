import { api } from './api.js';

export async function getFounders() {
  try {
    return await api('founders');
  } catch {
    return [];
  }
}
