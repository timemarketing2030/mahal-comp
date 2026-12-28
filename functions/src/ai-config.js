// الإعدادات: secrets/_anthropic {apiKey, model} · secrets/_gemini {apiKey, model} · secrets/_aiconfig {defaultEngine, rules}
import * as ai from './assistant.js';
import { DEFAULT_IMAGE_MODEL } from './prep-media.js';

export async function loadAiConfig(db, WS) {
  const [c, g, x, bk] = await Promise.all(['_anthropic', '_gemini', '_aiconfig', '_aibackup'].map(k => db.doc(`${WS}/secrets/${k}`).get().then(d => d.data() || {})));
  return {
    claude: { apiKey: c.apiKey || process.env.ANTHROPIC_API_KEY || '', model: c.model || ai.DEFAULT_MODEL },
    gemini: { apiKey: g.apiKey || process.env.GEMINI_API_KEY || '', model: g.model || ai.DEFAULT_GEMINI, imageModel: g.imageModel || DEFAULT_IMAGE_MODEL },
    backup: { provider: ai.BACKUP_PROVIDERS[bk.provider] ? bk.provider : '', apiKey: ai.BACKUP_PROVIDERS[bk.provider] ? bk.apiKey || '' : '', model: bk.model || ai.BACKUP_PROVIDERS[bk.provider]?.model || '' },
    defaultEngine: x.defaultEngine === 'claude' ? 'claude' : 'gemini', rules: x.rules || '',
  };
}
