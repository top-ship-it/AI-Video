// Dashboard pages.
import React, { useEffect, useRef, useState } from 'react';
import { ControlBar } from './engine-page';
import { uploadMusic } from './music-page';
import { ai, aiDraws, api, copy, Empty, Field, fmtDate, FoldGroup, I, media, Modal, refreshAll, RenderProgress, setReelStatus, Spinner, Status, statusLabel, Toggle, useApi, useConfirm, useToast } from './ui';

export type Go = (route: string) => void;

/** Run an API action; show `ok` when it worked and the error message when it failed (never fail silently). */
async function attempt(toast: (t: string, k?: any) => void, fn: () => Promise<unknown>, ok?: string) {
  try { await fn(); if (ok) toast(ok); refreshAll(); return true; } catch (e) { toast((e as Error).message, 'err'); return false; }
}
/** Only the parts of `b` that differ from `a` (so a page saves just what it changed). */
function changes(a: any, b: any): any {
  if (JSON.stringify(a) === JSON.stringify(b)) return undefined;
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const o: any = {};
    for (const k of Object.keys(b)) { const d = changes(a[k], b[k]); if (d !== undefined) o[k] = d; }
    return o;
  }
  return b;
}

// ================================================================== OVERVIEW
export function Overview({ go }: { go: Go }) {
  const { data, reload, error } = useApi<any>('/overview', 15000);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading error={error} />;
  const s = data.settings ?? {};
  const el = data.eleven ?? {};
  const latest = data.latest;
  const pct = el.ok ? Math.round((el.left / el.limit) * 100) : 0;
  const queueNow = async () => {
    setBusy(true);
    try {
      await api('/queue', { body: {} });
      try { await api('/engine/run', { body: {} }); toast('The AI started making the reel. Follow it on the AI engine page.'); }
      catch (e) { toast(`Added to the to-do list. It is made on the next run: ${(e as Error).message}`, 'info'); }
      reload(); refreshAll();
    } catch (e) { toast((e as Error).message, 'err'); }
    setBusy(false);
  };
  return (
    <>
      <Head title="Overview" sub="Your Top Grills reel factory at a glance." right={<div className="row"><ControlBar />{<button className="btn primary" onClick={queueNow} disabled={busy}><I.bolt /> Make a reel now</button>}</div>} />
      {(data.todo?.length > 0 || data.lastReport) && <div className="grid g2" style={{ marginBottom: 18 }}>
        <div className="card">
          <h3><I.inbox /> Your to-do <small>{data.todo?.filter((t: any) => t.kind !== 'info').length ?? 0}</small></h3>
          {data.todo?.length ? <div className="stack" style={{ gap: 8 }}>{data.todo.map((t: any, i: number) => (
            <button key={i} className={`todo ${t.kind}`} onClick={() => t.go && go(t.go)}><span className="todo-dot" />{t.text}</button>
          ))}</div> : <p className="muted" style={{ margin: 0 }}>Nothing for you right now. 🎉</p>}
        </div>
        <div className="card">
          <h3><I.clock /> Latest report <small>{data.lastReport ? `${data.lastReport.date} · ${data.lastReport.time}` : ''}</small></h3>
          {data.lastReport ? <><div className="script" style={{ maxHeight: 150 }}>{data.lastReport.text}</div>
            <button className="btn sm ghost" style={{ marginTop: 10 }} onClick={() => go('automation')}>All reports</button></> : <p className="muted" style={{ margin: 0 }}>No runs yet.</p>}
        </div>
      </div>}
      <div className="grid g4">
        <Kpi v={data.counts.reels} l="Reels made" ico={<I.film />} onClick={() => go('reels')} />
        <Kpi v={data.counts.approved} l="Approved / posted" ico={<I.check />} onClick={() => go(data.counts.approved > 0 && data.reelsApprovedOnly === 0 ? 'reels/posted' : 'reels/approved')} />
        <Kpi v={data.counts.waiting} l="Waiting for you" ico={<I.inbox />} onClick={() => go('reels/review')} />
        <Kpi v={data.counts.topicsNew} l="Fresh topics left" ico={<I.list />} onClick={() => go('topics')} />
      </div>
      <div className="grid g3" style={{ marginTop: 18 }}>
        <div className="card span2">
          <h3><I.film /> Latest reel <small>{fmtDate(latest?.createdAt)}</small></h3>
          {latest ? (
            <div className="reel-hero">
              <div className="phone" style={{ cursor: 'pointer' }} onClick={() => go(`reel/${latest.id}`)}>
                <img src={media(latest.files?.poster)} alt={latest.title} />
                <div className="over"><Status s={latest.status} /></div>
              </div>
              <div className="stack">
                <div style={{ fontSize: 24, fontWeight: 800 }}>{latest.title}</div>
                <div className="row">
                  {latest.spec?.scenes > 0 && <span className="chip plain">{latest.spec.scenes} scenes</span>}
                  {latest.spec?.theme && <span className="chip plain">Theme: {String(latest.spec.theme)}</span>}
                  {latest.durationSec && <span className="chip plain">{Math.round(latest.durationSec)} s</span>}
                </div>
                {(() => { const v = String(latest.voiceText ?? '').replace(/\[[^\]]*\]|\*/g, '').trim(); return v ? <p className="muted" style={{ lineHeight: 1.6, margin: '4px 0' }}>{v.length > 220 ? `${v.slice(0, 220)}…` : v}</p> : null; })()}
                <div className="row"><button className="btn primary" onClick={() => go(`reel/${latest.id}`)}><I.eye /> Open & review</button>
                  {latest.files?.instagram && <a className="btn" href={media(latest.files.instagram)} download><I.download /> Instagram file</a>}</div>
              </div>
            </div>
          ) : <Empty title="No reels yet" text="Press “Make a reel now” or wait for the next scheduled run." />}
        </div>
        <div className="card">
          <h3><I.mic /> ElevenLabs credits <small>{el.tier ? `${el.tier} plan` : ''}</small></h3>
          {el.ok ? (
            <div className="row" style={{ gap: 18, alignItems: 'center' }}>
              <div className="ring" style={{ ['--p' as any]: pct }}><div><b>{el.left.toLocaleString('en-IN')}</b><span>of {el.limit.toLocaleString('en-IN')}</span></div></div>
              <div className="stack" style={{ gap: 6 }}>
                <div><b>≈ {el.reelsLeft}</b> <span className="muted">reels left</span></div>
                <div className="muted">Resets {el.resetsOn}</div>
                <button className="btn sm" onClick={() => go('keys')}><I.key /> Manage keys</button>
              </div>
            </div>
          ) : <div className="note warn">{el.error ?? 'Not connected'}. <a href="#keys" onClick={(e) => { e.preventDefault(); go('keys'); }}>Add your key</a></div>}
        </div>
        <div className="card">
          <h3><I.clock /> Automation</h3>
          <div className="stack">
            <div className="row between"><span className="muted">Status</span>{s.automation?.enabled ? <span className="chip ok">On</span> : <span className="chip warn">Paused</span>}</div>
            <div className="row between"><span className="muted">Runs at</span><b>{s.automation?.runTime}</b></div>
            <div className="row between"><span className="muted">How often</span><b>{freqLabel(s.automation?.frequency)}</b></div>
            <div className="row between"><span className="muted">Voice</span><b>{s.voice?.mode === 'api' ? 'Automatic (API)' : 'You record on website'}</b></div>
            <button className="btn sm" onClick={() => go('automation')}><I.gear /> Settings</button>
          </div>
        </div>
        <Disk />
        <div className="card span2">
          <h3><I.list /> Factory to-do list <small>{data.queue.length ? `${data.queue.length} job${data.queue.length === 1 ? '' : 's'} waiting` : 'nothing waiting'}</small></h3>
          {data.engineCurrent?.kind === 'render' && <div style={{ marginBottom: 12 }}><RenderProgress p={data.engineCurrent.progress} title={`Rendering “${data.engineCurrent.reel}”`} paused={!!data.paused?.frozen} /></div>}
          {data.current && !(data.engineCurrent?.kind === 'render') && <RunSteps run={data.current} />}
          {data.queue.length ? (
            <div className="stack">{data.queue.map((q: any, i: number) => <div key={i} className="row between"><span>{q.reel ? <a href={`#/reel/${q.reel}`}><b>{jobLabel(q)}</b></a> : <b>{jobLabel(q)}</b>} <span className="muted">· asked {fmtDate(q.requestedAt)}</span></span><Status s={q.status} /></div>)}</div>
          ) : !data.current && <p className="muted" style={{ margin: 0 }}>Nothing waiting. The factory runs on schedule, or press “Make a reel now”.</p>}
        </div>
      </div>
    </>
  );
}
/** Disk space: warns early, and frees the masters of reels posted a while ago (Instagram / YouTube files stay). */
function Disk() {
  const { data, reload } = useApi<any>('/storage', 5 * 60_000);
  const toast = useToast(); const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  if (!data) return <div className="card"><h3><I.layers /> Disk</h3><div className="row"><Spinner /> <span className="muted">Measuring…</span></div></div>;
  const low = data.freeGB < 15, critical = data.freeGB < 5;
  const free = async () => {
    if (!(await confirm({ title: `Free ${data.removableGB} GB?`, text: `Deletes the full-quality master (and sound mix) of ${new Set(data.removable.map((r: any) => r.reel)).size} reel(s) posted more than ${data.keepMasterDays} days ago. Their Instagram and YouTube files stay. This can't be undone.`, ok: 'Free up space', danger: true }))) return;
    setBusy(true);
    await attempt(toast, () => api('/storage', { body: {} }), 'Space freed');
    setBusy(false); reload();
  };
  return (
    <div className="card">
      <h3><I.layers /> Disk <small>{data.reelsGB} GB in reels</small></h3>
      <div className="stack" style={{ gap: 8 }}>
        <div className="row between"><span className="muted">Free space</span><b style={{ color: critical ? 'var(--bad)' : low ? 'var(--warn)' : undefined }}>{data.freeGB} GB</b></div>
        {low && <div className={`note ${critical ? 'warn' : ''}`} style={{ fontSize: 12.5 }}>{critical ? 'Renders stop below 5 GB.' : 'Getting low: each reel needs about 0.7 GB.'}</div>}
        {data.removableGB > 0
          ? <button className="btn sm" disabled={busy} onClick={free}><I.trash /> Free {data.removableGB} GB (old masters)</button>
          : <p className="dim" style={{ margin: 0, fontSize: 12.5 }}>Masters of posted reels can be removed {data.keepMasterDays} days after posting.</p>}
        {data.otherFolders?.length > 0 && <details><summary className="muted" style={{ fontSize: 12.5, cursor: 'pointer' }}>Other big folders ({data.otherFolders.reduce((a: number, f: any) => a + f.gb, 0).toFixed(1)} GB)</summary>
          <div className="stack" style={{ gap: 4, marginTop: 6 }}>{data.otherFolders.map((f: any) => <div key={f.folder} style={{ fontSize: 12.5 }}><span className="mono">{f.folder}</span> · <b>{f.gb} GB</b><div className="dim">{f.what}. Delete it yourself if you don't need it.</div></div>)}</div></details>}
      </div>
    </div>
  );
}
const freqLabel = (f?: string) => ({ daily: 'Every day', 'every-2-days': 'Every 2nd day', 'every-3-days': 'Every 3rd day', weekly: 'Once a week' } as any)[f ?? ''] ?? f ?? '—';
/** A queue job in plain words: what the factory will do, and for which reel (its title, not the folder id). */
const jobLabel = (q: any) => {
  const reel = q.reelTitle ? `“${q.reelTitle}”` : q.reel;
  return q.type === 'reel' ? `Make a new reel${q.topic ? ` about ${q.topic}` : ''}`
    : q.type === 'fix' ? `Make your changes to ${reel}`
    : q.type === 'continue' ? `Finish ${reel} with your voice`
    : q.type === 'style-clone' ? `Learn the style “${q.style}”`
    : q.type === 'research' ? `Find new topics${q.query ? `: ${q.query}` : ''}`
    : q.type;
};

function RunSteps({ run }: { run: any }) {
  return (
    <div className="steps" style={{ marginBottom: 12 }}>
      {(run.steps ?? []).map((st: any, i: number) => (
        <div key={i} className="step">
          <span className={`dot ${st.status === 'done' ? 'done' : st.status === 'running' ? 'run' : st.status === 'failed' ? 'fail' : ''}`}>{st.status === 'done' ? '✓' : ''}</span>
          <span>{st.name}{st.note && <span className="muted"> · {st.note}</span>}</span>
          <span className="muted mono">{st.status}</span>
        </div>
      ))}
    </div>
  );
}

// The reel's score out of 5 (factory/scorecard.mjs): where viewers are likely to drop, and the one thing to fix first.
const scoreTone = (s: number) => (s >= 4 ? 'ok' : s >= 3 ? 'warn' : 'bad');
export function ScoreCard({ sc, creedom, bare }: { sc: any; creedom?: any; bare?: boolean }) {
  return (
    <div className={bare ? '' : 'card'}>
      <h3><I.chart /> Reel score <small><span className={`chip ${scoreTone(sc.overall)}`}>{sc.overall} / 5 · {sc.label}</span></small></h3>
      <div className={`note${sc.overall < 3.3 ? ' warn' : ''}`} style={{ fontSize: 13, marginBottom: 10 }}>{sc.verdict}</div>
      <div className="stack" style={{ gap: 8 }}>
        {(sc.sections ?? []).map((s: any) => (
          <div key={s.name + s.start} className="row" style={{ alignItems: 'flex-start', gap: 10, flexWrap: 'nowrap' }}>
            <span className={`chip ${scoreTone(s.score)}`} style={{ minWidth: 64, justifyContent: 'center', flexShrink: 0 }}>{s.score} / 5</span>
            <span style={{ fontSize: 13, flex: 1, minWidth: 0 }}><b>{s.name}</b> <span className="muted mono">{s.start}–{s.end}</span>
              {s.improved === true && <span className="muted"> · better than last render</span>}{s.improved === false && <span className="muted"> · worse than last render</span>}
              <br /><span className="dim">{s.summary}</span>{s.action && s.score < 5 && <><br /><span>→ {s.action}</span></>}</span>
          </div>
        ))}
      </div>
      <div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
        {(sc.diagnostics ?? []).map((d: any) => <span key={d.name} className={`chip ${scoreTone(d.score)}`}>{d.name} {d.score}</span>)}
      </div>
      {creedom && <div className="note" style={{ fontSize: 13, marginTop: 10 }}>
        <b>Creedom: <span className={`chip ${scoreTone(creedom.overall)}`}>{creedom.overall} / 5 · {creedom.label}</span></b>
        <div style={{ marginTop: 4 }}>{creedom.verdict}</div>
        {creedom.sections?.length > 0 && <div className="row" style={{ marginTop: 6, flexWrap: 'wrap' }}>{creedom.sections.map((x: any) => <span key={x.name + x.start} className={`chip ${scoreTone(x.score)}`}>{x.name} {x.score}</span>)}</div>}
      </div>}
      {sc.comparison && <p className="dim" style={{ fontSize: 12, margin: '8px 0 0' }}>Since the last render: {sc.comparison.overall} ({(sc.comparison.sections ?? []).join(' · ')})</p>}
      <p className="dim" style={{ fontSize: 12, margin: '6px 0 0' }}>The factory's own score, built like Creedom's: hook, the body beat by beat, and the close (with a save / share line and a moving end card, which Instagram rewards). It doesn't block the reel: you decide.</p>
    </div>
  );
}

// ================================================================== REEL DETAIL / REVIEW
/** The finished video (or the draft / poster / clip status) of a reel. */
function ReelVideo({ r, autoPlay }: { r: any; autoPlay?: boolean }) {
  if (r.files?.instagram) return <video key={r.files.instagram} className="phone reel-video" src={media(r.files.instagram)} poster={media(r.files.poster)} controls playsInline autoPlay={autoPlay} />;
  if (r.draft) return <div><video key={r.draft} className="phone reel-video" src={media(r.draft)} controls playsInline autoPlay={autoPlay} /><p className="dim" style={{ fontSize: 12, textAlign: 'center', margin: '6px 0 0' }}>Draft (half size, fast) · the final render follows</p></div>;
  if (r.files?.poster) return <div className="phone reel-video"><img src={media(r.files.poster)} alt="" /></div>;
  if (r.stills?.length) return <div><div className="phone reel-video"><img src={media(r.stills[0])} alt="" /></div><p className="dim" style={{ fontSize: 12, textAlign: 'center', margin: '6px 0 0' }}>Preview still · no video yet</p></div>;
  if (r.kind === 'clips') return <Empty title={r.status === 'uploading' ? 'Uploading clips…' : `${r.clipCount ?? 0} clips uploaded`} text={['clips-uploaded', 'needs-edit'].includes(r.status) ? `${ai()} is looking at the clips and writing the edit.` : ''} />;
  return <Empty title="No video yet" />;
}
const reelCaption = (r: any) => (String(r.post ?? '').split(/^## Instagram caption\s*$/m)[1] ?? '').split(/^## /m)[0]?.trim() ?? '';
const playable = (r: any) => !!(r.files?.instagram || r.draft);
/** Statuses where the owner's decision makes no sense yet (the factory is still working on the reel). */
const BUSY = ['failed', 'invalid', 'rendering', 'render-queued', 'needs-final-check'];

/** Approve · Request changes · Mark as posted · Reject: the same buttons on the reel page and in the quick player. */
function DecisionButtons({ r, onDone, compact, bar }: { r: any; onDone?: () => void; compact?: boolean; bar?: boolean }) {
  const toast = useToast(); const confirm = useConfirm();
  const [ask, setAsk] = useState(false); const [note, setNote] = useState('');
  const done = () => { onDone?.(); };
  const set = async (status: string, n = '') => { if (await setReelStatus(r.id, status, toast, n)) { setAsk(false); setNote(''); done(); } };
  const sm = compact ? ' sm' : '';
  return (
    <>
      <div className={bar ? 'decide-row' : 'row'}>
        <button className={`btn ok${sm}`} disabled={!r.files?.instagram || r.status === 'approved' || BUSY.includes(r.status)} title={!r.files?.instagram ? 'No finished video yet' : r.status === 'approved' ? 'Already approved' : ''} onClick={() => set('approved')}><I.check /> {r.status === 'approved' ? 'Approved' : 'Approve'}</button>
        <button className={`btn${sm}`} disabled={BUSY.includes(r.status) || r.status === 'changes-requested'} title={BUSY.includes(r.status) ? 'The factory is working on this reel right now' : r.status === 'changes-requested' ? 'Your changes are already with the factory' : ''} onClick={() => setAsk(true)}><I.edit /> {bar ? 'Changes' : 'Request changes'}</button>
        {!bar && <><button className={`btn${sm}`} disabled={!r.files?.instagram || r.status === 'posted' || !['approved', 'ready'].includes(r.status)} title={!['approved', 'ready', 'posted'].includes(r.status) ? 'Approve it first' : ''} onClick={async () => { if (await confirm({ title: 'Mark as posted?', text: 'Do this after you have uploaded it to Instagram yourself.', ok: 'Mark as posted' })) set('posted', 'Posted manually'); }}><I.upload /> {r.status === 'posted' ? 'Posted' : 'Mark as posted'}</button>
        <button className={`btn danger${sm}`} disabled={r.status === 'rejected' || ['rendering', 'render-queued', 'needs-final-check'].includes(r.status)} onClick={async () => { if (await confirm({ title: 'Reject this reel?', text: 'It will not be posted. The factory moves on to new reels.', ok: 'Reject', danger: true })) set('rejected'); }}><I.x /> Reject</button></>}
      </div>
      {ask && (
        <Modal title="What should change?" onClose={() => setAsk(false)} footer={<><button className="btn ghost" onClick={() => setAsk(false)}>Cancel</button><button className="btn primary" disabled={!note.trim()} onClick={() => set('changes-requested', note.trim())}>Send to the factory</button></>}>
          <Field label="Describe it like you would to an editor" hint="Example: The hook is slow, make the first 2 seconds punchier and use the villa photo.">
            <textarea className="textarea" autoFocus value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </Modal>
      )}
    </>
  );
}
/** Remove a reel: it moves to "Removed" (Library tab), where Restore puts it back. Nothing is deleted. */
async function removeReel(r: any, toast: (t: string, k?: any) => void, confirm: ReturnType<typeof useConfirm>) {
  if (!(await confirm({ title: `Remove “${r.title}”?`, text: 'It leaves your lists and the factory stops working on it. Nothing is deleted: it goes to Reels → Removed, where you can restore it.', ok: 'Remove', danger: true }))) return false;
  try { await api(`/reels/${r.id}`, { method: 'DELETE' }); toast('Removed. Find it under Reels → Removed to restore it.'); refreshAll(); return true; }
  catch (e) { toast((e as Error).message, 'err'); return false; }
}
function RemoveButton({ r, onRemoved, sm }: { r: any; onRemoved?: () => void; sm?: boolean }) {
  const toast = useToast(); const confirm = useConfirm();
  return <button className={`btn ghost${sm ? ' sm' : ''}`} title="Move this reel to Removed (can be restored)" onClick={async () => { if (await removeReel(r, toast, confirm)) onRemoved?.(); }}><I.trash /> Remove</button>;
}
function Downloads({ r }: { r: any }) {
  if (!r.files?.instagram && !r.files?.youtube && !r.files?.master) return null;
  return (
    <div className="row" style={{ gap: 6 }}>
      {r.files?.instagram && <a className="btn sm" href={media(r.files.instagram)} download><I.download /> Instagram (30 fps)</a>}
      {r.files?.youtube && <a className="btn sm" href={media(r.files.youtube)} download><I.download /> YouTube Shorts</a>}
      {r.files?.master && <a className="btn sm" href={media(r.files.master)} download><I.download /> Master</a>}
    </div>
  );
}
const scoreOf = (r: any) => (typeof r.scorecard?.overall === 'number' ? r.scorecard.overall : typeof r.predicted?.overall === 'number' ? r.predicted.overall : null);

export function ReelPage({ id, go }: { id: string; go: Go }) {
  const { data: r, reload, error } = useApi<any>(`/reels/${id}`, 5000); // refresh: render progress and status change while you watch
  const { data: all } = useApi<any[]>('/reels?view=ids', 30000); // ids only: newer / older
  const toast = useToast();
  const [still, setStill] = useState<number | null>(null);
  const [tab, setTab] = useState<string | null>(null);
  if (!r) return <Loading error={error} back={() => go('reels')} />;
  const caption = reelCaption(r);
  // older / newer reel, so the owner can review one after another without going back to the list
  const ids = (all ?? []).map((x) => x.id), at = ids.indexOf(id);
  const newer = at > 0 ? ids[at - 1] : null, older = at >= 0 && at < ids.length - 1 ? ids[at + 1] : null;
  const checks = (r.selfCheck?.passed || r.selfCheck?.gaveUp) && r.status !== 'needs-final-check';
  const TABS: { id: string; label: string; show: boolean }[] = [
    { id: 'score', label: r.scorecard ? `Score ${r.scorecard.overall}/5` : r.predicted ? `Predicted ${r.predicted.overall}/5` : 'Score', show: !!(r.scorecard || r.predicted) },
    { id: 'checks', label: 'Checks', show: !!(checks || r.warnings?.length) },
    { id: 'caption', label: 'Caption', show: !!caption },
    { id: 'script', label: 'Voice script', show: true },
    { id: 'stills', label: `Stills (${r.stills.length})`, show: r.stills.length > 0 },
    { id: 'recipe', label: 'Recipe', show: true },
    { id: 'history', label: `History (${r.statusHistory?.length ?? 0})`, show: r.statusHistory?.length > 0 },
  ];
  const shown = TABS.filter((t) => t.show);
  const cur = shown.find((t) => t.id === tab)?.id ?? shown[0]?.id;
  return (
    <>
      <Head title={r.title} sub={<span className="row"><Status s={r.status} /> <span className="muted">{fmtDate(r.createdAt)}</span>{scoreOf(r) !== null && <span className={`chip ${scoreTone(scoreOf(r)!)}`}>{r.scorecard ? '' : 'predicted '}{scoreOf(r)} / 5</span>}</span>}
        right={<div className="row" style={{ gap: 6 }}>
          <button className="btn ghost" onClick={() => go('reels')}>← All reels</button>
          <button className="btn sm" disabled={!newer} title="Newer reel" onClick={() => newer && go(`reel/${newer}`)}><I.left /> Newer</button>
          <button className="btn sm" disabled={!older} title="Older reel" onClick={() => older && go(`reel/${older}`)}>Older <I.right /></button>
        </div>} />
      <div className="reel-layout">
        <div className="reel-side">
          <div className="card reel-video-card"><ReelVideo r={r} /></div>
        </div>
        <div className="stack" style={{ gap: 18, minWidth: 0 }}>
          {/* things that need the owner (or show the factory working) come first */}
          {r.flow && r.status === 'needs-flow-prompts' && <div className="card"><h3><I.film /> {ai()} is writing the Flow shots</h3><p className="dim" style={{ fontSize: 13, margin: 0 }}>One concept, one family, one shot per line of your voice, so Flow shows exactly the story ({(r.flow?.lines ?? []).length} voice lines). The prompts appear here when they are ready.</p></div>}
          {r.flow && r.status === 'uploading' && <FlowStep r={r} onDone={() => { reload(); refreshAll(); }} />}
          {r.status === 'needs-voice' && <VoiceStep r={r} onDone={() => { reload(); refreshAll(); }} />}
          {['rendering', 'render-queued'].includes(r.status) && <ReelRender id={id} r={r} />}
          {(['failed', 'invalid'].includes(r.status) && (r.error || r.problems?.length)) && <div className="card" style={{ borderColor: 'rgba(248,113,113,0.45)' }}>
            <h3><I.x /> {r.status === 'failed' ? `Failed at “${r.stage ?? '?'}”` : 'Needs fixing'}</h3>
            {r.error && <div className="note warn" style={{ marginBottom: 8 }}>{r.error}</div>}
            {r.problems?.length > 0 && <ul className="muted" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>{r.problems.map((p: string, i: number) => <li key={i}>{p}</li>)}</ul>}
            <p className="dim" style={{ margin: '10px 0 0', fontSize: 12.5 }}>{ai()} repairs this in the next run. Full log: <span className="mono">factory/reels/{r.id}/run.log</span></p>
          </div>}
          {r.status === 'stills-ready' && !r.styleWaived && (r.styleCheck?.ok === false || r.problems?.length > 0) && <StyleStop r={r} onDone={() => { reload(); refreshAll(); }} />}
          {r.status === 'needs-final-check' && <div className="card"><h3><I.check /> The factory is checking the final video itself</h3>
            <p className="dim" style={{ fontSize: 13, margin: 0 }}>Round {r.selfCheck?.rounds ?? 1}. {ai()} watches the real render like you would, fixes every mistake it finds, renders again and checks again. It comes to you only when it passes.</p>
            {r.problems?.length > 0 && <ul className="muted" style={{ margin: '8px 0 0', paddingLeft: 18, lineHeight: 1.6 }}>{r.problems.map((p: string, i: number) => <li key={i}>{p}</li>)}</ul>}
          </div>}
          <div className="card">
            <h3 data-nofold className="decide-h"><I.check /> <span className="nowrap">Your decision</span> {checks && <small>{r.selfCheck.passed ? <span className="chip ok">Passed the factory check · {r.selfCheck.rounds} round{r.selfCheck.rounds === 1 ? '' : 's'}</span> : <span className="chip warn">Factory check: issues left</span>}</small>}</h3>
            {!r.files?.instagram && <p className="muted" style={{ margin: '0 0 12px', fontSize: 13.5 }}>There is no finished video yet, so it can't be approved or marked as posted.</p>}
            <DecisionButtons r={r} onDone={reload} />
            <div className="sep" />
            <div className="row" style={{ gap: 6 }}>
              <Downloads r={r} />
              {caption && <button className="btn sm" onClick={() => copy(caption, toast, 'Caption copied')}><I.copy /> Copy caption</button>}
              <button className="btn sm" disabled={!r.voiceText} onClick={() => copy(r.voiceText, toast, 'Script copied')}><I.copy /> Copy script</button>
              <span style={{ marginLeft: 'auto' }}><RemoveButton r={r} sm onRemoved={() => go('reels')} /></span>
            </div>
          </div>
          <div className="card">
            <div className="tabs" role="tablist">{shown.map((t) => <button key={t.id} role="tab" aria-selected={cur === t.id} className={`tab ${cur === t.id ? 'on' : ''}`} onClick={() => setTab(t.id)}>{t.label}</button>)}</div>
            <div className="tab-body">
              {cur === 'score' && (r.scorecard ? <ScoreCard sc={r.scorecard} creedom={r.creedom} bare />
                : r.predicted && <div className={`note${r.predicted.overall < 5 ? ' warn' : ''}`} style={{ fontSize: 13 }}>
                  <b>Predicted score {r.predicted.overall} / 5</b> (before the render: {r.predicted.sections.map((x: any) => `${x.name} ${x.score}`).join(' · ')}){r.predicted.issues?.length > 0 ? ': the factory fixes these before rendering.' : '.'}
                </div>)}
              {cur === 'checks' && <div className="stack" style={{ gap: 10 }}>
                {checks && <div className={`note${r.selfCheck.gaveUp ? ' warn' : ''}`} style={{ fontSize: 13 }}>
                  <b>{r.selfCheck.passed ? `Passed the factory's own check (${r.selfCheck.rounds} round${r.selfCheck.rounds === 1 ? '' : 's'})` : `The factory could not fix everything in ${r.selfCheck.rounds} rounds. Still open:`}</b>
                  {r.selfCheck.gaveUp && r.selfCheck.open?.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{r.selfCheck.open.map((p: string, i: number) => <li key={i}>{p}</li>)}</ul>}
                  {r.selfReviews?.some((x: any) => x.verdict === 'fix') && <div style={{ marginTop: 6 }}>Fixed on the way: {r.selfReviews.filter((x: any) => x.verdict === 'fix').flatMap((x: any) => x.fixes).join(' · ')}</div>}
                </div>}
                {r.warnings?.length > 0 && !['failed', 'invalid'].includes(r.status) && <div className="note" style={{ fontSize: 13 }}><b>Checks passed with notes:</b><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{r.warnings.map((w: string, i: number) => <li key={i}>{w}</li>)}</ul></div>}
              </div>}
              {cur === 'caption' && <><div className="row between" style={{ marginBottom: 8 }}><span className="muted" style={{ fontSize: 13 }}>Paste this under the reel on Instagram.</span><button className="btn sm" onClick={() => copy(caption, toast, 'Caption copied')}><I.copy /> Copy</button></div><div className="script">{caption}</div></>}
              {cur === 'script' && <><div className="row between" style={{ marginBottom: 8 }}><span className="muted" style={{ fontSize: 13 }}>What the voice says, with its emotion tags.</span><button className="btn sm" disabled={!r.voiceText} onClick={() => copy(r.voiceText, toast, 'Script copied')}><I.copy /> Copy</button></div><div className="script">{r.voiceText || 'No script yet'}</div></>}
              {cur === 'stills' && <><p className="muted" style={{ margin: '0 0 8px', fontSize: 13 }}>One still per scene. Click to enlarge, then use ← → to step through.</p>
                <div className="stills">{r.stills.map((s: string, i: number) => <img key={s} src={media(s)} alt="" loading="lazy" onClick={() => setStill(i)} />)}</div></>}
              {cur === 'recipe' && (r.spec ? <div className="stack" style={{ gap: 8 }}>
                <Line k="Theme" v={String(r.spec.theme ?? '—')} /><Line k="Format" v={r.spec.format ?? '—'} /><Line k="Hook" v={r.spec.hook ?? '—'} />
                <Line k="Music" v={(r.spec.music ?? '—').split('/').pop()} /><Line k="Topic" v={r.topic ?? '—'} />
                <div className="row" style={{ marginTop: 4 }}>{r.spec.plates.map((p: string, i: number) => <span key={i} className="chip plain">{i + 1}. {p}</span>)}</div>
              </div> : <p className="muted" style={{ margin: 0 }}>No spec</p>)}
              {cur === 'history' && <div className="stack">{[...(r.statusHistory ?? [])].reverse().map((h: any, i: number) => <div key={i} className="row"><Status s={h.status} /><span className="muted">{fmtDate(h.at)}</span>{h.note && <span>· {h.note}</span>}</div>)}</div>}
            </div>
          </div>
        </div>
      </div>
      {still !== null && <StillViewer list={r.stills} at={still} setAt={setStill} />}
      {/* phone: the two answers stay at the bottom of the screen while you watch, no scrolling down to decide */}
      {r.status === 'ready' && r.files?.instagram && <><div className="decide-space" /><div className="decide-bar" role="region" aria-label="Your decision"><DecisionButtons r={r} onDone={reload} bar /></div></>}
    </>
  );
}
/** The style check stopped this reel at its preview stills: the owner decides (render anyway, or ask for changes). */
function StyleStop({ r, onDone }: { r: any; onDone: () => void }) {
  const toast = useToast(); const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!(await confirm({ title: 'Render it without the style match?', text: 'The final video is made from these stills as they are. The dashboard renders it next, then checks the finished video before it comes to you.', ok: 'Render it' }))) return;
    setBusy(true);
    if (await attempt(toast, () => api(`/reels/${r.id}/render-anyway`, { body: {} }), 'Queued: the dashboard renders it next')) onDone();
    setBusy(false);
  };
  return (
    <div className="card" style={{ borderColor: 'rgba(251,191,36,0.4)' }}>
      <h3><I.eye /> Waiting for your decision: the style check stopped it</h3>
      <p className="muted" style={{ margin: '0 0 8px', fontSize: 13.5 }}>The preview stills are ready (Stills tab), but they don't match the style pack this reel was given. Look at the stills, then decide.</p>
      <ul className="muted" style={{ margin: '0 0 12px', paddingLeft: 18, lineHeight: 1.6, fontSize: 13 }}>{(r.styleCheck?.ok === false ? r.styleCheck.errors : r.problems).slice(0, 5).map((p: string, i: number) => <li key={i}>{p}</li>)}</ul>
      <div className="row"><button className="btn primary" disabled={busy} onClick={go}><I.play /> Render it anyway</button><span className="dim" style={{ fontSize: 12.5 }}>Or press “Request changes” below and say what should change.</span></div>
    </div>
  );
}
/** A still, big, with ← → between the stills of the reel. */
function StillViewer({ list, at, setAt }: { list: string[]; at: number; setAt: (i: number | null) => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') setAt(Math.max(0, at - 1)); if (e.key === 'ArrowRight') setAt(Math.min(list.length - 1, at + 1)); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [at, list.length]);
  return (
    <Modal title={`Still ${at + 1} of ${list.length}`} wide onClose={() => setAt(null)} footer={<><button className="btn" disabled={at === 0} onClick={() => setAt(at - 1)}><I.left /> Previous</button><button className="btn" disabled={at === list.length - 1} onClick={() => setAt(at + 1)}>Next <I.right /></button></>}>
      <img src={media(list[at])} style={{ width: '100%', maxHeight: '70vh', objectFit: 'contain', borderRadius: 14 }} alt="" />
    </Modal>
  );
}
/** On a reel's page while it renders: the live progress from the dashboard engine. */
function ReelRender({ id, r }: { id: string; r: any }) {
  const { data } = useApi<any>('/engine', 4000);
  const cur = data?.current;
  // a render started outside the dashboard (Claude, the nightly run, the command line) writes its progress into the reel
  const own = r?.renderProgress && Date.now() - Date.parse(r.renderProgress.at) < 120_000 ? r.renderProgress : null;
  return <div className="card"><h3><I.film /> Final render</h3>{cur?.kind === 'render' && cur.reel === id ? <RenderProgress p={cur.progress} title="Rendering this reel" /> : own ? <RenderProgress p={own} title="Rendering this reel" /> : r?.status === 'rendering' ? <p className="muted" style={{ margin: 0 }}>Rendering: the frame count appears in a few seconds.</p> : <p className="muted" style={{ margin: 0 }}>Waiting for its turn: the dashboard renders one reel at a time.</p>}</div>;
}
const Line = ({ k, v }: { k: string; v: string }) => <div className="row between"><span className="muted">{k}</span><b>{v}</b></div>;

function VoiceStep({ r, onDone }: { r: any; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const upload = async (f: File) => {
    const fd = new FormData(); fd.append('file', f);
    setBusy(true);
    try { await api(`/reels/${r.id}/voice`, { form: fd }); toast('Voice received. The factory will finish the reel.'); onDone(); } catch (e) { toast((e as Error).message, 'err'); }
    setBusy(false);
  };
  return (
    <div className="card" style={{ borderColor: 'rgba(251,191,36,0.4)' }}>
      <h3><I.mic /> Record the voice (2 minutes)</h3>
      <ol className="muted" style={{ lineHeight: 1.9, margin: '0 0 12px', paddingLeft: 20 }}>
        <li>Copy the script <button className="btn sm" onClick={() => copy(r.voiceText.replace(/\*/g, ''), toast, 'Script copied')}><I.copy /> Copy</button></li>
        <li>Open <a href="https://elevenlabs.io/app/speech-synthesis/text-to-speech" target="_blank" rel="noreferrer">ElevenLabs text to speech</a>, pick <b>Raju - Classic Ad Narrator</b>, paste, generate, download.</li>
        <li>Drop the MP3 here:</li>
      </ol>
      <DropZone accept=".mp3,.wav,audio/*" label={busy ? 'Uploading…' : 'Choose the voice MP3 (or drop it here)'} onFile={upload} />
    </div>
  );
}

// ================================================================== LIBRARY
/** Library tabs: what the owner looks for, not the factory's internal statuses (the exact status is still in the list below). */
const WAITING = ['ready', 'needs-voice'];
const NEEDS_FIX = ['failed', 'invalid', 'stopped', 'interrupted'];
export const LIB_TABS: { id: string; label: string; hint: string; match: (s: string) => boolean }[] = [
  { id: 'all', label: 'All', hint: 'Every reel, newest first', match: () => true },
  { id: 'review', label: 'Waiting for you', hint: 'Finished reels to watch and approve, and reels that need your voice', match: (s) => WAITING.includes(s) },
  { id: 'approved', label: 'Approved', hint: 'Approved and ready to post', match: (s) => s === 'approved' },
  { id: 'posted', label: 'Posted', hint: 'Already on Instagram', match: (s) => s === 'posted' },
  { id: 'working', label: 'In progress', hint: 'The factory is still making or changing these', match: (s) => !WAITING.includes(s) && !NEEDS_FIX.includes(s) && !['approved', 'posted', 'rejected'].includes(s) },
  { id: 'fix', label: 'Needs fixing', get hint() { return `Stopped with a problem: ${ai()} repairs these in the next run`; }, match: (s) => NEEDS_FIX.includes(s) },
  { id: 'rejected', label: 'Rejected', hint: 'Not posted', match: (s) => s === 'rejected' },
];
/** Reels moved to factory/reels/_removed: shown with Restore. */
function RemovedReels() {
  const { data, reload, error } = useApi<any[]>('/reels-removed');
  const toast = useToast(); const confirm = useConfirm();
  if (!data) return <Loading error={error} />;
  const restore = async (x: any) => { if (await attempt(toast, () => api(`/reels-removed/${x.id}/restore`, { body: {} }), `Restored “${x.title}”`)) { reload(); refreshAll(); } };
  const gb = (b: number) => b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`;
  const purge = async (x: any) => {
    if (!(await confirm({ title: 'Delete for good?', text: `“${x.title}” and all its files (${gb(x.bytes ?? 0)}) are deleted from this computer. This cannot be undone.`, ok: 'Delete for good', danger: true }))) return;
    if (await attempt(toast, () => api(`/reels-removed/${x.id}`, { method: 'DELETE' }), `Deleted “${x.title}”`)) reload();
  };
  const total = data.reduce((a, x) => a + (x.bytes ?? 0), 0);
  return data.length ? <><div className="dim" style={{ fontSize: 12.5, margin: '0 0 12px' }}>{data.length} removed reel{data.length === 1 ? '' : 's'} · {gb(total)} on disk. Restore puts a reel back; Delete for good frees the space.</div><div className="reel-grid">{data.map((x) => (
    <div key={x.id} className="card reel-card" style={{ cursor: 'default' }}>
      <div className="phone" style={{ opacity: 0.6 }}>{x.poster ? <img src={media(x.poster)} alt="" loading="lazy" /> : <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}><I.film style={{ width: 40, height: 40 }} /></div>}</div>
      <div className="t">{x.title}</div><div className="d">{x.removedAt ? `removed ${fmtDate(x.removedAt)}` : 'removed'}</div>
      <div className="row" style={{ gap: 6, margin: '8px 4px 2px' }}>
        <button className="btn sm" onClick={() => restore(x)}><I.refresh /> Restore</button>
        <button className="btn sm danger" onClick={() => purge(x)} title="Delete this reel's files from the computer"><I.trash /> Delete for good</button>
      </div>
    </div>))}</div></> : <div className="card"><Empty title="Nothing removed" text="Reels you remove land here, and you can restore them." /></div>;
}
export function Library({ go, tab }: { go: Go; tab?: string }) {
  const { data, error } = useApi<any[]>('/reels?view=list', 30000); // cards only: not every script and Flow shot
  const [status, setStatusF] = useState('all');
  const [q, setQ] = useState('');
  const [play, setPlay] = useState<string | null>(null);
  if (!data) return <Loading error={error} />;
  const t = LIB_TABS.find((x) => x.id === tab) ?? LIB_TABS[0]!;
  const inTab = data.filter((r) => t.match(r.status));
  const list = inTab.filter((r) => (status === 'all' || r.status === status) && (!q.trim() || `${r.title} ${r.id} ${r.topic ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())));
  const statuses = [...new Set(inTab.map((r) => r.status).filter(Boolean))].sort();
  const playing = play ? data.find((r) => r.id === play) : null;
  return (
    <>
      <Head title={tab === 'removed' ? 'Removed reels' : t.id === 'all' ? 'All reels' : t.label} sub={tab === 'removed' ? 'Reels you removed. Restore puts them back.' : `${t.id === 'all' ? 'Everything the factory has made, newest first.' : t.hint + '.'} Press ▶ to watch a reel and decide right there.`} right={<div className="row" style={{ gap: 8 }}>
        <FlowReelButton go={go} />
        <ClipEditButton go={go} />
      </div>} />
      <div className="tabs lib-tabs" role="tablist">{[...LIB_TABS, { id: 'removed', label: 'Removed', hint: 'Reels you removed: restore them from here', match: () => false }].map((x) => {
        const n = data.filter((r) => x.match(r.status)).length;
        const on = tab === 'removed' ? x.id === 'removed' : x.id === t.id;
        return <button key={x.id} role="tab" aria-selected={on} title={x.hint} className={`tab ${on ? 'on' : ''}${x.id === 'review' && n > 0 ? ' hot' : ''}`} onClick={() => { setStatusF('all'); go(x.id === 'all' ? 'reels' : `reels/${x.id}`); }}>{x.label}{x.id !== 'removed' && <span className="count">{n}</span>}</button>;
      })}</div>
      {tab === 'removed' ? <RemovedReels /> : <>
      <div className="row lib-filter" style={{ margin: '0 0 16px', gap: 8 }}>
        <div className="search"><I.search /><input className="input" type="search" aria-label="Search reels" placeholder="Search by title or topic…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="select" aria-label="Filter by exact status" value={status} onChange={(e) => setStatusF(e.target.value)} title="Exact status">
          <option value="all">Any status ({inTab.length})</option>{statuses.map((s) => <option key={s} value={s}>{statusLabel(s)} ({inTab.filter((r) => r.status === s).length})</option>)}
        </select>
        <span className="dim hide-phone" style={{ fontSize: 12.5 }}>{t.hint}</span>
      </div>
      {list.length ? <div className="reel-grid">{list.map((r) => (
        <div key={r.id} className="card reel-card" onClick={() => go(`reel/${r.id}`)}>
          <div className="phone">
            {r.files?.poster ? <img src={media(r.files.poster)} alt="" loading="lazy" /> : <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}><I.film style={{ width: 40, height: 40 }} /></div>}
            {playable(r) && <button className="play-btn" title="Play here" aria-label={`Play ${r.title}`} onClick={(e) => { e.stopPropagation(); setPlay(r.id); }}><I.play /></button>}
            <CardRemove r={r} />
            {scoreOf(r) !== null && <span className={`chip ${scoreTone(scoreOf(r)!)} score-chip`} title={r.scorecard ? 'Reel score' : 'Predicted score'}>{scoreOf(r)}/5</span>}
            <div className="over"><Status s={r.status} /></div>
          </div>
          <div className="t">{r.title}</div><div className="d">{fmtDate(r.createdAt)}{r.durationSec ? ` · ${Math.round(r.durationSec)} s` : ''}</div>
        </div>))}</div> : <div className="card"><Empty title={data.length ? `No reels in “${t.label}”` : 'No reels yet'} text={q || status !== 'all' ? 'Nothing matches this search or filter.' : t.hint} action={q || status !== 'all' ? <button className="btn" onClick={() => { setQ(''); setStatusF('all'); }}>Clear search</button> : undefined} /></div>}
      </>}
      {playing && <QuickPlayer r={playing} list={list.filter(playable)} go={go} onMove={setPlay} onClose={() => setPlay(null)} />}
    </>
  );
}
function CardRemove({ r }: { r: any }) {
  const toast = useToast(); const confirm = useConfirm();
  return <button className="card-remove" title="Remove (can be restored)" aria-label={`Remove ${r.title}`} onClick={(e) => { e.stopPropagation(); removeReel(r, toast, confirm); }}><I.trash /></button>;
}
/** Watch a reel from the list and decide right there; ← → move to the previous / next reel in the list. */
function QuickPlayer({ r, list, go, onMove, onClose }: { r: any; list: any[]; go: Go; onMove: (id: string) => void; onClose: () => void }) {
  const toast = useToast();
  // the order is fixed when the player opens: approving a reel moves it to another tab, but Next still goes on from here
  const [order] = useState(() => list.map((x) => x.id));
  const at = order.indexOf(r.id);
  const prev = at > 0 ? { id: order[at - 1]! } : null, next = at >= 0 && at < order.length - 1 ? { id: order[at + 1]! } : null;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'TEXTAREA' || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowLeft' && prev) onMove(prev.id); if (e.key === 'ArrowRight' && next) onMove(next.id);
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [prev?.id, next?.id]);
  const caption = reelCaption(r);
  return (
    <Modal title={r.title} wide onClose={onClose}>
      <div className="quick">
        <div className="quick-video"><ReelVideo r={r} autoPlay /></div>
        <div className="stack" style={{ gap: 12, minWidth: 0 }}>
          <div className="row"><Status s={r.status} /><span className="muted">{fmtDate(r.createdAt)}</span>{scoreOf(r) !== null && <span className={`chip ${scoreTone(scoreOf(r)!)}`}>{r.scorecard ? 'Score' : 'Predicted'} {scoreOf(r)} / 5</span>}</div>
          {r.scorecard?.verdict && <div className={`note${r.scorecard.overall < 3.3 ? ' warn' : ''}`} style={{ fontSize: 13 }}>{r.scorecard.verdict}</div>}
          <DecisionButtons r={r} compact onDone={() => { if (next) onMove(next.id); }} />
          <div className="row" style={{ gap: 6 }}>
            <Downloads r={r} />
            {caption && <button className="btn sm" onClick={() => copy(caption, toast, 'Caption copied')}><I.copy /> Copy caption</button>}
          </div>
          <div className="sep" style={{ margin: '2px 0' }} />
          <div className="row between">
            <div className="row" style={{ gap: 6 }}>
              <button className="btn sm" disabled={!prev} onClick={() => prev && onMove(prev.id)}><I.left /> Previous</button>
              <button className="btn sm" disabled={!next} onClick={() => next && onMove(next.id)}>Next <I.right /></button>
              <span className="dim" style={{ fontSize: 12.5 }}>{at + 1} of {order.length}<span className="kbd-hint"> · ← → keys</span>{next ? ' · a decision moves on to the next reel' : ''}</span>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <RemoveButton r={r} sm onRemoved={onClose} />
              <button className="btn sm primary" onClick={() => { onClose(); go(`reel/${r.id}`); }}><I.eye /> Open full details</button>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ================================================================== TOPICS
const CATS = ['Invisible Grill Technology', 'Material Metallurgy & Coastal Climate', 'Child & Pet Safety', 'Avian Health & Pigeon Protection', 'Unobstructed Views & Architectural Living', 'Safety Nets vs Invisible Grills', 'Building Bylaws & Fire Safety', 'Pricing & Quality Standards', 'High-Rise Engineering'];
const HOOKS = ['question', 'number', 'myth', 'stop-scroll', 'story', 'list'];
export function Topics() {
  const { data, reload, error: topicsError } = useApi<any>('/topics');
  const { data: settings } = useApi<any>('/settings');
  const toast = useToast(); const confirm = useConfirm();
  const [q, setQ] = useState(''); const [cat, setCat] = useState('all'); const [edit, setEdit] = useState<any | null>(null);
  const [st, setSt2] = useState('all');
  if (!data) return <Loading error={topicsError} />;
  const stOk = (t: any) => st === 'all' || (st === 'fresh' ? t.status === 'new' || t.status === 'pinned' : t.status === st);
  const list = data.topics.filter((t: any) => stOk(t) && (cat === 'all' || t.category === cat) && (t.title + t.angle).toLowerCase().includes(q.toLowerCase()));
  const TT: [string, string][] = [['all', 'All'], ['fresh', 'Fresh'], ['pinned', 'Pinned (made next)'], ['used', 'Used'], ['off', 'Switched off']];
  const save = async (t: any) => {
    try {
      if (t.id) await api(`/topics/${t.id}`, { method: 'PUT', body: t }); else await api('/topics', { body: t });
      toast(t.id ? 'Topic saved' : 'Topic added'); setEdit(null); reload();
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  const del = async (t: any) => { if (await confirm({ title: 'Delete topic?', text: `“${t.title}” will be removed from the topic bank.`, ok: 'Delete', danger: true })) { await attempt(toast, () => api(`/topics/${t.id}`, { method: 'DELETE' }), 'Topic deleted'); reload(); } };
  const setSt = async (t: any, status: string, msg?: string) => { await attempt(toast, () => api(`/topics/${t.id}`, { method: 'PUT', body: { status } }), msg ?? (status === 'pinned' ? 'Pinned: this topic is made next' : 'Unpinned')); reload(); };
  // ⚡ = make it now, like "Make a reel now" on the Overview: queue it, then start the factory (or say why it waits)
  const makeNow = async (t: any) => {
    try { await api('/queue', { body: { topic: t.id } }); } catch (e) { toast((e as Error).message, 'err'); return; }
    try { await api('/engine/run', { body: {} }); toast(`Making a reel about “${t.title}” now. Follow it on the AI engine page.`); }
    catch (e) { toast(`Queued “${t.title}”. It is made on the next run: ${(e as Error).message}`, 'info'); }
    refreshAll();
  };
  const research = () => attempt(toast, () => api('/research', { body: {} }), `Topic research queued: ${ai()} searches what buyers said in the last 30 days at the next factory run. New topics arrive switched off.`);
  return (
    <>
      <Head title="Topic bank" sub={`${data.topics.length} topics · ${data.topics.filter((t: any) => t.status === 'new' || t.status === 'pinned').length} still fresh. The factory never repeats a topic within ${settings?.variety?.topicCooldownDays ?? 30} days.`}
        right={<div className="row"><button className="btn" title={`${ai()} researches what buyers said online in the last 30 days and drafts new topics (switched off until you switch them on)`} onClick={research}><I.wand /> Find new topics</button><button className="btn primary" onClick={() => setEdit({ title: '', category: CATS[0], angle: '', hook: 'question', facts: [], status: 'new' })}><I.plus /> Add topic</button></div>} />
      <div className="tabs lib-tabs" role="tablist">{TT.map(([k, l]) => <button key={k} role="tab" aria-selected={st === k} className={`tab ${st === k ? 'on' : ''}`} onClick={() => setSt2(k)}>{l} <span className="count">{data.topics.filter((t: any) => k === 'all' || (k === 'fresh' ? t.status === 'new' || t.status === 'pinned' : t.status === k)).length}</span></button>)}</div>
      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <input className="input" type="search" aria-label="Search topics" style={{ maxWidth: 320 }} placeholder="Search topics…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="select" aria-label="Category" style={{ maxWidth: 320 }} value={cat} onChange={(e) => setCat(e.target.value)}><option value="all">All categories</option>{CATS.map((c) => <option key={c}>{c}</option>)}</select>
        </div>
        {(() => {
          // one table per category, each a dropdown; a search or a chosen category shows one flat list instead
          const table = (rows: any[], showCat: boolean) => (
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead><tr><th>Topic</th>{showCat && <th>Category</th>}<th>Hook</th><th>Status</th><th style={{ textAlign: 'right' }} title="⚡ make now · 📌 make next · switch on/off · edit · delete">Actions</th></tr></thead>
                <tbody>{rows.map((t: any) => (
              <tr key={t.id}>
                <td style={{ minWidth: 260 }}><b>{t.title}</b>{t.source?.tool === 'last30days' && <span className="chip acc plain" style={{ marginLeft: 8 }} title={`From research: “${t.source.query}” (${t.source.addedOn})`}>research</span>}<div className="muted" style={{ fontSize: 13, marginTop: 3 }}>{t.angle}</div>
                  {t.source?.evidence?.length > 0 && <div className="dim" style={{ fontSize: 12, marginTop: 4 }}>Why: {t.source.evidence.slice(0, 2).map((e: any, i: number) => <span key={i}>{i > 0 && ' · '}<a href={e.url} target="_blank" rel="noreferrer" title={e.said}>{(() => { try { return new URL(e.url).hostname.replace(/^www\./, ''); } catch { return 'link'; } })()}</a></span>)}</div>}</td>
                {showCat && <td className="muted" style={{ fontSize: 13, minWidth: 140 }}>{t.category}</td>}
                <td><span className="chip plain">{t.hook}</span></td>
                <td><Status s={t.status} />{t.usedOn && <div className="dim" style={{ fontSize: 12, marginTop: 4 }}>used {t.usedOn}</div>}</td>
                <td><div className="row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                  <button className="btn sm" title="Make a reel about this now" aria-label={`Make a reel about “${t.title}” now`} onClick={() => makeNow(t)}><I.bolt /><span className="m-lbl">Make now</span></button>
                  <button className={`btn sm${t.status === 'pinned' ? ' primary' : ''}`} title={t.status === 'pinned' ? 'Unpin' : 'Pin: make this one next'} aria-label={t.status === 'pinned' ? `Unpin “${t.title}”` : `Pin “${t.title}”: make it next`} aria-pressed={t.status === 'pinned'} onClick={() => setSt(t, t.status === 'pinned' ? 'new' : 'pinned')}><I.pin /><span className="m-lbl">{t.status === 'pinned' ? 'Pinned' : 'Pin'}</span></button>
                  <label className="toggle-lbl" title="On: the factory may use this topic"><Toggle on={t.status !== 'off'} label={`Use “${t.title}”`} onChange={(v) => setSt(t, v ? 'new' : 'off', v ? `Switched on: “${t.title}” can be made` : `Switched off: the factory skips “${t.title}”`)} /><span className="m-lbl">{t.status === 'off' ? 'Off' : 'On'}</span></label>
                  <button className="btn sm" title="Edit" aria-label={`Edit “${t.title}”`} onClick={() => setEdit({ ...t })}><I.edit /><span className="m-lbl">Edit</span></button>
                  <button className="btn sm danger" title="Delete" aria-label={`Delete “${t.title}”`} onClick={() => del(t)}><I.trash /></button>
                </div></td>
              </tr>))}</tbody>
              </table>
            </div>);
          if (!list.length) return <Empty title="No topics match" text="Try another word, category or tab." action={q || cat !== 'all' || st !== 'all' ? <button className="btn" onClick={() => { setQ(''); setCat('all'); setSt2('all'); }}>Show all topics</button> : undefined} />;
          if (q || cat !== 'all') return table(list, true);
          const cats = [...CATS, ...new Set(list.map((t: any) => t.category).filter((c: string) => !CATS.includes(c)))] as string[];
          return <div>{cats.map((c) => [c, list.filter((t: any) => t.category === c)] as [string, any[]]).filter(([, rows]) => rows.length).map(([c, rows]) => {
            const pinned = rows.filter((t: any) => t.status === 'pinned').length, fresh = rows.filter((t: any) => t.status === 'new' || t.status === 'pinned').length;
            return <FoldGroup key={c} id={`topics:${c}`} title={c || 'No category'} count={rows.length} extra={<>{pinned > 0 && <span className="chip acc plain">{pinned} pinned</span>}<span className="dim" style={{ fontSize: 12.5 }}>{fresh} fresh</span></>}>{table(rows, false)}</FoldGroup>;
          })}</div>;
        })()}
      </div>
      {edit && (
        <Modal title={edit.id ? 'Edit topic' : 'Add topic'} onClose={() => setEdit(null)} footer={<><button className="btn ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn primary" disabled={!edit.title.trim()} onClick={() => save(edit)}>Save</button></>}>
          <div className="stack" style={{ gap: 14 }}>
            <Field label="Title (what the reel is about)"><input className="input" autoFocus value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} placeholder="e.g. Kabootar se pareshaan?" /></Field>
            <Field label="Angle" hint="One sentence: what should the viewer learn?"><textarea className="textarea" style={{ minHeight: 70 }} value={edit.angle} onChange={(e) => setEdit({ ...edit, angle: e.target.value })} /></Field>
            <div className="grid g2">
              <Field label="Category"><select className="select" value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></Field>
              <Field label="Hook style"><select className="select" value={edit.hook} onChange={(e) => setEdit({ ...edit, hook: e.target.value })}>{HOOKS.map((c) => <option key={c}>{c}</option>)}</select></Field>
            </div>
            <Field label="Status"><select className="select" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>{['new', 'pinned', 'used', 'off'].map((c) => <option key={c}>{c}</option>)}</select></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

// ================================================================== VARIETY
export function Variety() {
  const { data } = useApi<any>('/variety');
  const { data: next, reload: again, error } = useApi<any>('/suggest');
  const toast = useToast();
  if (!data) return <Loading />;
  const block = (title: string, m: Record<string, number>) => {
    const entries = Object.entries(m).sort((a, b) => b[1] - a[1]); const max = Math.max(1, ...entries.map((e) => e[1]));
    return <div className="card"><h3>{title}</h3>{entries.length ? entries.map(([k, v]) => <div key={k} className="bar-row"><span className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{k}</span><div className="meter"><i style={{ width: `${(v / max) * 100}%` }} /></div><b>{v}</b></div>) : <p className="muted">No data yet</p>}</div>;
  };
  const queue = () => next && attempt(toast, () => api('/queue', { body: { topic: next.topic, style: { theme: next.theme, captionStyle: next.captionStyle, transitions: next.transitions, music: next.music, format: next.format, ...(next.style ? { style: next.style } : { fontPair: next.fontPair, look: next.look }) } } }), `Queued: ${next.topicTitle}`);
  return (
    <>
      <Head title="Variety map" sub={`What the last ${data.window} reels used (${data.reels} so far). Long bars = used often, so the factory picks something else next time.`} />
      <div className="card" style={{ marginBottom: 18, borderColor: 'rgba(197, 165, 114,0.35)' }}>
        <h3><I.wand /> Next recipe <small>least-used ingredients, checked against recent reels</small></h3>
        {error && <div className="note warn">{error}</div>}
        {next ? (
          <div className="stack">
            <div style={{ fontSize: 22, fontWeight: 800 }}>{next.topicTitle}</div>
            <div className="muted">{next.angle}</div>
            <div className="row">
              <span className="chip acc plain">Format: {next.format}</span><span className="chip plain">Theme: {next.theme}</span>
              <span className="chip plain">Captions: {next.captionStyle}</span><span className="chip plain">Transitions: {next.transitions.join(' · ')}</span>
              <span className="chip plain">Music: {next.musicTitle}</span>
              {next.style ? <span className="chip acc plain">Style pack: {next.style}</span> : <><span className="chip plain">Fonts: {next.fontPair}</span><span className="chip plain">Look: {next.look}</span></>}
              <span className={`chip ${next.ok ? 'ok' : 'bad'}`}>Overlap {Math.round(next.overlapWithRecent * 100)}%</span>
            </div>
            <div className="row">{next.scenes.map((s: string, i: number) => <span key={i} className="chip plain">{i + 1}. {s}</span>)}</div>
            <div className="row"><button className="btn primary" onClick={queue}><I.bolt /> Queue this reel</button><button className="btn" onClick={again}><I.refresh /> Shuffle</button></div>
          </div>
        ) : !error && <div className="row"><Spinner /> <span className="muted">Picking…</span></div>}
      </div>
      {data.reels < 3 && <div className="note" style={{ marginBottom: 18 }}>Only {data.reels} reel so far. The bars become useful after a week of runs.</div>}
      <div className="grid g3">{block('Scene templates', data.plates)}{block('Themes', data.themes)}{block('Caption styles', data.captions ?? {})}{block('Transitions', data.transitions ?? {})}{block('Formats', data.formats)}{block('Hooks', data.hooks)}{block('Music', data.music)}{block('Topic categories', data.categories)}{block('Style packs', data.styles ?? {})}{block('Font pairs', data.fonts ?? {})}{block('Looks', data.looks ?? {})}{block('Sound effects (reels using each)', data.sounds ?? {})}</div>
    </>
  );
}

// ================================================================== TEMPLATES + LOOKS
export function Templates() {
  const { data } = useApi<any[]>('/templates');
  const { data: looks } = useApi<any>('/looks');
  const [tab, setTab] = useState<'scenes' | 'looks'>('scenes');
  const [big, setBig] = useState<{ src: string; title: string } | null>(null);
  if (!data) return <Loading />;
  return (
    <>
      <Head title="Templates & looks" sub={`${data.length} scene templates, ${looks?.themes.length ?? 0} themes, ${looks?.captions.length ?? 0} caption styles, ${looks?.transitions.length ?? 0} transitions, ${looks?.music.length ?? 0} music tracks: mixed differently for every reel.`}
        right={<div className="row"><button className={`btn sm ${tab === 'scenes' ? 'primary' : ''}`} onClick={() => setTab('scenes')}><I.layers /> Scenes</button><button className={`btn sm ${tab === 'looks' ? 'primary' : ''}`} onClick={() => setTab('looks')}><I.wand /> Looks</button></div>} />
      {tab === 'scenes' ? (
        <div className="reel-grid">{data.map((t, i) => (
          <div key={t.id} className="card reel-card" onClick={() => setBig({ src: t.preview, title: t.name })}>
            <div className="phone"><img src={media(t.preview)} alt={t.name} loading="lazy" /><div className="over"><span className="chip acc plain">{String(i + 1).padStart(2, '0')}</span></div></div>
            <div className="t">{t.name} <span className="mono dim" style={{ fontWeight: 400 }}>tg-{t.id}</span></div>
            <div className="d" style={{ lineHeight: 1.5 }}>{t.use}</div>
          </div>))}</div>
      ) : looks && (
        <div className="stack" style={{ gap: 18 }}>
          <div className="card">
            <h3><I.wand /> Themes <small>each shown with a different caption style</small></h3>
            <div className="reel-grid">{looks.themes.map((t: any) => (
              <div key={t.id} className="reel-card" style={{ padding: 0 }} onClick={() => setBig({ src: t.preview, title: t.name })}>
                <div className="phone"><img src={media(t.preview)} alt={t.name} loading="lazy" /></div>
                <div className="t row">{t.name}<span className="row" style={{ gap: 4 }}>{t.colors.map((c: string) => <i key={c} style={{ width: 14, height: 14, borderRadius: 4, background: c, border: '1px solid rgba(255,255,255,0.25)' }} />)}</span></div>
                <div className="d">captions: {t.caption}</div>
              </div>))}</div>
          </div>
          <div className="grid g3">
            <div className="card"><h3>Caption styles</h3><div className="stack">{looks.captions.map((c: any) => <div key={c.id}><b>{c.name}</b> <span className="mono dim">{c.id}</span><div className="muted" style={{ fontSize: 13 }}>{c.use}</div></div>)}</div></div>
            <div className="card"><h3>Transitions</h3><div className="stack">{looks.transitions.map((c: any) => <div key={c.id} className="row between"><b>{c.id}</b><span className="muted" style={{ fontSize: 13 }}>{c.use}</span></div>)}</div></div>
            <div className="card"><h3>Music (licensed)</h3><div className="stack">{looks.music.map((m: any) => (
              <div key={m.id}><div className="row between"><b>{m.title}</b><span className="dim mono">{m.mood.slice(0, 2).join(' · ')}</span></div>
                <audio controls preload="none" src={media(m.file)} style={{ width: '100%', height: 32, marginTop: 4 }} /></div>))}</div></div>
          </div>
        </div>
      )}
      {big && <Modal title={big.title} wide onClose={() => setBig(null)}><img src={media(big.src)} alt={big.title} style={{ width: '100%', maxHeight: '75vh', objectFit: 'contain', borderRadius: 14 }} /></Modal>}
    </>
  );
}

// ================================================================== STYLE CLONE
export function StyleClone() {
  const { data, reload } = useApi<any[]>('/styles', 20000);
  const toast = useToast(); const confirm = useConfirm();
  const [name, setName] = useState(''); const [busy, setBusy] = useState(false);
  const upload = async (f: File) => {
    const fd = new FormData(); fd.append('file', f); fd.append('name', name);
    setBusy(true);
    try { await api('/styles', { form: fd }); toast('Reference added. The factory will study it.'); setName(''); reload(); } catch (e) { toast((e as Error).message, 'err'); }
    setBusy(false);
  };
  const del = async (s: any) => { if (await confirm({ title: 'Remove style?', text: `“${s.name}” and its reference video will be deleted.`, ok: 'Remove', danger: true })) { await attempt(toast, () => api(`/styles/${s.id}`, { method: 'DELETE' }), 'Style removed'); reload(); } };
  return (
    <>
      <Head title="Style Clone" sub="Give a reference reel. The factory learns its colours, fonts, captions, motion, effects and pacing, and saves them as a style pack." />
      <div className="grid g3">
        <div className="card">
          <h3><I.upload /> Add a reference reel</h3>
          <div className="stack" style={{ gap: 14 }}>
            <Field label="Name this style (optional)"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Neon tech explainer" /></Field>
            <DropZone accept="video/*,.mp4,.mov,.webm" label={busy ? 'Uploading…' : 'Choose an MP4 / MOV (or drop it here)'} onFile={upload} />
            <div className="note">Only the <b>style</b> is copied: look, fonts, captions, pacing and its <b>sound pattern</b> (tempo, energy, which sound effects land where, beat cutting). Their footage, music, sound files, logo and words are never reused.</div>
          </div>
        </div>
        <div className="card span2">
          <h3><I.wand /> Style packs <small>{data?.length ?? 0}</small></h3>
          <div className="note" style={{ marginBottom: 14 }}>How it works: the factory measures the reel (cuts, pacing, colours, motion, tempo), {ai()} studies its frames (fonts, captions, effects) and writes a style pack, then renders preview stills of the style on one of your reels.</div>
          {data?.length ? <div className="stack" style={{ gap: 16 }}>{data.map((s) => <StyleCard key={s.id} s={s} onDelete={() => del(s)} />)}</div>
            : <Empty icon={<I.wand />} title="No style packs yet" text="Drop a reel you love on the left." />}
        </div>
      </div>
    </>
  );
}

const STYLE_STEP: Record<string, string> = {
  queued: 'Waiting in the queue: the factory will measure it on its next run.',
  analysing: 'Measuring cuts, colours, motion and tempo…',
  get 'needs-claude'() { return `Measured. ${ai()} is studying the frames and writing the style pack.`; },
  ready: '',
  failed: 'Something went wrong: see the error below.',
};
function StyleCard({ s, onDelete }: { s: any; onDelete: () => void }) {
  const toast = useToast();
  const [big, setBig] = useState<string | null>(null);
  const use = () => attempt(toast, () => api('/queue', { body: { style: { style: s.id } } }), `Next reel will use “${s.name}”`);
  // a pack shows one line until opened; one still being made (or failed) starts open
  const fk = `fold:style:${s.id}`;
  const [open, setOpen] = useState(() => { try { const v = localStorage.getItem(fk); if (v) return v === 'open'; } catch { /* private mode */ } return ['queued', 'analysing', 'needs-claude', 'failed'].includes(s.status); });
  const flip = () => { setOpen(!open); try { localStorage.setItem(fk, open ? 'closed' : 'open'); } catch { /* private mode */ } };
  return (
    <div className="card" style={{ padding: 16, background: 'rgba(0,0,0,0.18)' }}>
      <div className="row between">
        <div className="style-head" role="button" tabIndex={0} aria-expanded={open} onClick={flip} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } }}><span className={`fold-chev${open ? ' open' : ''}`} aria-hidden /><div style={{ minWidth: 0 }}><b style={{ fontSize: 17 }}>{s.name}</b><div className="muted" style={{ fontSize: 13 }}>{fmtDate(s.createdAt)}{s.pacing && ` · ${s.pacing}`}{s.motion && ` · ${s.motion} motion`}</div></div></div>
        <div className="row">{s.status === 'ready' && !open && <button className="btn primary sm" onClick={use} title="The next reel uses this style"><I.bolt /> Use</button>}{s.status === 'ready' ? <span className="chip ok">Ready</span> : s.status === 'needs-claude' ? <span className="chip info">{ai()} is studying it</span> : <Status s={s.status} />}
          {s.file && <a className="btn sm" href={media(s.file)} target="_blank" rel="noreferrer" title="Watch the reference" aria-label={`Watch the reference reel of ${s.name}`}><I.play /></a>}
          <button className="btn sm danger" onClick={onDelete} title="Remove" aria-label={`Remove the style ${s.name}`}><I.trash /></button></div>
      </div>
      {open && <>
      {STYLE_STEP[s.status] && <p className="muted" style={{ margin: '10px 0 0', fontSize: 13.5 }}>{STYLE_STEP[s.status]}</p>}
      {s.error && <div className="note warn" style={{ marginTop: 10 }}>{s.error}</div>}
      {s.summary && <p style={{ margin: '10px 0 0', lineHeight: 1.55, fontSize: 14 }}>{s.summary}</p>}
      {s.sound && <div className="sound-line"><I.mic /><span><b>Sound copied as rules:</b> {s.sound}. New reels with this style get the closest-tempo music from your library, the same kind of sound on the same share of cuts, the same accents and, if it cuts on the beat, music lined up with the cuts. Its own audio is never used.</span></div>}
      {s.palette?.length > 0 && <div className="row" style={{ marginTop: 10, gap: 6 }}>{s.palette.map((c: string) => <i key={c} title={c} style={{ width: 26, height: 26, borderRadius: 8, background: c, border: '1px solid rgba(255,255,255,0.2)' }} />)}</div>}
      {s.previews?.length > 0 && <><div className="muted" style={{ fontSize: 12, margin: '12px 0 6px' }}>Preview on reel {s.previewReel}</div>
        <div className="stills">{s.previews.map((p: string) => <img key={p} src={media(p)} alt="" onClick={() => setBig(p)} />)}</div></>}
      {s.sheets?.length > 0 && !s.previews?.length && <div className="stills" style={{ marginTop: 12 }}>{s.sheets.slice(0, 3).map((p: string) => <img key={p} src={media(p)} alt="" style={{ aspectRatio: 'auto' }} onClick={() => setBig(p)} />)}</div>}
      {s.status === 'ready' && <div className="row" style={{ marginTop: 12 }}><button className="btn primary sm" onClick={use}><I.bolt /> Use for next reel</button></div>}
      </>}
      {big && <Modal title={s.name} wide onClose={() => setBig(null)}><img src={media(big)} alt="" style={{ width: '100%', maxHeight: '75vh', objectFit: 'contain', borderRadius: 14 }} /></Modal>}
    </div>
  );
}

// ================================================================== BRAND FACTS
export function Facts() {
  const { data, reload } = useApi<any>('/facts');
  const toast = useToast();
  const [text, setText] = useState(''); const [err, setErr] = useState('');
  useEffect(() => { if (data) setText(JSON.stringify(data, null, 2)); }, [data]);
  if (!data) return <Loading />;
  const save = async () => {
    let v: any; try { v = JSON.parse(text); } catch (e) { setErr(`Not valid JSON: ${(e as Error).message}`); return; }
    setErr('');
    try { await api('/facts', { method: 'PUT', body: v }); toast('Brand facts saved'); reload(); } catch (e) { toast((e as Error).message, 'err'); }
  };
  const c = data.company ?? {}, p = data.product ?? {};
  return (
    <>
      <Head title="Brand facts" sub="The only facts a reel is allowed to say. Change them here when the website changes." right={<button className="btn primary" onClick={save}><I.check /> Save</button>} />
      <div className="grid g3">
        <div className="card">
          <h3><I.shield /> At a glance</h3>
          <div className="stack" style={{ gap: 8 }}>
            <Line k="Phone" v={c.phone} /><Line k="Instagram" v={c.instagram} /><Line k="Website" v={c.website} />
            <Line k="Material" v="SS 316" /><Line k="Cable" v={`${p.cableDiameterMm} mm · ${p.cableConstruction?.split(' ')[0]}`} />
            <Line k="Load" v={`${p.breakingLoadKgfPerLine} kgf / line`} /><Line k="Warranty" v={`${p.warrantyYears} years`} /><Line k="Rate" v={`₹${data.pricing?.ratePerSqFtInr} / sq ft`} />
          </div>
          <div className="sep" />
          <h3>Rules</h3>
          <ul className="muted" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6, fontSize: 13.5 }}>{(data.rules ?? []).map((r: string, i: number) => <li key={i}>{r}</li>)}</ul>
        </div>
        <div className="card span2">
          <h3><I.edit /> Edit (JSON)</h3>
          <textarea className="textarea mono" style={{ minHeight: 560 }} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
          {err && <div className="note warn" style={{ marginTop: 10 }}>{err}</div>}
        </div>
      </div>
    </>
  );
}

// ================================================================== AUTOMATION
function Reports() {
  const { data } = useApi<any[]>('/reports', 60000);
  const [open, setOpen] = useState(0);
  if (!data?.length) return <div className="card" style={{ marginBottom: 18 }}><h3><I.inbox /> Run reports</h3><p className="muted" style={{ margin: 0 }}>No automatic runs yet. After each run {ai()} writes a short report here: what it made, what waits for you.</p></div>;
  return (
    <div className="card" style={{ marginBottom: 18 }}>
      <h3><I.inbox /> Run reports <small>{data.length}</small></h3>
      <div className="row date-strip" style={{ marginBottom: 10 }}>{data.map((r, i) => <button key={r.date} className={`btn sm ${i === open ? 'primary' : ''}`} aria-pressed={i === open} onClick={() => setOpen(i)}>{r.date}</button>)}</div>
      <div className="script" style={{ maxHeight: 280 }}>{data[open]?.text}</div>
    </div>
  );
}

export function Automation() {
  const { data, reload } = useApi<any>('/settings');
  const { data: queue, reload: rq } = useApi<any[]>('/queue', 15000);
  const { data: runs } = useApi<any[]>('/runs', 30000);
  const toast = useToast(); const confirm = useConfirm();
  const [s, setS] = useState<any>(null);
  useEffect(() => { if (data) setS(structuredClone(data)); }, [data]);
  if (!s) return <Loading />;
  const set = (path: string, v: any) => { const n = structuredClone(s); const ks = path.split('.'); let o = n; ks.slice(0, -1).forEach((k) => (o = o[k] ??= {})); o[ks.at(-1)!] = v; setS(n); };
  const save = async () => { if (await attempt(toast, () => api('/settings', { method: 'PUT', body: changes(data, s) ?? {} }), 'Settings saved')) reload(); };
  const dirty = JSON.stringify(s) !== JSON.stringify(data);
  const discard = () => setS(structuredClone(data));
  const delJob = async (f: string) => { if (await confirm({ title: 'Remove from queue?', text: 'This job will not run.', ok: 'Remove', danger: true })) { await attempt(toast, () => api(`/queue/${f}`, { method: 'DELETE' }), 'Removed from the queue'); rq(); } };
  return (
    <>
      <Head title="Automation" sub="When and how the factory makes reels." right={<button className="btn primary" disabled={!dirty} onClick={save}><I.check /> Save settings</button>} />
      <div className={`note ${s.automation.enabled ? '' : 'warn'}`} style={{ marginBottom: 18, lineHeight: 1.6 }}>
        {s.automation.enabled ? <><b>Automation is ON.</b> </> : <><b>Automation is paused.</b> Turn it on below and press Save. </>}
        {s.automation.runner === 'dashboard'
          ? <>The <b>dashboard</b> runs the factory every day at <b>{s.automation.runTime}</b> (main run: finishes waiting reels and writes the next reel's script on its day) and 12 hours later (picks up voices and change requests). The dashboard must be running. Change who runs it on the <a href="#/engine">AI engine</a> page.</>
          : <>The <b>Claude desktop app</b> runs the factory every day at <b>{s.automation.runTime}</b> (main run: finishes waiting reels and writes the next reel's script on its day) and 12 hours later (picks up voices and change requests you sent during the day). Your laptop must be on and the Claude desktop app open; a missed run happens when the app is next opened. Changing the run time? Tell Claude so it can move the app's schedule too.</>}
      </div>
      <Reports />
      <div className="grid g3">
        <div className="card">
          <h3><I.clock /> Schedule</h3>
          <div className="stack" style={{ gap: 14 }}>
            <div className="row between"><span>Automation on</span><Toggle on={!!s.automation.enabled} onChange={(v) => set('automation.enabled', v)} label="Automation on" /></div>
            <Field label="Run time (laptop must be on)"><input className="input" type="time" value={s.automation.runTime} onChange={(e) => set('automation.runTime', e.target.value)} /></Field>
            <Field label="How often" hint="Each reel uses about 900 ElevenLabs credits for the voice (see the credits on the Overview)."><select className="select" value={s.automation.frequency} onChange={(e) => set('automation.frequency', e.target.value)}>
              <option value="daily">Every day</option><option value="every-2-days">Every 2nd day</option><option value="every-3-days">Every 3rd day</option><option value="weekly">Once a week</option></select></Field>
            <div className="row between"><span>Keep the laptop awake for the factory <span className="dim" style={{ fontSize: 12 }}>(while the dashboard runs the schedule)</span></span><Toggle on={s.engine?.keepAwake !== false} onChange={(v) => set('engine.keepAwake', v)} label="Keep awake" /></div>
            <StartWithWindows />
            <Field label="Render quality" hint="Final ≈ 80 min (smooth motion blur). Draft ≈ 15 min."><select className="select" value={s.automation.quality} onChange={(e) => set('automation.quality', e.target.value)}><option value="final">Final</option><option value="draft">Draft</option></select></Field>
          </div>
        </div>
        <div className="card">
          <h3><I.mic /> Voice</h3>
          <div className="stack" style={{ gap: 14 }}>
            <Field label="Voice mode" hint="Automatic: the factory makes the voice itself with this voice (paid ElevenLabs plan). Manual: you record it on the website and upload it."><select className="select" value={s.voice.mode} onChange={(e) => set('voice.mode', e.target.value)}>
              <option value="manual-website">I record on the ElevenLabs website (Raju)</option><option value="api">Automatic through the API</option></select></Field>
            <Field label="Languages" hint="The factory alternates between the languages that are on. Each needs at least one voice with that language in the voice library below (Gujarati voices use the eleven_v4 model).">
              <div className="row" style={{ gap: 18 }}>{(['hinglish', 'gujarati'] as const).map((l) => {
                const on: string[] = s.languages?.enabled ?? ['hinglish'];
                return <label key={l} className="row" style={{ gap: 8 }}><Toggle on={on.includes(l)} label={`Make ${l} reels`} onChange={(v) => { const next = v ? [...new Set([...on, l])] : on.filter((x) => x !== l); set('languages', { ...(s.languages ?? {}), enabled: next.length ? next : ['hinglish'] }); }} />{l === 'hinglish' ? 'Hinglish' : 'Gujarati'}</label>;
              })}</div></Field>
            <Field label="Which voice each reel uses" hint="Rotate: a different voice from your library each time. AI picks: the AI that runs the factory chooses the voice that suits the topic. Always the default: one voice."><select className="select" value={s.voice.pick ?? 'rotate'} onChange={(e) => set('voice.pick', e.target.value)}>
              <option value="rotate">Rotate through my voices</option><option value="match">{ai()} picks the best voice per topic</option><option value="fixed">Always the default voice</option></select></Field>
            <Field label="Expressiveness" hint="Expressive = most emotion and reaction to the tags (sometimes surprising). Natural = human and balanced. Steady = calm, very consistent."><select className="select" value={s.voice.stability ?? 'natural'} onChange={(e) => set('voice.stability', e.target.value)}>
              <option value="creative">Expressive (most emotion)</option><option value="natural">Natural (recommended)</option><option value="robust">Steady</option></select></Field>
            <Field label="Skip a run when credits are below"><input className="input" type="number" min={0} value={s.voice.minCreditsToRun} onChange={(e) => set('voice.minCreditsToRun', Number(e.target.value))} /></Field>
          </div>
        </div>
        <div className="card">
          <h3><I.shield /> Logo on every reel</h3>
          {(() => { const L = { enabled: true, file: 'factory/brand/logo.png', corner: 'top-right', height: 150, backdrop: true, hideOnOutro: true, ...(s.logo ?? {}) }; const setL = (k: string, v: any) => set('logo', { ...L, [k]: v }); return (
          <div className="stack" style={{ gap: 14 }}>
            <div className="row" style={{ gap: 14, flexWrap: 'nowrap' }}>
              <div className="logo-prev" style={{ justifyContent: L.corner === 'top-left' ? 'flex-start' : 'flex-end' }}>
                <div className={L.backdrop ? 'badge-prev' : ''} style={{ opacity: L.enabled ? 1 : 0.3 }}><img src={media(L.file)} alt="logo" style={{ height: Math.round(L.height / 5) }} /></div>
              </div>
              <div className="row between" style={{ flex: 1 }}><span>Show logo</span><Toggle on={!!L.enabled} onChange={(v) => setL('enabled', v)} label="Show logo" /></div>
            </div>
            <Field label="Corner"><select className="select" value={L.corner} onChange={(e) => setL('corner', e.target.value)}><option value="top-right">Top right</option><option value="top-left">Top left</option></select></Field>
            <Field label="Size" hint="Height in pixels on the 1080 × 1920 reel. 150 is clear but small."><input className="input" type="number" min={80} max={300} step={10} value={L.height} onChange={(e) => setL('height', Number(e.target.value))} /></Field>
            <div className="row between"><span>Dark badge behind it</span><Toggle on={!!L.backdrop} onChange={(v) => setL('backdrop', v)} label="Dark badge" /></div>
            <div className="row between"><span>Hide on the last screen</span><Toggle on={!!L.hideOnOutro} onChange={(v) => setL('hideOnOutro', v)} label="Hide on outro" /></div>
            <p className="dim" style={{ margin: 0, fontSize: 12.5 }}>Added when a reel is exported. Logo file: <span className="mono">{L.file}</span></p>
          </div>); })()}
        </div>
        <div className="card">
          <h3><I.chart /> Variety & sound</h3>
          <div className="stack" style={{ gap: 14 }}>
            <Field label="Don't repeat a topic for (days)"><input className="input" type="number" min={1} value={s.variety.topicCooldownDays} onChange={(e) => set('variety.topicCooldownDays', Number(e.target.value))} /></Field>
            <Field label="Max overlap with recent reels" hint="0.5 = a new reel may share at most half its ingredients."><input className="input" type="number" step={0.05} min={0.1} max={1} value={s.variety.maxOverlapWithRecent} onChange={(e) => set('variety.maxOverlapWithRecent', Number(e.target.value))} /></Field>
            <Field label="Music level (dB)" hint="-21 = clearly under the voice."><input className="input" type="number" value={s.audio.musicDb} onChange={(e) => set('audio.musicDb', Number(e.target.value))} /></Field>
            {(() => { const D = { voicePolish: true, ambience: true, subs: true, swells: true, musicDrop: true, stereo: true, foley: true, minPerTen: 4, ...(s.audio.design ?? {}) }; const setD = (k: string, v: any) => set('audio.design', { ...D, [k]: v }); return <>
              <div className="dim" style={{ fontSize: 12.5, marginTop: 4 }}>Sound design (like a real editor's mix)</div>
              {([['voicePolish', 'Voice sounds recorded on a good mic'], ['ambience', 'Quiet ambience under the whole reel'], ['swells', 'Swell into the big moments'], ['subs', 'Sub-bass boom on the big moments'], ['musicDrop', 'Music drops before the main reveal'], ['stereo', 'Whooshes move left ↔ right'], ['foley', 'Real metal / tool sounds on matching words']] as const).map(([k, l]) => <div key={k} className="row between"><span>{l}</span><Toggle on={D[k] !== false} onChange={(v) => setD(k, v)} label={l} /></div>)}
              <Field label="At least this many sounds per 10 s" hint="Accents are added on the script's key words when a reel is too quiet. 4 is lively; 0 turns it off."><input className="input" type="number" min={0} max={8} value={D.minPerTen} onChange={(e) => setD('minPerTen', Number(e.target.value))} /></Field>
            </>; })()}
            <Field label="Posting"><select className="select" value={s.posting.mode} onChange={(e) => set('posting.mode', e.target.value)}><option value="manual">Manual (I upload)</option><option value="auto" disabled>Automatic (later)</option></select></Field>
          </div>
        </div>
        <VoiceLibrary s={s} set={set} />
        <div className="card span2">
          <h3><I.list /> Factory to-do list <small>{queue?.length ?? 0} waiting · finished jobs leave this list</small></h3>
          {queue?.length ? <div className="stack">{queue.map((q) => <div key={q.file} className="row between"><span>{q.reel ? <a href={`#/reel/${q.reel}`}><b>{jobLabel(q)}</b></a> : <b>{jobLabel(q)}</b>} <span className="muted">· asked {fmtDate(q.requestedAt)}</span>{q.note && <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>“{q.note.length > 160 ? q.note.slice(0, 160) + '…' : q.note}”</div>}</span><div className="row"><Status s={q.status} /><button className="btn sm danger" onClick={() => delJob(q.file)}><I.trash /></button></div></div>)}</div> : <p className="muted" style={{ margin: 0 }}>Nothing waiting: the factory has done everything you asked.</p>}
        </div>
        <div className="card">
          <h3><I.refresh /> Reel steps history <small>per reel</small></h3>
          <p className="dim" style={{ margin: '0 0 10px', fontSize: 12.5 }}>Each time a reel moved through its steps. The AI's own runs (with live activity) are on the <a href="#/engine">AI engine</a> page.</p>
          {runs?.length ? <div className="stack">{runs.slice(0, 12).map((r) => <div key={r.file} className="row between"><span>{r.reel ?? r.file} <span className="dim" style={{ fontSize: 12 }}>{fmtDate(r.startedAt)}</span></span><Status s={r.status} /></div>)}</div> : <p className="muted" style={{ margin: 0 }}>No runs yet.</p>}
        </div>
      </div>
      {dirty && <div className="savebar" role="region" aria-label="Unsaved changes">
        <span><b>Unsaved changes.</b> They take effect once you save.</span>
        <div className="row" style={{ gap: 8 }}><button className="btn ghost" onClick={discard}>Discard</button><button className="btn primary" onClick={save}><I.check /> Save settings</button></div>
      </div>}
    </>
  );
}

/** The ElevenLabs voices the factory can use: add by ID or from the account, preview, switch on/off, pick the default. */
const TONES = ['narrator', 'friendly', 'energetic', 'calm', 'storyteller', 'expert'];
function VoiceLibrary({ s, set }: { s: any; set: (p: string, v: any) => void }) {
  const toast = useToast();
  const voices: any[] = Array.isArray(s.voice.voices) && s.voice.voices.length ? s.voice.voices : s.voice.voiceId ? [{ id: s.voice.voiceId, name: s.voice.voiceName || 'Default voice', enabled: true }] : [];
  const save = (v: any[]) => set('voice.voices', v);
  const patch = (id: string, k: string, val: any) => save(voices.map((x) => (x.id === id ? { ...x, [k]: val } : x)));
  const [newId, setNewId] = useState(''); const [busy, setBusy] = useState(false);
  const [browse, setBrowse] = useState<any[] | null>(null);
  const [playing, setPlaying] = useState<HTMLAudioElement | null>(null);
  useEffect(() => () => { playing?.pause(); }, [playing]);
  const play = (url?: string) => { playing?.pause(); if (!url) { toast('No preview for this voice', 'err'); return; } const a = new Audio(url); a.play().catch(() => toast('Could not play the preview', 'err')); setPlaying(a); };
  const add = (v: any) => {
    if (voices.some((x) => x.id === v.id)) { toast(`${v.name} is already in the list`, 'err'); return; }
    const g = String(v.labels?.gender ?? '').toLowerCase();
    save([...voices, { id: v.id, name: v.name, enabled: true, preview: v.preview ?? undefined, gender: g === 'male' || g === 'female' ? g : undefined, tone: 'narrator', notes: [v.labels?.accent, v.labels?.description, v.labels?.use_case].filter(Boolean).join(' · ') || undefined }]);
    toast(`${v.name} added. Press Save settings.`);
  };
  const lookup = async () => {
    const id = newId.trim(); if (!id) return;
    setBusy(true);
    try { const r = await api<any>(`/eleven/voice/${encodeURIComponent(id)}`); if (!r.ok) toast(r.error, 'err'); else { add(r.voice); setNewId(''); } } catch (e) { toast((e as Error).message, 'err'); }
    setBusy(false);
  };
  const openBrowse = async () => { setBusy(true); try { const r = await api<any>('/eleven/voices'); if (!r.ok) toast(r.error, 'err'); else setBrowse(r.voices); } catch (e) { toast((e as Error).message, 'err'); } setBusy(false); };
  // the default voice's preview, fetched once (older settings have no preview link)
  const [previews, setPreviews] = useState<Record<string, string>>({});
  useEffect(() => {
    const miss = voices.find((v) => !v.preview && !previews[v.id]);
    if (!miss) return;
    api<any>(`/eleven/voice/${encodeURIComponent(miss.id)}`).then((r) => { if (r.ok && r.voice.preview) setPreviews((p) => ({ ...p, [miss.id]: r.voice.preview })); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voices.map((v) => v.id).join()]);
  return (
    <div className="card span3">
      <h3><I.mic /> Voice library <small>{voices.filter((x) => x.enabled !== false).length} on · the factory uses them in turn</small></h3>
      <p className="dim" style={{ margin: '0 0 12px', fontSize: 12.5 }}>A voice must be in <b>My Voices</b> of your ElevenLabs account (Voice Library → Add to my voices). Tone tells the AI how to write for it. Checking and previewing voices is free. Press <b>Save settings</b> after changes.</p>
      <div style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead><tr><th></th><th>Name</th><th>Language</th><th>Tone</th><th>Gender</th><th>Voice ID</th><th>Default</th><th>On</th><th></th></tr></thead>
          <tbody>{voices.map((v) => (
            <tr key={v.id}>
              <td><button className="btn sm" title="Preview" aria-label={`Play a sample of ${v.name}`} onClick={() => play(v.preview ?? previews[v.id])}><I.play /><span className="m-lbl">Play sample</span></button></td>
              <td data-label="Name"><input className="input" aria-label="Voice name" style={{ minWidth: 150 }} value={v.name} onChange={(e) => patch(v.id, 'name', e.target.value)} />{v.notes && <div className="dim" style={{ fontSize: 12.5, marginTop: 3 }}>{v.notes}</div>}</td>
              <td data-label="Language"><select className="select" aria-label="Language" style={{ minWidth: 120 }} value={v.language ?? 'hinglish'} title="The language this voice speaks; Gujarati voices use the eleven_v4 model" onChange={(e) => save(voices.map((x) => (x.id === v.id ? { ...x, language: e.target.value, model: e.target.value === 'gujarati' ? 'eleven_v4' : undefined } : x)))}><option value="hinglish">Hinglish</option><option value="gujarati">Gujarati</option></select></td>
              <td data-label="Tone"><select className="select" aria-label="Tone" style={{ minWidth: 130 }} value={v.tone ?? 'narrator'} onChange={(e) => patch(v.id, 'tone', e.target.value)}>{TONES.map((t) => <option key={t} value={t}>{t}</option>)}</select></td>
              <td data-label="Gender"><select className="select" aria-label="Gender" style={{ minWidth: 100 }} value={v.gender ?? ''} onChange={(e) => patch(v.id, 'gender', e.target.value || undefined)}><option value="">—</option><option value="male">male</option><option value="female">female</option></select></td>
              <td data-label="Voice ID" className="mono dim" style={{ fontSize: 12, wordBreak: 'break-all' }}>{v.id}</td>
              <td data-label="Default"><input type="radio" name="default-voice" aria-label={`Make ${v.name} the default voice`} checked={s.voice.voiceId === v.id} onChange={() => { set('voice', { ...s.voice, voices, voiceId: v.id, voiceName: v.name }); }} /></td>
              <td data-label="On"><Toggle on={v.enabled !== false} onChange={(on) => patch(v.id, 'enabled', on)} label={`Use ${v.name}`} /></td>
              <td><button className="btn sm danger" disabled={voices.length < 2} title={voices.length < 2 ? 'The library needs at least one voice' : 'Remove'} aria-label={`Remove ${v.name}`} onClick={() => save(voices.filter((x) => x.id !== v.id))}><I.trash /></button></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="row" style={{ marginTop: 12, flexWrap: 'wrap', gap: 8 }}>
        <input className="input mono" aria-label="ElevenLabs voice ID" style={{ maxWidth: 300 }} placeholder="Paste a voice ID" value={newId} onChange={(e) => setNewId(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') lookup(); }} />
        <button className="btn" disabled={busy || !newId.trim()} onClick={lookup}>{busy ? <Spinner /> : <I.plus />} Add voice</button>
        <button className="btn" disabled={busy} onClick={openBrowse}><I.list /> Choose from my ElevenLabs voices</button>
      </div>
      {browse && <Modal title="My ElevenLabs voices" wide onClose={() => { playing?.pause(); setBrowse(null); }}>
        <div className="stack" style={{ gap: 6 }}>{browse.map((v) => (
          <div key={v.id} className="row between" style={{ padding: '8px 4px', borderBottom: '1px solid var(--line)' }}>
            <span><b>{v.name}</b> <span className="dim" style={{ fontSize: 12 }}>{v.category}{v.labels?.gender ? ` · ${v.labels.gender}` : ''}{v.labels?.accent ? ` · ${v.labels.accent}` : ''}{v.labels?.use_case ? ` · ${v.labels.use_case}` : ''}</span></span>
            <span className="row" style={{ gap: 6 }}><button className="btn sm" onClick={() => play(v.preview)}><I.play /></button><button className="btn sm primary" disabled={voices.some((x) => x.id === v.id)} onClick={() => add(v)}>{voices.some((x) => x.id === v.id) ? 'Added' : 'Add'}</button></span>
          </div>
        ))}{!browse.length && <p className="muted">No voices in your account yet.</p>}</div>
      </Modal>}
    </div>
  );
}

/** Start the dashboard when Windows starts (a small script in the Startup folder; switch off to remove it). */
function StartWithWindows() {
  const { data, reload } = useApi<any>('/startup');
  const toast = useToast();
  if (!data?.supported) return null;
  return <div className="row between"><span>Start the dashboard with Windows</span><Toggle on={!!data.on} label="Start with Windows" onChange={async (v) => { await attempt(toast, () => api('/startup', { body: { on: v } }), v ? 'The dashboard now starts with Windows' : 'Removed from Windows start-up'); reload(); }} /></div>;
}

// ================================================================== API KEYS
const SUGGEST = [
  { name: 'ANTHROPIC_API_KEY', label: 'Claude API key (Anthropic)' },
  { name: 'INSTAGRAM_ACCESS_TOKEN', label: 'Instagram access token' },
  { name: 'INSTAGRAM_BUSINESS_ID', label: 'Instagram account ID' },
  { name: 'ELEVENLABS_API_KEY', label: 'ElevenLabs API key' },
  { name: 'ELEVENLABS_VOICE_ID', label: 'ElevenLabs voice ID' },
  { name: 'ELEVENLABS_MODEL_ID', label: 'ElevenLabs model' },
  { name: 'DATABASE_URL', label: 'Database address (PostgreSQL on a VPS, optional)' },
  { name: 'PEXELS_API_KEY', label: 'Pexels (free stock photos)' },
  { name: 'PIXABAY_API_KEY', label: 'Pixabay (free music / photos)' },
  { name: 'FREESOUND_API_KEY', label: 'Freesound (sound effects)' },
];
export function Keys() {
  const { data, reload } = useApi<any[]>('/keys');
  const toast = useToast(); const confirm = useConfirm();
  const [form, setForm] = useState<null | { mode: 'add' | 'edit'; name: string; value: string }>(null);
  const [show, setShow] = useState(false);
  const [test, setTest] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState('');
  if (!data) return <Loading />;
  const save = async () => {
    if (!form) return;
    setBusy('save');
    try {
      await api('/keys', { method: form.mode === 'add' ? 'POST' : 'PUT', body: { name: form.name, value: form.value } });
      toast(form.mode === 'add' ? `${form.name} added` : `${form.name} updated`); setForm(null); setShow(false); reload();
      if (form.name === 'ELEVENLABS_API_KEY') runTest('ELEVENLABS_API_KEY');
    } catch (e) { toast((e as Error).message, 'err'); }
    setBusy('');
  };
  const del = async (k: any) => {
    if (await confirm({ title: `Remove ${k.label}?`, text: `${k.name} will be deleted from .env.local.${k.name.startsWith('ELEVENLABS') ? ' Voice and word timing stop working until you add it again.' : ' Anything that uses it stops working until you add it again.'}`, ok: 'Remove key', danger: true })) {
      await attempt(toast, () => api(`/keys/${k.name}`, { method: 'DELETE' }), `${k.name} removed`); reload();
    }
  };
  const runTest = async (name: string) => {
    setBusy(`test-${name}`);
    try { const r = await api(`/keys/${name}/test`, { method: 'POST' }); setTest((t) => ({ ...t, [name]: r })); toast(r.ok ? (r.text ?? 'Key works ✓') : r.error, r.ok ? 'ok' : 'err'); } catch (e) { toast((e as Error).message, 'err'); }
    setBusy('');
  };
  return (
    <>
      <Head title="API keys" sub="Stored only on this laptop in .env.local. The dashboard never shows a full key; only the last 4 characters." right={<button className="btn primary" onClick={() => setForm({ mode: 'add', name: '', value: '' })}><I.plus /> Add key</button>} />
      <FlowAccountCard />
      <InstagramCard keys={data} onSaved={reload} />
      <div className="grid g2">
        {data.map((k) => (
          <div key={k.name} className="card">
            <div className="key">
              <div className="ico"><I.key /></div>
              <div style={{ minWidth: 0 }}>
                <div className="row"><b>{k.label}</b>{k.set ? <span className="chip ok">Saved</span> : <span className="chip warn">Empty</span>}</div>
                <div className="mono dim" style={{ marginTop: 4, wordBreak: 'break-all' }}>{k.name}{k.set && <> · <span style={{ color: 'var(--text)' }}>{k.preview}</span></>}</div>
              </div>
            </div>
            {k.help && <div className="muted" style={{ fontSize: 13, marginTop: 10, lineHeight: 1.5 }}>{k.help}</div>}
            <div className="row" style={{ marginTop: 12 }}>
              {k.testable && k.set && <button className="btn sm" disabled={busy === `test-${k.name}`} onClick={() => runTest(k.name)}>{busy === `test-${k.name}` ? <Spinner /> : <I.test />} Test</button>}
              <button className="btn sm" onClick={() => setForm({ mode: 'edit', name: k.name, value: '' })}><I.edit /> Edit</button>
              <button className="btn sm danger" onClick={() => del(k)}><I.trash /> Remove</button>
            </div>
            {test[k.name] && (test[k.name].ok
              ? <div className="note" style={{ marginTop: 14 }}>{test[k.name].text ? `✓ ${test[k.name].text}` : <>✓ Works · <b>{test[k.name].tier}</b> plan · {test[k.name].left.toLocaleString('en-IN')} of {test[k.name].limit.toLocaleString('en-IN')} credits left (≈ {test[k.name].reelsLeft} reels) · resets {test[k.name].resetsOn}</>}</div>
              : <div className="note warn" style={{ marginTop: 14 }}>{test[k.name].error}</div>)}
          </div>
        ))}
        {!data.length && <div className="card span2"><Empty icon={<I.key />} title="No keys yet" text="Add your ElevenLabs key to enable voice and word timing." /></div>}
      </div>
      {form && (
        <Modal title={form.mode === 'add' ? 'Add an API key' : `Replace ${form.name}`} onClose={() => { setForm(null); setShow(false); }}
          footer={<><button className="btn ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn primary" disabled={!form.name || !form.value || busy === 'save'} onClick={save}>{busy === 'save' ? <Spinner /> : <I.check />} Save</button></>}>
          <div className="stack" style={{ gap: 14 }}>
            {form.mode === 'add' && <Field label="Which key?" hint="Pick one, or type your own name in CAPITALS_WITH_UNDERSCORES.">
              <input className="input mono" list="key-names" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_') })} placeholder="ELEVENLABS_API_KEY" autoFocus />
              <datalist id="key-names">{SUGGEST.filter((s) => !data.some((k) => k.name === s.name && k.set)).map((s) => <option key={s.name} value={s.name}>{s.label}</option>)}</datalist>
            </Field>}
            <Field label="Value" hint="Paste it here, in this dashboard only. Never paste keys into a chat.">
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <input className="input mono" type={show ? 'text' : 'password'} autoComplete="off" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} autoFocus={form.mode === 'edit'} />
                <button className="btn sm" type="button" onClick={() => setShow(!show)}><I.eye /></button>
              </div>
            </Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Google Flow: the robot's own Chrome, signed in once by the owner (no password ever reaches the dashboard). */
export function FlowAccountCard({ compact = false }: { compact?: boolean }) {
  const toast = useToast();
  const { data: st, reload } = useApi<any>('/flow/account');
  const [busy, setBusy] = useState('');
  const open = !!st?.loginOpen;
  useEffect(() => { if (!open) return; const t = setInterval(reload, 3000); return () => clearInterval(t); }, [open]);
  const signIn = async () => {
    setBusy('login');
    try { await api('/flow/login', { method: 'POST' }); toast('A Chrome window opened on this computer: sign in to Google there, then close it.'); reload(); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(''); }
  };
  const check = async () => {
    setBusy('check');
    try { const r = await api<any>('/flow/account/check', { method: 'POST' }); toast(r.signedIn ? `Signed in${r.account ? ` as ${r.account.email}` : ''}` : 'Not signed in to Flow', r.signedIn ? 'ok' : 'err'); reload(); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(''); }
  };
  const chip = open ? <span className="chip warn">Sign-in window open</span> : st?.signedIn ? <span className="chip ok">Signed in</span> : st?.checkedAt ? <span className="chip warn">Not signed in</span> : <span className="chip">Not checked</span>;
  const body = <>
    {!compact && <p className="muted" style={{ marginTop: 0, fontSize: 13.5, lineHeight: 1.6 }}>
      The factory makes Flow clips in its <b>own Chrome window</b> on this computer, signed in to your Google account once.
      You type your password into Google's own page there; the dashboard never sees it. It uses only your Flow credits.
    </p>}
    {st?.signedIn && st.account && <div className="dim" style={{ fontSize: 13, marginBottom: 10 }}>{st.account.name} · {st.account.email}{st.checkedAt ? ` · checked ${new Date(st.checkedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</div>}
    {open && <div className="note" style={{ marginBottom: 10 }}>
      <b>A Chrome window is open on this computer, showing Google Flow.</b>
      <ul style={{ margin: '6px 0 0', paddingLeft: 18, lineHeight: 1.6 }}>
        <li>It shows <b>your Flow projects</b>? You are already signed in: just <b>close that Chrome window</b>.</li>
        <li>It shows Flow's start page? Press <b>Create with Google Flow</b>, sign in, and when your projects appear, <b>close the window</b>.</li>
        <li>Want another account? Click your photo (top right) there, switch or add the account, then close the window.</li>
      </ul>
      <div className="dim" style={{ marginTop: 6 }}>The card checks again as soon as the window is closed (a few seconds).</div>
    </div>}
    <div className="row">
      <button className="btn primary sm" disabled={open || !!busy || st?.robotBusy} onClick={signIn}>{busy === 'login' ? <Spinner /> : <I.key />} {st?.signedIn ? 'Sign in again / switch account' : 'Sign in to Google Flow'}</button>
      <button className="btn sm" disabled={open || !!busy} onClick={check}>{busy === 'check' ? <Spinner /> : <I.test />} Check</button>
    </div>
    {st?.robotBusy && <div className="dim" style={{ fontSize: 12.5, marginTop: 8 }}>The robot is making clips right now; sign-in waits until it is done.</div>}
  </>;
  if (compact) return <div style={{ marginTop: 10 }}>{body}</div>;
  return <div className="card" style={{ marginBottom: 18 }}><h3><I.film /> Google Flow {chip}</h3>{body}</div>;
}

/** Instagram, the official way: an access token from Meta (never the Instagram password). */
function InstagramCard({ keys, onSaved }: { keys: any[]; onSaved: () => void }) {
  const toast = useToast();
  const has = (n: string) => keys.some((k) => k.name === n && k.set);
  const [open, setOpen] = useState(false);
  const [id, setId] = useState(''); const [token, setToken] = useState('');
  const [res, setRes] = useState<any>(null); const [busy, setBusy] = useState(false);
  const connected = has('INSTAGRAM_ACCESS_TOKEN');
  const test = async () => { setBusy(true); try { const r = await api<any>('/keys/INSTAGRAM_ACCESS_TOKEN/test', { method: 'POST' }); setRes(r); toast(r.ok ? r.text : r.error, r.ok ? 'ok' : 'err'); } catch (e) { toast((e as Error).message, 'err'); } setBusy(false); };
  const save = async () => {
    setBusy(true);
    const ok = await (async () => {
      try {
        if (id.trim()) await api('/keys', { method: 'PUT', body: { name: 'INSTAGRAM_BUSINESS_ID', value: id.trim() } });
        await api('/keys', { method: 'PUT', body: { name: 'INSTAGRAM_ACCESS_TOKEN', value: token.trim() } });
        return true;
      } catch (e) { toast((e as Error).message, 'err'); return false; }
    })();
    setBusy(false);
    if (ok) { setOpen(false); setToken(''); onSaved(); await test(); }
  };
  return (
    <div className="card" style={{ marginBottom: 18 }}>
      <h3><I.film /> Instagram {connected ? <span className="chip ok">Token saved</span> : <span className="chip warn">Not connected</span>}</h3>
      <p className="muted" style={{ marginTop: 0, fontSize: 13.5, lineHeight: 1.6 }}>
        Connect with an <b>access token</b> from Meta, the official Instagram API for professional (Business / Creator) accounts.
        The dashboard never asks for your Instagram password: Instagram blocks password logins from programs and can lock the account.
      </p>
      <div className="row">
        <button className="btn primary sm" onClick={() => setOpen(true)}><I.key /> {connected ? 'Replace token' : 'Connect Instagram'}</button>
        {connected && <button className="btn sm" disabled={busy} onClick={test}>{busy ? <Spinner /> : <I.test />} Test connection</button>}
        <a className="btn sm ghost" href="https://developers.facebook.com/docs/instagram-platform" target="_blank" rel="noreferrer">How to get a token</a>
      </div>
      {res && <div className={`note ${res.ok ? '' : 'warn'}`} style={{ marginTop: 12 }}>{res.ok ? `✓ ${res.text}` : res.error}</div>}
      {open && <Modal title="Connect Instagram" onClose={() => setOpen(false)} footer={<><button className="btn ghost" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary" disabled={!token.trim() || busy} onClick={save}>{busy ? <Spinner /> : <I.check />} Save & test</button></>}>
        <div className="stack" style={{ gap: 12 }}>
          <ol className="muted" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, fontSize: 13.5 }}>
            <li>Your Instagram must be a <b>professional</b> account (Business or Creator).</li>
            <li>On developers.facebook.com create an app with the <b>Instagram API</b> and generate an access token for your account.</li>
            <li>Paste the token below (and your Instagram account ID if Meta shows one).</li>
          </ol>
          <Field label="Instagram account ID (optional)" hint="Numbers only. Needed when the token comes from Facebook Login."><input className="input mono" value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, ''))} placeholder="17841400000000000" /></Field>
          <Field label="Access token" hint="Stored only on this computer in .env.local and shown masked."><input className="input mono" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} /></Field>
        </div>
      </Modal>}
    </div>
  );
}

// ================================================================== shared bits
export function Head({ title, sub, right }: { title: string; sub?: React.ReactNode; right?: React.ReactNode }) {
  return <div className="head"><div><h1>{title}</h1>{sub && <div className="muted" style={{ marginTop: 6 }}>{sub}</div>}</div>{right}</div>;
}
function Kpi({ v, l, ico, onClick }: { v: React.ReactNode; l: string; ico: React.ReactNode; onClick?: () => void }) {
  return <div className="card kpi" role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} style={onClick ? { cursor: 'pointer' } : undefined} onClick={onClick} onKeyDown={(e) => { if (onClick && (e.key === 'Enter' || e.key === ' ')) onClick(); }}><div className="ico">{ico}</div><div className="v">{v}</div><div className="l">{l}</div></div>;
}
/** Waiting for data; when the request failed, say why (and offer a way back) instead of spinning forever. */
function Loading({ error, back }: { error?: string | null; back?: () => void }) {
  if (error) return <div className="card" style={{ maxWidth: 560 }}><h3><I.x /> Could not load this</h3><div className="note warn">{error}</div>
    <div className="row" style={{ marginTop: 12 }}><button className="btn" onClick={() => location.reload()}><I.refresh /> Try again</button>{back && <button className="btn ghost" onClick={back}>← Back</button>}</div></div>;
  return <div className="row" style={{ padding: 40 }}><Spinner /> <span className="muted">Loading…</span></div>;
}
/** "Flow reel": the factory writes Google Flow prompts (one per voice line, your own recording first); you make the clips in Flow. */
export function FlowReelButton({ go }: { go: Go }) {
  const toast = useToast(); const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try { const r = await api<any>('/flow/new', { body: {} }); toast(`Flow reel made: ${r.lines} voice lines${r.recording ? ' (your own recording)' : ''}. ${r.started ? `${ai()} is writing the shots now.` : `${ai()} writes the shots on the next run${r.note ? ` (${r.note})` : ''}.`}`); go(`reel/${r.reel}`); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  return <button className="btn" disabled={busy} onClick={start} title={`${ai()} writes the prompts, you make the clips in Google Flow with your Flow credits`}>{busy ? <Spinner /> : <I.film />} Flow reel</button>;
}
/** On a Flow reel waiting for clips: the prompts to paste into Flow, then the upload. */
function FlowStep({ r, onDone }: { r: any; onDone: () => void }) {
  const toast = useToast(); const confirm = useConfirm(); const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const shots: any[] = r.flow?.shots ?? [];
  const auto = r.flow?.auto, plan = r.flow?.autoPlan;
  const running = auto?.state === 'running';
  useEffect(() => { if (!running) return; const t = setInterval(onDone, 8000); return () => clearInterval(t); }, [running]);
  const generate = async () => {
    if (!(await confirm({ title: `Make ${plan.left} clips with Gemini?`, text: `Gemini Omni Flash, ${plan.resolution}, ${plan.seconds} s each. This costs about US$${plan.estimate}, billed to your Google key.`, ok: `Make clips (≈ US$${plan.estimate})`, danger: true }))) return;
    setBusy(true);
    try { await api(`/reels/${r.id}/flow/auto`, { method: 'POST' }); toast(`Making the clips with Gemini. ${ai()} starts editing when they are done.`); onDone(); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  // ElevenLabs video models (owner, 18 Dec 2026): paid in credits; the price per second shows after the first run
  const ev = plan?.eleven, byEleven = auto?.provider === 'elevenlabs';
  const generateEleven = async () => {
    const price = ev.estimate !== null && ev.estimate !== undefined ? `about ${ev.estimate} credits` : 'an unknown number of credits (the price per second is learnt from this first run)';
    if (!(await confirm({ title: `Make ${ev.left} clips with ElevenLabs?`, text: `${ev.model}, ${ev.resolution}, ${ev.seconds} s each. This costs ${price}, from your ElevenLabs credits. It stops before your credits fall under ${ev.reserve}, so the voices of the next reels stay paid for.`, ok: 'Make clips', danger: true }))) return;
    setBusy(true);
    try { await api(`/reels/${r.id}/flow/auto`, { body: { provider: 'elevenlabs' } }); toast(`Making the clips with ElevenLabs. ${ai()} starts editing when they are done.`); onDone(); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  const upload = async (list: FileList | null) => {
    const files = [...(list ?? [])].filter((f) => /\.(mov|mp4|m4v|mkv|webm)$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (!files.length) return;
    setBusy(true);
    try {
      for (let i = 0; i < files.length; i++) {
        setMsg(`Uploading ${i + 1}/${files.length}…`);
        const fd = new FormData(); fd.append('file', files[i]!);
        const res = await fetch(`/api/reels/${r.id}/clips`, { method: 'POST', body: fd, credentials: 'include' });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `upload failed (${res.status})`);
      }
      setMsg(''); toast(`${files.length} clips uploaded`); onDone();
    } catch (e) { toast((e as Error).message, 'err'); setMsg(''); } finally { setBusy(false); }
  };
  const robot = r.flow?.robot, inbox = r.flow?.inbox;
  useEffect(() => { if (robot?.state !== 'running') return; const t = setInterval(onDone, 8000); return () => clearInterval(t); }, [robot?.state]);
  const robotAgain = async () => {
    if (!(await confirm({ title: 'Start the Flow robot again?', text: 'It opens Google Flow in its own Chrome window and makes the missing shots with your Flow credits.', ok: 'Start the robot' }))) return;
    setBusy(true);
    try { await api(`/reels/${r.id}/flow/robot`, { method: 'POST' }); toast('The Flow robot starts again in a few seconds.'); onDone(); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  const done = async () => {
    setBusy(true);
    try { const d = await api<any>(`/reels/${r.id}/clips/done`, { method: 'POST' }); toast(d.started ? `${ai()} is editing your Flow clips now.` : `${ai()} edits them on the next run${d.note ? ` (${d.note})` : ''}.`); onDone(); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  return (
    <div className="card">
      <h3><I.film /> Make the clips in Google Flow <small>{shots.length} shots{r.flow?.recording ? ' · voice: your own recording' : ''}</small></h3>
      <div className="card" style={{ padding: 12, marginBottom: 12 }}>
        <div className="row between" style={{ gap: 8 }}>
          <div>
            <b>Flow robot</b>
            <div className="dim" style={{ fontSize: 12.5 }}>
              {robot?.state === 'running' ? `Making the clips in Google Flow… ${robot.done ?? 0} of ${robot.total ?? shots.length} shots${robot.note ? ` · ${robot.note}` : ''}`
                : robot?.state === 'done' ? `Every shot made in Flow (${robot.spent ?? 0} credits).`
                : robot?.state === 'stopped' ? null
                : robot?.state === 'partial' ? `Some shots have no clip yet (${robot.note ?? ''}); the robot tries them again by itself in a few minutes.`
                : 'Makes every shot in your Google Flow account by itself (the factory\'s own Chrome, signed in once). Starts within a minute.'}
            </div>
            {robot?.state === 'stopped' && <div style={{ fontSize: 12.5, color: 'var(--bad)' }}>Stopped: {robot.error}{robot.needsOwner ? ' Sign in below (or do what Google asks in the robot\'s Chrome window), then press Try again.' : robot.retryable && (robot.restarts ?? 0) < 3 ? ' It restarts by itself in a few minutes.' : ''}</div>}
            {inbox?.waiting?.length > 0 && <div className="dim" style={{ fontSize: 12.5 }}>In Downloads but not matched to a shot: {inbox.waiting.join(', ')} (rename to the shot number, e.g. 03.mp4)</div>}
          </div>
          {robot?.state === 'stopped' && <button className="btn" disabled={busy} onClick={robotAgain}><I.refresh /> Try again</button>}
        </div>
        {robot?.state === 'stopped' && robot.needsOwner && <FlowAccountCard compact />}
      </div>
      <ol className="dim" style={{ fontSize: 13, margin: '0 0 12px', paddingLeft: 18 }}>
        <li>By hand instead: open <a href="https://flow.google.com" target="_blank" rel="noreferrer">flow.google.com</a>, new project, video defaults <b>Veo 3.1 Lite, 9:16, x4</b>.</li>
        <li>Copy each prompt, generate, and download the takes. Downloads are picked up by themselves (matched to the shot by Flow's file name).</li>
        <li>Or upload them below and press <b>Done</b>. {ai()} checks every take and edits them to the voice.</li>
      </ol>
      {plan && <div className="card" style={{ padding: 12, marginBottom: 12 }}>
        <div className="row between" style={{ gap: 8 }}>
          <div>
            <b>Or let Gemini make them</b>
            <div className="dim" style={{ fontSize: 12.5 }}>
              {running && !byEleven ? `Making clips… ${auto.done ?? 0} of ${auto.total} done${auto.note ? ` · ${auto.note}` : ''}`
                : running ? 'ElevenLabs is making the clips (below).'
                : !plan.key ? 'Add your Gemini API key on the API keys page first (billing must be on for video).'
                : plan.left ? `${plan.left} clips · ${plan.model} · ${plan.resolution} · about US$${plan.estimate} (cap US$${plan.cap})` : 'Every shot has a clip.'}
            </div>
            {!running && !byEleven && auto?.error && <div style={{ fontSize: 12.5, color: 'var(--bad)' }}>Stopped: {auto.error}</div>}
            {!running && !byEleven && auto?.failed?.length > 0 && <div className="dim" style={{ fontSize: 12.5 }}>Failed shots: {auto.failed.map((x: any) => x.n).join(', ')}. Make those in Flow, or try again.</div>}
          </div>
          <button className="btn primary" disabled={busy || running || !plan.key || !plan.left} onClick={generate}><I.film /> {running && !byEleven ? 'Working…' : 'Generate clips'}</button>
        </div>
      </div>}
      {ev && <div className="card" style={{ padding: 12, marginBottom: 12 }}>
        <div className="row between" style={{ gap: 8 }}>
          <div>
            <b>Or let ElevenLabs make them</b>
            <div className="dim" style={{ fontSize: 12.5 }}>
              {running && byEleven ? `Making clips… ${auto.done ?? 0} of ${auto.total} done${auto.note ? ` · ${auto.note}` : ''}`
                : running ? 'Gemini is making the clips (above).'
                : !ev.key ? 'Add your ElevenLabs API key on the API keys page first (video needs a paid ElevenLabs plan).'
                : ev.left ? `${ev.left} clips · ${ev.model} · ${ev.resolution} · ${ev.estimate !== null && ev.estimate !== undefined ? `about ${ev.estimate} credits` : 'price learnt on the first run'} · keeps ${ev.reserve} credits for voices` : 'Every shot has a clip.'}
            </div>
            {!running && byEleven && auto?.spent != null && <div className="dim" style={{ fontSize: 12.5 }}>Last run: {auto.spent} credits{auto.creditsPerSecondSeen ? ` (${auto.creditsPerSecondSeen} a second)` : ''}.</div>}
            {!running && byEleven && auto?.error && <div style={{ fontSize: 12.5, color: 'var(--bad)' }}>Stopped: {auto.error}</div>}
            {!running && byEleven && auto?.failed?.length > 0 && <div className="dim" style={{ fontSize: 12.5 }}>Failed shots: {auto.failed.map((x: any) => x.n).join(', ')}. Make those in Flow, or try again.</div>}
          </div>
          <button className="btn primary" disabled={busy || running || !ev.key || !ev.left} onClick={generateEleven}><I.film /> {running && byEleven ? 'Working…' : 'Generate clips'}</button>
        </div>
      </div>}
      <div className="stack" style={{ gap: 10 }}>{shots.map((s) => (
        <div key={s.n} className="card" style={{ padding: 12 }}>
          <div className="row between" style={{ gap: 8 }}>
            <b>Shot {String(s.n).padStart(2, '0')}{s.theme ? ` · ${s.theme}` : ''}{s.seconds ? <span className="dim" style={{ fontWeight: 400 }}> · about {s.seconds} s</span> : null}</b>
            <button className="btn sm" onClick={() => copy(s.prompt, toast, `Prompt ${s.n} copied`)}><I.copy /> Copy prompt</button>
          </div>
          {s.line ? <div className="dim" style={{ fontSize: 12.5, margin: '6px 0' }}>Voice: {s.line}</div> : <div style={{ height: 8 }} />}
          <div className="script" style={{ fontSize: 12 }}>{s.prompt}</div>
        </div>))}
      </div>
      <div className="row between" style={{ marginTop: 12, gap: 8 }}>
        <span className="dim" style={{ fontSize: 12.5 }}>{r.clipCount ?? 0} of {shots.length} clips uploaded{msg ? ` · ${msg}` : ''}</span>
        <div className="row" style={{ gap: 8 }}>
          <input ref={ref} type="file" accept="video/*,.mp4,.mov" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
          <button className="btn" disabled={busy} onClick={() => ref.current?.click()}><I.upload /> Upload Flow clips</button>
          <button className="btn primary" disabled={busy || (r.clipCount ?? 0) < 2} onClick={done}>Done</button>
        </div>
      </div>
    </div>
  );
}

/** "Edit my clips": upload 2–40 video clips with a note; Claude cuts them into a trending reel. */
export function ClipEditButton({ go }: { go: Go }) {
  const [open, setOpen] = useState(false);
  return <>
    <button className="btn primary" onClick={() => setOpen(true)}><I.film /> Edit my clips</button>
    {open && <ClipEditModal go={go} onClose={() => setOpen(false)} />}
  </>;
}
function ClipEditModal({ go, onClose }: { go: Go; onClose: () => void }) {
  const toast = useToast();
  const { data: looks } = useApi<any>('/looks');
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState(''); const [note, setNote] = useState('');
  const [mode, setMode] = useState('music'); const [len, setLen] = useState('45-60'); const [music, setMusic] = useState(''); const [captions, setCaptions] = useState('pop');
  const [busy, setBusy] = useState(false); const [prog, setProg] = useState<{ i: number; pct: number } | null>(null);
  const [ownMusic, setOwnMusic] = useState<File | null>(null); const [ownRights, setOwnRights] = useState(false); const musicRef = useRef<HTMLInputElement>(null);
  const ref = useRef<HTMLInputElement>(null); const [over, setOver] = useState(false);
  const addFiles = (list: FileList | null) => { const v = [...(list ?? [])].filter((f) => /\.(mov|mp4|m4v|mkv|webm|avi)$/i.test(f.name)); if (v.length < (list?.length ?? 0)) toast('Only video files are added', 'err'); setFiles((x) => [...x, ...v].slice(0, 40)); };
  const mb = (b: number) => `${(b / 1048576).toFixed(0)} MB`;
  const upload = (id: string, f: File, i: number) => new Promise<void>((res, rej) => {
    const x = new XMLHttpRequest(); const fd = new FormData(); fd.append('file', f);
    x.open('POST', `/api/reels/${id}/clips`); x.withCredentials = true;
    x.upload.onprogress = (e) => e.lengthComputable && setProg({ i, pct: Math.round((e.loaded / e.total) * 100) });
    x.onload = () => (x.status < 300 ? res() : rej(new Error((() => { try { return JSON.parse(x.responseText).error; } catch { return `upload failed (${x.status})`; } })())));
    x.onerror = () => rej(new Error('upload failed: is the dashboard running?'));
    x.send(fd);
  });
  const start = async () => {
    if (files.length < 2) { toast('Add at least 2 clips', 'err'); return; }
    if (ownMusic && !ownRights) { toast('Tick that you have the right to use your music', 'err'); return; }
    setBusy(true);
    let made = ''; // the reel created for these clips: removed again if the upload fails half-way (no empty reels left behind)
    try {
      const [a, b] = len.split('-').map(Number);
      let chosen = music;
      if (ownMusic) chosen = (await uploadMusic(ownMusic, ownMusic.name.replace(/\.[^.]+$/, ''), ['own'])).file;
      const r = await api<any>('/clips/new', { body: { title: title || 'Clip edit', note, mode, length: [a, b], music: chosen || undefined, captions: /voice/.test(mode) ? captions : undefined } });
      made = r.reel;
      for (let i = 0; i < files.length; i++) await upload(r.reel, files[i]!, i);
      const d = await api<any>(`/reels/${r.reel}/clips/done`, { method: 'POST' });
      toast(d.started ? `Clips uploaded. ${ai()} is editing them now.` : `Clips uploaded. ${ai()} edits them on the next run${d.note ? ` (${d.note})` : ''}.`);
      made = ''; onClose(); go(`reel/${r.reel}`);
    } catch (e) {
      if (made) await api(`/reels/${made}`, { method: 'DELETE' }).catch(() => {});
      toast(`${(e as Error).message}${made ? '. The half-made reel was removed; your clips are still in this list, try again.' : ''}`, 'err'); setBusy(false); setProg(null); refreshAll();
    }
  };
  return (
    <Modal title="Edit my clips into a reel" wide onClose={() => !busy && onClose()}>
      <div className="stack" style={{ gap: 14 }}>
        <div className={`drop ${over ? 'on' : ''}`} role="button" tabIndex={0} aria-label="Choose video clips" onKeyDown={(e) => { if (!busy && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ref.current?.click(); } }} onClick={() => !busy && ref.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) addFiles(e.dataTransfer.files); }}>
          <I.upload style={{ width: 28, height: 28 }} /><div style={{ marginTop: 8 }}>Choose 2–40 video clips (or drop them here). Phone videos are fine.</div>
          <input ref={ref} type="file" accept="video/*,.mov,.mp4,.m4v" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        </div>
        {files.length > 0 && <div className="stack" style={{ gap: 4, maxHeight: 180, overflowY: 'auto' }}>{files.map((f, i) => (
          <div key={i} className="row between" style={{ fontSize: 13 }}>
            <span>{String(i + 1).padStart(2, '0')} · {f.name} <span className="dim">{mb(f.size)}</span></span>
            {prog && prog.i === i ? <b>{prog.pct}%</b> : prog && prog.i > i ? <span className="chip ok">Uploaded</span> : !busy && <button className="btn sm" aria-label={`Take ${f.name} out`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><I.trash /></button>}
          </div>))}
          <div className="dim" style={{ fontSize: 12 }}>{files.length} clips · {mb(files.reduce((a, f) => a + f.size, 0))}</div>
        </div>}
        <div className="grid g2" style={{ gap: 12 }}>
          <Field label="Name"><input className="input" placeholder="e.g. Balcony install, 3BHK flat" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Length"><select className="select" value={len} onChange={(e) => setLen(e.target.value)}><option value="8-15">8–15 s (punchy)</option><option value="15-30">15–30 s</option><option value="30-45">30–45 s</option><option value="45-60">45–60 s (recommended)</option></select></Field>
          <Field label="Style"><select className="select" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="music">Music only, cut on the beat (trending)</option><option value="text">Music + text on screen that tells the story</option><option value="voice+music">Voice-over + music ({ai()} writes it, ElevenLabs speaks it)</option></select></Field>
          <Field label="Music"><select className="select" value={ownMusic ? '__own' : music} onChange={(e) => { if (e.target.value === '__own') { musicRef.current?.click(); return; } setOwnMusic(null); setMusic(e.target.value); }}>
            <option value="">{ai()} picks the best track</option>{(looks?.music ?? []).filter((t: any) => t.enabled !== false).map((t: any) => <option key={t.file} value={t.file}>{t.title}{t.sound?.bpm ? ` · ${Math.round(t.sound.bpm)} bpm` : ''}{t.own ? ' · yours' : ''}</option>)}
            <option value="__own">{ownMusic ? `My music: ${ownMusic.name}` : '＋ Upload my own music…'}</option></select>
            <input ref={musicRef} type="file" accept=".mp3,.wav,.m4a,.aac,audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) { setOwnMusic(f); setMusic(''); } e.target.value = ''; }} />
            {ownMusic && <label className="row dim" style={{ gap: 6, fontSize: 12, marginTop: 6 }}><input type="checkbox" checked={ownRights} onChange={(e) => setOwnRights(e.target.checked)} /> I have the right to use this music</label>}
          </Field>
          {/voice/.test(mode) && <Field label="Captions"><select className="select" value={captions} onChange={(e) => setCaptions(e.target.value)}><option value="pop">Pop karaoke with glow (trending, default)</option><option value="bold-stroke">Bold with outline</option><option value="clean">Clean</option><option value="boxed">In a box</option><option value="giant">One big word at a time</option><option value="word">One small word at chest height (pro, with word groups)</option><option value="none">No captions</option></select></Field>}
        </div>
        <Field label={`What should the reel show? (${ai()} reads this)`} hint="E.g. 'Installation day: start with the finished balcony, then the drilling and cable work, end with the happy family. Energetic.'"><textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="row between modal-actions">
          <span className="dim" style={{ fontSize: 12.5 }}>{files.length < 2 && !busy ? <b style={{ color: 'var(--warn)' }}>{files.length ? 'Add at least one more clip. ' : 'Add at least 2 clips first. '}</b> : null}{ai()} looks at every clip, picks the best moments, cuts on the beat, adds moves, colour, transitions, text, sound effects and your outro. You review the stills before the final render.</span>
          <button className="btn primary" disabled={busy || files.length < 2} onClick={start}>{busy ? <><Spinner /> Uploading {prog ? `${prog.i + 1}/${files.length}` : '…'}</> : <><I.upload /> Upload and edit</>}</button>
        </div>
      </div>
    </Modal>
  );
}

function DropZone({ accept, label, onFile }: { accept: string; label: string; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null); const [on, setOn] = useState(false);
  const busy = /…$/.test(label); // "Uploading…": one file at a time
  return (
    <div className={`drop ${on ? 'on' : ''}`} style={busy ? { pointerEvents: 'none', opacity: 0.6 } : undefined} aria-busy={busy} role="button" tabIndex={0} aria-label={label} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ref.current?.click(); } }} onClick={() => ref.current?.click()} onDragOver={(e) => { e.preventDefault(); setOn(true); }} onDragLeave={() => setOn(false)}
      onDrop={(e) => { e.preventDefault(); setOn(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
      <I.upload style={{ width: 28, height: 28 }} /><div style={{ marginTop: 8 }}>{label}</div>
      <input ref={ref} type="file" accept={accept} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
    </div>
  );
}
