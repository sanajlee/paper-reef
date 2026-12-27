export const DEFAULT_PREFERENCES = Object.freeze({
  interests: [], excluded: [], excludeVisualModels: false, includeAI: false,
});
export function cleanTerms(value, max = 12) {
  if (!Array.isArray(value)) return [];
  return [...new Map(value.filter(x => typeof x === 'string').map(x => x.trim().replace(/\s+/g, ' ').slice(0, 100)).filter(Boolean).map(x => [x.toLowerCase(), x])).values()].slice(0, max);
}
export function normalizePreferences(value = {}) {
  return {
    interests: cleanTerms(value?.interests),
    excluded: cleanTerms(value?.excluded),
    excludeVisualModels: value?.excludeVisualModels === true,
    includeAI: value?.includeAI === true,
  };
}
