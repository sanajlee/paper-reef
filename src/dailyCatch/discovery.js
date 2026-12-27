// Public, no-key candidate feed. Failure is nonfatal: the backlog still works.
// Upvotes are a coarse popularity proxy, not proof of scientific importance.
import { normalizePreferences } from './preferences.js';
import { paperKey, relevance, makeProfile } from './engine.js';
const API = 'https://huggingface.co/api/daily_papers';

function mapPaper(item) {
  const p = item.paper || item;
  const id = p.id || item.id;
  if (!id || !p.title) return null;
  const authorNames = (p.authors || []).map(a => typeof a === 'string' ? a : a.name).filter(Boolean);
  return {
    id, title: p.title, summary: p.summary || p.abstract || '',
    authors: authorNames.join(', '), year: Number((p.publishedAt || item.publishedAt || '').slice(0,4)) || new Date().getFullYear(),
    url: `https://arxiv.org/abs/${encodeURIComponent(id)}`,
    upvotes: Number(p.upvotes ?? item.upvotes ?? 0), source: 'Hugging Face Daily Papers', venue: 'arXiv', publishedAt: p.publishedAt || item.publishedAt || '',
  };
}

// Exclude primarily visual-model research from NEW DISCOVERIES only.
// Check titles first, then explicit visual-model phrases in abstracts. Avoid
// excluding language papers merely because they mention a figure or visualization.
const VISUAL_TITLE = /\b(?:computer vision|vision[- ]language|visual[- ]language|vision[- ]centric|visual (?:reasoning|grounding|understanding|recognition|question answering)|image[- ](?:to[- ])?(?:text|generation|editing|understanding|captioning|classification|retrieval|segmentation|recognition)|text[- ]to[- ]image|video[- ](?:generation|understanding|reasoning|editing|captioning|retrieval)|text[- ]to[- ]video|image synthesis|object detection|object tracking|visual object|image encoder|vision encoder|visual encoder|vision transformer|diffusion (?:model|models) for images|multimodal (?:large )?(?:language )?models? for (?:images?|videos?|vision)|vlms?\b|lvms?\b)\b/i;
const VISUAL_ABSTRACT = /\b(?:vision[- ]language models?|visual[- ]language models?|vision[- ]language foundation models?|visual foundation models?|visual encoders?|vision encoders?|text[- ]to[- ]image(?: generation)?|text[- ]to[- ]video(?: generation)?|image generation models?|video generation models?|image understanding models?|video understanding models?|visual question answering|image captioning|video captioning|image segmentation|semantic segmentation of images|object detection in images)\b/i;

export function isVisualModelPaper(paper) {
  const title = String(paper?.title || '');
  const abstract = String(paper?.summary || paper?.abstract || '');
  // A language-focused title can mention vision models as comparisons in its abstract.
  const LANGUAGE_FOCUS = /\b(?:multilingual|cross[- ]lingual|machine translation|linguistic|syntax|phonology|morphology|lexical|semantic representation|natural language processing|language understanding)\b/i;
  return VISUAL_TITLE.test(title) || (!LANGUAGE_FOCUS.test(title) && VISUAL_ABSTRACT.test(abstract));
}

export function excludeVisualModels(papers) {
  return papers.filter(paper => !isVisualModelPaper(paper));
}

// User-specific filters apply only to new discovery, not to saved papers.
export function filterDiscoveries(papers, settings) {
  const prefs = normalizePreferences(settings);
  return papers.filter(p => {
    if (prefs.excludeVisualModels && isVisualModelPaper(p)) return false;
    const text = `${p.title || ''} ${p.summary || ''}`.toLowerCase();
    return !prefs.excluded.some(term => text.includes(term.toLowerCase()));
  });
}

function plainText(value) {
  return String(value || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}
export function mapCrossref(item) {
  if (!item?.DOI || !item.title?.[0]) return null;
  if (!['journal-article', 'proceedings-article', 'posted-content', 'book-chapter'].includes(item.type)) return null;
  const parts = item.published?.['date-parts']?.[0] || item.issued?.['date-parts']?.[0] || [];
  return {
    id: item.DOI, title: plainText(item.title[0]),
    authors: (item.author || []).map(a => a.name || [a.given,a.family].filter(Boolean).join(' ')).filter(Boolean).join(', '),
    summary: plainText(item.abstract), year: parts[0] || '',
    publishedAt: parts.length ? parts.map((n,i) => i ? String(n).padStart(2,'0') : String(n)).join('-') : '',
    url: `https://doi.org/${item.DOI}`, doi: item.DOI, venue: item['container-title']?.[0] || '',
    source: 'Crossref', type: item.type,
  };
}
async function json(url, signal, fetcher) {
  const response = await fetcher(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
// Crossref covers journal and conference metadata across disciplines. HF is optional.
export async function fetchDiscoveries({ preferences, today, max = 200, signal, fetcher = fetch } = {}) {
  const prefs = normalizePreferences(preferences);
  const date = new Date(`${today || new Date().toISOString().slice(0,10)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 90);
  const from = date.toISOString().slice(0,10);
  const terms = prefs.interests;
  // Rotate through up to three interests per day, rather than hammering the API.
  const offset = Math.floor(new Date(`${today || new Date().toISOString().slice(0,10)}T00:00:00Z`).getTime()/86400000)*3;
  const selected = Array.from({length:Math.min(3,terms.length)}, (_,i) => terms[(offset+i)%terms.length]);
  const result = new Map(), errors = [];
  function add(p) { if (p) result.set(paperKey(p), p); }
  for (const term of selected) {
    if (signal?.aborted) throw new DOMException('Aborted','AbortError');
    const params = new URLSearchParams({query:term, filter:`from-pub-date:${from}`, rows:'50', sort:'score', order:'desc'});
    try {
      const body = await json(`https://api.crossref.org/works?${params}`, signal, fetcher);
      if (!Array.isArray(body?.message?.items)) throw new Error('Unexpected response');
      for (const item of body.message.items) add(mapCrossref(item));
    } catch (err) { if (signal?.aborted) throw err; errors.push(`Crossref: ${err.message}`); }
  }
  if (prefs.includeAI) {
    try {
      const body = await json(API, signal, fetcher);
      if (!Array.isArray(body)) throw new Error('Unexpected response');
      const profile = makeProfile([], prefs.interests);
      for (const item of body) {
        const p = mapPaper(item);
        if (p && (!profile.size || relevance(p,profile)>0)) add(p);
      }
    } catch (err) { if (signal?.aborted) throw err; errors.push(`Hugging Face: ${err.message}`); }
  }
  return { papers: filterDiscoveries([...result.values()], prefs).slice(0,max), errors: [...new Set(errors)] };
}
