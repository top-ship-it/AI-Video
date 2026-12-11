// "Usage & logs": how often ElevenLabs and Claude were called, every prompt that was sent (readable in full), and
// every job with when and why it failed.
import React, { useState } from 'react';
import { api, fmtDate, I, Modal, Spinner, Status, useApi, useToast } from './ui';
import { Head } from './pages';

const dur = (s?: number) => (s === undefined ? '' : s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);
const num = (n: number) => n.toLocaleString('en-IN');

export function Logs() {
  const [tab, setTab] = useState<'summary' | 'prompts' | 'jobs' | 'db'>('summary');
  return (
    <>
      <Head title="Usage & logs" sub="Every call to ElevenLabs and Claude, every prompt that was sent, and every job with when and why it failed."
        right={<div className="seg seg4">{(['summary', 'prompts', 'jobs', 'db'] as const).map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'summary' ? 'Usage' : t === 'prompts' ? 'Prompts' : t === 'jobs' ? 'Jobs' : 'Database'}</button>)}</div>} />
      {tab === 'summary' ? <Summary /> : tab === 'prompts' ? <Prompts /> : tab === 'jobs' ? <Jobs /> : <Database />}
    </>
  );
}

function Summary() {
  const [days, setDays] = useState(7);
  const { data } = useApi<any>(`/logs/summary?days=${days}`, 30000);
  if (!data) return <div className="row" style={{ padding: 30 }}><Spinner /> <span className="muted">Counting…</span></div>;
  const e = data.elevenlabs, c = data.claude;
  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="row">{[1, 7, 30, 365].map((d) => <button key={d} className={`btn sm ${days === d ? 'primary' : ''}`} onClick={() => setDays(d)}>{d === 1 ? 'Today' : d === 365 ? 'All' : `Last ${d} days`}</button>)}</div>
      <div className="grid g2">
        <div className="card">
          <h3><I.mic /> ElevenLabs <small>{num(e.calls)} calls{e.failed ? ` · ${e.failed} failed` : ''}</small></h3>
          <div className="stack" style={{ gap: 8 }}>
            <Row k="Voices made (text to speech)" v={num(e.voices)} />
            <Row k="Word timings (forced alignment)" v={num(e.wordTimings)} />
            <Row k="Credit checks (free)" v={num(e.creditChecks)} />
            <Row k="Characters sent (≈ credits used)" v={num(e.charactersSent)} />
          </div>
        </div>
        <div className="card">
          <h3><I.bolt /> Claude <small>{num(c.runs)} runs{c.failed ? ` · ${c.failed} failed` : ''}</small></h3>
          <div className="stack" style={{ gap: 8 }}>
            <Row k="Turns (≈ requests to Claude)" v={num(c.turns)} />
            <Row k="Time working" v={`${c.minutes} min`} />
            <Row k="Tokens in / out" v={c.tokensIn || c.tokensOut ? `${num(c.tokensIn)} / ${num(c.tokensOut)}` : 'counted from 27 Nov'} />
            <Row k="Value at API prices" v={c.costUsd ? `$${c.costUsd} (covered by your plan)` : '—'} />
          </div>
        </div>
      </div>
      <div className="card">
        <h3><I.list /> Latest calls <small>{data.jobs.total} jobs · {data.jobs.failed} failed in this period</small></h3>
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead><tr><th>When</th><th>Service</th><th>What</th><th>Size</th><th>Result</th></tr></thead>
            <tbody>{data.recent.map((u: any, i: number) => (
              <tr key={i}>
                <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(u.at)}{u.recovered ? <span className="dim"> (from logs)</span> : ''}</td>
                <td><span className={`chip ${u.service === 'claude' ? 'acc' : 'info'}`}>{u.service === 'claude' ? ({ claude: 'Claude', codex: 'Codex', gemini: 'Gemini', opencode: 'OpenCode', copilot: 'Copilot' } as Record<string, string>)[u.agent ?? 'claude'] ?? 'AI' : 'ElevenLabs'}</span></td>
                <td>{u.kind === 'run' ? `Factory run${u.trigger ? ` (${u.trigger === 'schedule' ? 'scheduled' : u.trigger})` : ''}` : u.kind === 'voice' ? 'Voice' : u.kind === 'word-timing' ? 'Word timing' : u.kind === 'voice-list' ? 'Voice list (free)' : u.kind === 'voice-lookup' ? 'Voice lookup (free)' : u.kind === 'image' ? `AI image${u.service === 'gemini' ? ' (Gemini)' : ''}` : 'Credit check'}{u.reel ? <span className="dim"> · {u.reel}</span> : ''}</td>
                <td className="mono" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{u.chars ? `${num(u.chars)} chars` : u.turns ? `${u.turns} turns${u.durationSec ? ` · ${dur(u.durationSec)}` : ''}` : ''}</td>
                <td>{u.ok === false ? <span className="chip bad" title={u.error}>Failed</span> : <span className="chip ok">OK</span>}{u.error && <div className="dim" style={{ fontSize: 12, marginTop: 4, maxWidth: 360 }}>{u.error}</div>}</td>
              </tr>
            ))}</tbody>
          </table>
          {!data.recent.length && <p className="muted">No calls in this period.</p>}
        </div>
      </div>
    </div>
  );
}
const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="row between"><span className="muted">{k}</span><b>{v}</b></div>;

function Prompts() {
  const { data } = useApi<any[]>('/logs/prompts', 30000);
  const [to, setTo] = useState<'all' | 'ElevenLabs' | 'Claude'>('all');
  const [open, setOpen] = useState<any>(null); const [text, setText] = useState<string | null>(null);
  if (!data) return <div className="row" style={{ padding: 30 }}><Spinner /></div>;
  const list = data.filter((p) => to === 'all' || p.to === to);
  const read = async (p: any) => { setOpen(p); setText(null); try { setText((await api<any>(`/logs/prompt?id=${encodeURIComponent(p.id)}`)).text ?? '(not found)'); } catch (e) { setText((e as Error).message); } };
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 12 }}>{(['all', 'ElevenLabs', 'Claude'] as const).map((t) => <button key={t} className={`btn sm ${to === t ? 'primary' : ''}`} onClick={() => setTo(t)}>{t === 'all' ? `All (${data.length})` : `${t} (${data.filter((p) => p.to === t).length})`}</button>)}</div>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}><b>ElevenLabs</b> gets the voice text of a reel (and the same text again for word timing). <b>Claude</b> gets the factory instructions for each run and a brief for each reel. Click a row to read it in full.</p>
      <div className="stack" style={{ gap: 6 }}>{list.map((p) => (
        <button key={p.id} className="run-row" onClick={() => read(p)}>
          <span><span className={`chip ${p.to === 'Claude' ? 'acc' : 'info'}`} style={{ marginRight: 8 }}>{p.to}</span><b>{p.kind}</b><br />
            <span className="dim" style={{ fontSize: 12 }}>{fmtDate(p.at)}{p.reel ? ` · ${p.reel}` : ''}{p.chars ? ` · ${num(p.chars)} ${p.to === 'ElevenLabs' ? 'characters' : 'bytes'}` : ''}</span></span>
          <I.eye />
        </button>
      ))}</div>
      {open && <Modal title={`${open.to} · ${open.kind}`} wide onClose={() => setOpen(null)}>
        {text === null ? <Spinner /> : <div className="script" style={{ maxHeight: '65vh' }}>{text}</div>}
      </Modal>}
    </div>
  );
}

function Jobs() {
  const { data } = useApi<any[]>('/logs/jobs', 20000);
  const [failedOnly, setFailedOnly] = useState(false);
  if (!data) return <div className="row" style={{ padding: 30 }}><Spinner /></div>;
  const bad = (j: any) => ['failed', 'interrupted', 'stopped', 'invalid'].includes(j.status);
  const list = data.filter((j) => !failedOnly || bad(j));
  return (
    <div className="card">
      <div className="row between" style={{ marginBottom: 12 }}>
        <span className="muted">{data.length} jobs · {data.filter(bad).length} failed, stopped or interrupted</span>
        <button className={`btn sm ${failedOnly ? 'primary' : ''}`} onClick={() => setFailedOnly(!failedOnly)}>{failedOnly ? 'Show all' : 'Only problems'}</button>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead><tr><th>Started</th><th>Job</th><th>Status</th><th>Took</th><th>Problem: when, where and why</th></tr></thead>
          <tbody>{list.map((j, i) => (
            <tr key={i}>
              <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(j.at)}</td>
              <td><b>{j.kind}</b><div className="dim" style={{ fontSize: 12 }}>{j.what}</div></td>
              <td><Status s={j.status} /></td>
              <td className="mono" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{dur(j.durationSec)}</td>
              <td style={{ minWidth: 280, maxWidth: 460 }}>{bad(j) ? <>
                {j.cause && <div><b>{j.cause}</b></div>}
                <div className="dim" style={{ fontSize: 12, marginTop: 3 }}>{j.failedAt ? `At ${fmtDate(j.failedAt)}` : ''}{j.failedStep ? ` · step “${j.failedStep}”` : ''}</div>
                {j.error && <div className="mono dim" style={{ fontSize: 11.5, marginTop: 3, wordBreak: 'break-word' }}>{j.error}</div>}
              </> : <span className="dim" style={{ fontSize: 12 }}>{j.summary ?? ''}</span>}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}

function Database() {
  const { data, reload } = useApi<any>('/db', 15000);
  const [busy, setBusy] = useState(false); const toast = useToast();
  const sync = async () => { setBusy(true); try { const r = await api<any>('/db/sync', { method: 'POST' }); toast(r.ok ? `Synced: ${r.rowsWritten} rows written` : `Sync failed: ${r.error}`, r.ok ? 'ok' : 'err'); } catch (e) { toast((e as Error).message, 'err'); } setBusy(false); reload(); };
  if (!data) return <div className="row" style={{ padding: 30 }}><Spinner /></div>;
  const ls = data.lastSync;
  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="card">
        <div className="row between" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 style={{ marginBottom: 6 }}><I.layers /> {data.kind === 'postgres' ? 'PostgreSQL database' : 'Database on this laptop (SQLite)'}</h3>
            <div className="mono dim" style={{ fontSize: 12.5 }}>{data.where}{data.sizeMb != null ? ` · ${data.sizeMb} MB` : ''}</div>
          </div>
          <button className="btn primary" disabled={busy || data.syncing} onClick={sync}>{busy || data.syncing ? <Spinner /> : <I.refresh />} Sync now</button>
        </div>
        <div style={{ marginTop: 12 }}>
          {!data.ok ? <span className="chip bad">Can't reach the database</span>
            : ls ? (ls.ok ? <span className="chip ok">Last sync {fmtDate(ls.at)} · {ls.rowsWritten} rows written · {ls.ms} ms</span> : <span className="chip bad">Last sync failed {fmtDate(ls.at)}</span>)
            : <span className="chip">Not synced yet</span>}
          {(data.error || ls?.error) && <div className="mono dim" style={{ fontSize: 12, marginTop: 8 }}>{data.error || ls.error}</div>}
        </div>
        <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Everything the factory does is copied here every 2 minutes. The factory's own files stay the master copy, so if the database is away (VPS offline), nothing is lost: the next sync catches up. To use a VPS, put its PostgreSQL address in <b>API keys → Database address</b>; see <span className="mono">factory/DATABASE.md</span>.</p>
      </div>
      <div className="card">
        <h3><I.list /> Tables</h3>
        <table className="table">
          <thead><tr><th>Table</th><th>What it holds</th><th style={{ textAlign: 'right' }}>Rows</th></tr></thead>
          <tbody>{(data.tables ?? []).map((t: any) => <tr key={t.name}><td className="mono" style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}>{t.name}</td><td className="muted">{t.about}</td><td className="mono" style={{ textAlign: 'right' }}>{t.rows ?? '—'}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}
