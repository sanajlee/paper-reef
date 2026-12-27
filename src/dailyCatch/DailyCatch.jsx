import { useEffect, useMemo, useRef, useState } from 'react';
import { asLibraryPaper, chooseCatch, localDay, paperKey } from './engine';
import { fetchDiscoveries } from './discovery';
import { normalizePreferences } from './preferences';
import { createCatch, loadCatches, updateCatch, loadPreferences, savePreferences } from './sync';
import './DailyCatch.css';

const storeKey = identity => `paperreef-dailycatch-v1:${identity || 'local'}`;
function readStore(identity) {
  try { return JSON.parse(localStorage.getItem(storeKey(identity)) || '{}'); }
  catch { return {}; }
}

export default function DailyCatch({ papers, userId, enabled = true, onMarkRead, onSavePaper }) {
  const signedIn = !!userId && userId !== 'local';
  const [today,setToday] = useState(localDay);
  useEffect(() => {
    const timer=setInterval(()=>setToday(localDay()),60000);
    return ()=>clearInterval(timer);
  },[]);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({});
  const [rows, setRows] = useState([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [discoveries, setDiscoveries] = useState([]);
  const [feedError, setFeedError] = useState('');
  const [loading, setLoading] = useState(true);
  const [prefs, setPrefs] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [draftInterests, setDraftInterests] = useState('');
  const [draftExcluded, setDraftExcluded] = useState('');
  const [draftVisual, setDraftVisual] = useState(false);
  const [draftAI, setDraftAI] = useState(false);
  const preferenceKey = 'paperreef-discovery-preferences:local';
  const prefsKey = prefs ? JSON.stringify(prefs) : '';
  const discoveryReady = prefs !== null && !loading;
  const [loadedPrefsKey, setLoadedPrefsKey] = useState('');
  const feedKey = prefsKey ? `${today}:${prefsKey}` : '';
  const feedCache = useRef(null);
  const inFlight = useRef(false);
  const identityRef = useRef(userId);
  identityRef.current = userId;

  const currentRow = signedIn ? rows.find(r => r.catch_date === today) : null;
  const catchOfDay = signedIn ? (currentRow?.assignment || null) : (state.current?.date === today ? state.current : null);
  const history = useMemo(() => signedIn
    ? rows.flatMap(r => [...new Set([...(r.assignment?.seenKeys || []), r.assignment?.key])].map(key=>({date:r.catch_date,key}))).filter(r => r.key)
    : (state.history || []), [signedIn, rows, state.history]);
  const paper = catchOfDay?.category === 'backlog'
    ? papers.find(p => p.id === catchOfDay.paper.id) || catchOfDay.paper
    : catchOfDay?.paper;
  const done = Boolean(catchOfDay && (catchOfDay.completed || papers.some(p => p.isRead && paperKey(p) === catchOfDay.key)));

  // Never write remote state before the first remote read completes.
  useEffect(() => {
    let alive = true;
    setReady(false);
    setRows([]);
    setState({});
    setSyncError('');
    inFlight.current = false;
    if (!signedIn) {
      setState(readStore('local'));
      setReady(true);
    } else {
      loadCatches(userId, today).then(data => {
        if (alive) { setRows(data); setReady(true); }
      }).catch(err => {
        if (alive) { setSyncError(`Daily Catch sync unavailable: ${err.message}`); setReady(false); }
      });
    }
    return () => { alive = false; };
  }, [userId, signedIn, today]);

  useEffect(() => {
    if (ready && !signedIn) localStorage.setItem(storeKey('local'), JSON.stringify(state));
  }, [state, ready, signedIn]);

  // Load private settings before any candidate assignment.
  useEffect(() => {
    let alive = true;
    setPrefs(null);
    setSettingsError('');
    async function load() {
      try {
        const raw = signedIn ? await loadPreferences(userId)
          : JSON.parse(localStorage.getItem(preferenceKey) || '{}');
        if (alive) setPrefs(normalizePreferences(raw));
      } catch (err) {
        if (alive) setSettingsError(`Could not load interests: ${err.message}`);
      }
    }
    load();
    return () => { alive = false; };
  }, [signedIn,userId]);

  function editInterests() {
    const p = normalizePreferences(prefs);
    setDraftInterests(p.interests.join('\n'));
    setDraftExcluded(p.excluded.join('\n'));
    setDraftVisual(p.excludeVisualModels);
    setDraftAI(p.includeAI);
    setSettingsOpen(true);
  }

  async function commitInterests(event) {
    event.preventDefault();
    if (!prefs || settingsBusy) return;
    const next = normalizePreferences({
      interests: draftInterests.split(/[\n,]+/),
      excluded: draftExcluded.split(/[\n,]+/),
      excludeVisualModels: draftVisual, includeAI: draftAI,
    });
    setSettingsBusy(true);
    try {
      if (signedIn) await savePreferences(userId,next);
      else localStorage.setItem(preferenceKey,JSON.stringify(next));
      setPrefs(next);
      setSettingsOpen(false);
      setSettingsError('');
    } catch (err) { setSettingsError(`Settings were not saved: ${err.message}`); }
    finally { setSettingsBusy(false); }
  }

  // Re-fetch on a new settings profile or date; don't mix candidate pools.
  useEffect(() => {
    if (!prefsKey || !open) return;
    if (feedCache.current?.key === feedKey) {
      setDiscoveries(feedCache.current.papers);
      setFeedError('');
      setLoadedPrefsKey(feedKey);
      setLoading(false);
      return;
    }
    let alive = true;
    const controller = new AbortController();
    setLoading(true);
    setDiscoveries([]);
    setLoadedPrefsKey('');
    setFeedError('');
    const timeout = setTimeout(() => controller.abort(), 25000);
    fetchDiscoveries({ preferences:JSON.parse(prefsKey), today, signal:controller.signal })
      .then(({papers,errors}) => {
        if (alive) { setDiscoveries(papers); setFeedError(errors.join('; ')); if (!errors.length) feedCache.current={key:feedKey,papers}; }
      })
      .catch(err => { if (alive) setFeedError(err.message || 'Discovery timed out'); })
      .finally(() => {
        clearTimeout(timeout);
        if (alive) { setLoadedPrefsKey(feedKey); setLoading(false); }
      });
    return () => { alive = false; clearTimeout(timeout); controller.abort(); };
  }, [prefsKey, feedKey, today, open]);

  // A DB primary key arbitrates simultaneous first visits from multiple devices.
  useEffect(() => {
    if (!open || !ready || !enabled || !discoveryReady || loadedPrefsKey !== feedKey || settingsOpen || catchOfDay || inFlight.current) return;
    const selected = chooseCatch({ saved: papers, discoveries, history, today, interests: prefs.interests });
    if (!selected) return;
    inFlight.current = true;
    if (!signedIn) {
      setState(prev => ({ ...prev, current: selected,
        history: [...(prev.history || []), { date: today, key: selected.key }].slice(-365) }));
      inFlight.current = false;
      return;
    }
    const identity = userId;
    createCatch(userId, selected).then(row => {
      if (identityRef.current === identity) setRows(prev => [row, ...prev.filter(r => r.catch_date !== today)].slice(0, 16));
    }).catch(err => { if (identityRef.current === identity) { setSyncError(err.message); setReady(false); } })
      .finally(() => { inFlight.current = false; });
  }, [ready, enabled, discoveryReady, loadedPrefsKey, prefsKey, feedKey, open, settingsOpen, catchOfDay, papers, discoveries, history, today, signedIn, userId, prefs]);

  async function commit(next) {
    if (!signedIn) {
      setState(prev => ({ ...prev, current: next,
        history: [...(prev.history || []), { date: today, key: next.key }].slice(-365) }));
      return next;
    }
    const identity = userId;
    const updated = await updateCatch(userId, today, next, currentRow.revision);
    if (identityRef.current === identity) setRows(prev => prev.map(r => r.catch_date === today ? updated : r));
    return updated.assignment;
  }

  async function reroll() {
    if (!catchOfDay || catchOfDay.rerolls >= 1 || done || busy || !discoveryReady || loadedPrefsKey !== feedKey) return;
    const candidate = chooseCatch({ saved: papers, discoveries,
      history: [...history, { date: today, key: catchOfDay.key }], today, interests:prefs.interests });
    if (!candidate) return;
    candidate.rerolls = catchOfDay.rerolls + 1;
    candidate.seenKeys = [...new Set([...(catchOfDay.seenKeys || []),catchOfDay.key,candidate.key])];
    setBusy(true);
    try { const saved = await commit(candidate); if (saved.key !== candidate.key || saved.rerolls !== candidate.rerolls) setSyncError('Another device updated today’s catch. Showing the latest version.'); else setSyncError(''); }
    catch (err) { setSyncError(`Reroll was not saved: ${err.message}`); }
    finally { setBusy(false); }
  }

  async function markRead() {
    if (!paper || done || busy) return;
    setBusy(true);
    try {
      const updated = await commit({ ...catchOfDay, completed: true });
      if (!updated.completed || updated.key !== catchOfDay.key) { setSyncError('Catch changed on another device. Reload before marking read.'); return; }
      if (catchOfDay.category === 'backlog') onMarkRead(paper.id);
      else {
        const existing = papers.find(p => paperKey(p) === paperKey(paper));
        if (existing) onMarkRead(existing.id);
        else onSavePaper({ ...asLibraryPaper(paper), isRead: true });
      }
      setSyncError('');
    } catch (err) { setSyncError(`Read status was not saved: ${err.message}`); }
    finally { setBusy(false); }
  }

  function save() {
    if (!paper || busy || papers.some(p => paperKey(p) === paperKey(paper))) return;
    onSavePaper(asLibraryPaper(paper));
  }

  async function refresh() {
    if (!signedIn || busy) return;
    setBusy(true);
    try { setRows(await loadCatches(userId, localDay())); setSyncError(''); setReady(true); }
    catch (err) { setSyncError(err.message); }
    finally { setBusy(false); }
  }

  const label = { backlog: 'MY BACKLOG', trending: 'TRENDING NOW', forYou: 'FOR YOU', wild: 'WILD CARD' }[catchOfDay?.category];
  return <>
    <button type="button" className="dc-launcher" onClick={() => setOpen(v => !v)} aria-expanded={open}>🐠 Daily Catch {done ? '✓' : ''}</button>
    {open && <section className="daily-catch" aria-label="Today's Catch">
      <div className="dc-heading"><div><span className="dc-kicker">🐠 DAILY CATCH · {today}</span><h2>Today's Catch</h2></div><span className="dc-rule">50% saved · 50% new</span></div>
      <p className="dc-sync">{signedIn ? (ready ? '☁ Synced with account' : '☁ Connecting…') : '⌂ Local only · sign in to sync'} {signedIn && <button onClick={refresh} disabled={busy}>↻ Refresh</button>}</p>
      {syncError && <p className="dc-warning" role="alert">{syncError}</p>}
      <div className="dc-interest-bar">
        <span>{prefs?.interests.length ? prefs.interests.join(' · ') : 'No research interests set'}</span>
        <button type="button" onClick={editInterests} disabled={!prefs || settingsBusy}>⚙ Interests</button>
      </div>
      {settingsError && <p className="dc-warning" role="alert">{settingsError}</p>}
      {settingsOpen && <form className="dc-settings" onSubmit={commitInterests}>
        <h3>Research Interests</h3>
        <label>Topics to discover (one per line or comma, up to 12)
          <textarea value={draftInterests} onChange={e=>setDraftInterests(e.target.value)} placeholder="Computational linguistics&#10;Marine ecology" rows="3" />
        </label>
        <label>Exclude keywords (optional)
          <textarea value={draftExcluded} onChange={e=>setDraftExcluded(e.target.value)} placeholder="e.g. image synthesis" rows="2" />
        </label>
        <label className="dc-check"><input type="checkbox" checked={draftVisual} onChange={e=>setDraftVisual(e.target.checked)}/> Exclude primarily vision, image and video model research</label>
        <label className="dc-check"><input type="checkbox" checked={draftAI} onChange={e=>setDraftAI(e.target.checked)}/> Include Hugging Face AI papers</label>
        <p className="dc-foot">Keywords are sent to Crossref for discovery. Today's catch stays the same until tomorrow or a reroll.</p>
        <div className="dc-actions"><button type="submit" disabled={settingsBusy} className="dc-primary">{settingsBusy?'Saving…':'Save interests'}</button><button type="button" disabled={settingsBusy} onClick={()=>setSettingsOpen(false)}>Cancel</button></div>
      </form>}
      {prefs && !prefs.interests.length && !prefs.includeAI && !settingsOpen && <p className="dc-foot">Set your interests to discover new papers. Your saved backlog still works.</p>}
      {!catchOfDay && <div className="dc-empty">{!ready || !prefs ? 'Loading today’s catch…' : loading ? 'Casting the net…' : 'No papers in the net yet. Save a paper or check the discovery feed.'}</div>}
      {paper && <div className="dc-paper">
        <div className="dc-top"><span className="dc-category">{label}</span><span className="dc-status">{done ? '✓ READ' : '○ TO READ'}</span></div>
        <h3>{paper.title}</h3>
        <p className="dc-meta">{paper.authors || 'Authors unavailable'} {paper.year ? `· ${paper.year}` : ''}</p>
        {paper.source && <p className="dc-meta">{paper.source}{paper.venue ? ` · ${paper.venue}` : ''}</p>}
        {paper.summary && <p className="dc-summary">{paper.summary.length > 450 ? `${paper.summary.slice(0, 450)}…` : paper.summary}</p>}
        <div className="dc-actions">
          {paper.url && <a className="dc-primary" href={paper.url} target="_blank" rel="noreferrer">↗ OPEN PAPER</a>}
          <button disabled={done || busy} onClick={markRead}>{done ? '✓ COMPLETED' : '✓ MARK AS READ'}</button>
          {catchOfDay.category !== 'backlog' && !papers.some(p => paperKey(p) === paperKey(paper)) && <button onClick={save} disabled={busy}>+ SAVE</button>}
          <button onClick={reroll} disabled={done || busy || catchOfDay.rerolls >= 1 || !discoveryReady || loadedPrefsKey !== feedKey}>↻ REROLL {catchOfDay.rerolls ? '(0 LEFT)' : '(1 LEFT)'}</button>
        </div>
      </div>}
      {feedError && <p className="dc-warning">Some discovery sources unavailable ({feedError}). Saved papers still work.</p>}
      <p className="dc-foot">One paper a day. Keep the reef growing.</p>
    </section>}
  </>;
}
