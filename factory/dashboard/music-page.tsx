// "Music": every background track the factory can use: listen, switch off, see how often it was used, upload your
// own, and choose the music for the next reel.
import React, { useEffect, useRef, useState } from 'react';
import { api, Field, FoldGroup, I, media, Spinner, Toggle, useApi, useConfirm, useToast } from './ui';
import { Head } from './pages';

// mood families (scripts/variety.mjs): a reel may not repeat the family of the two reels before it
const FAMILIES = ['warm', 'bright', 'funk', 'street', 'rock', 'dance', 'tension', 'desi', 'acoustic'];
const MOODS = ['energetic', 'upbeat', 'happy', 'warm', 'home', 'family', 'calm', 'chill', 'cinematic', 'epic', 'dramatic', 'inspiring', 'emotional', 'tech', 'bts', 'groovy', 'drums'];

/** Upload a track; returns its library entry. Used by the Music page and the clip-edit window. */
export async function uploadMusic(file: File, title: string, mood: string[]): Promise<any> {
  const fd = new FormData(); fd.append('file', file); fd.append('title', title || file.name.replace(/\.[^.]+$/, '')); fd.append('mood', mood.join(','));
  const r = await fetch('/api/music', { method: 'POST', body: fd, credentials: 'include' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `upload failed (${r.status})`);
  return j.track;
}

export function Music() {
  const { data, reload } = useApi<any>('/music');
  const toast = useToast(); const confirm = useConfirm();
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { audio.current?.pause(); }, []); // leaving the page stops the music
  const [filter, setFilter] = useState('all');
  const play = (t: any) => {
    audio.current?.pause();
    if (playing === t.file) { setPlaying(null); return; }
    const a = new Audio(media(t.file)); a.play().catch(() => toast('Could not play this track', 'err')); a.onended = () => setPlaying(null);
    audio.current = a; setPlaying(t.file);
  };
  const patch = async (t: any, b: any) => { try { await api(`/music/${encodeURIComponent(t.id)}`, { method: 'PATCH', body: b }); reload(); } catch (e) { toast((e as Error).message, 'err'); } };
  const useNext = async (t: any) => { try { await api('/queue', { body: { style: { music: t.file, musicTitle: t.title }, note: `music: ${t.title}` } }); toast(`The next reel uses “${t.title}”. It is in the queue (Automation page).`); } catch (e) { toast((e as Error).message, 'err'); } };
  const del = async (t: any) => { if (await confirm({ title: `Delete “${t.title}”?`, text: 'Your uploaded file is removed from the music library.', ok: 'Delete', danger: true })) { try { await api(`/music/${encodeURIComponent(t.id)}`, { method: 'DELETE' }); reload(); } catch (e) { toast((e as Error).message, 'err'); } } };
  if (!data) return <div className="row" style={{ padding: 30 }}><Spinner /></div>;
  const list = (data.tracks as any[]).filter((t) => filter === 'all' || (filter === 'own' ? t.own : filter === 'off' ? t.enabled === false : filter.startsWith('family:') ? t.family === filter.slice(7) : (t.mood ?? []).includes(filter)));
  return (
    <>
      <Head title="Music" sub={`${data.tracks.length} background tracks. The factory picks the least-used one that fits each reel, in a different family from the last two reels; switch off what you don't like, or add your own.`}
        right={<select className="select" style={{ width: 190 }} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All tracks</option><option value="own">My own uploads</option><option value="off">Switched off</option>{FAMILIES.map((f) => <option key={f} value={`family:${f}`}>Family: {f}</option>)}{MOODS.map((m) => <option key={m} value={m}>{m}</option>)}</select>} />
      <UploadCard onDone={reload} />
      <div className="card">
        {(() => {
          // one dropdown per music family; a filter shows one flat list instead
          const table = (rows: any[]) => (
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead><tr><th></th><th>Track</th><th>Tempo</th><th>Family</th><th>Mood</th><th>Used</th><th>On</th><th></th></tr></thead>
                <tbody>{rows.map((t) => (
              <tr key={t.id} style={{ opacity: t.enabled === false ? 0.5 : 1 }}>
                <td><button className={`btn sm ${playing === t.file ? 'primary' : ''}`} onClick={() => play(t)} title="Listen">{playing === t.file ? '❚❚' : <I.play />}</button></td>
                <td><b>{t.title}</b>{t.own && <span className="chip acc" style={{ marginLeft: 6 }}>yours</span>}<div className="dim" style={{ fontSize: 12 }}>{[t.artist, t.genre, t.sound?.duration ? `${Math.round(t.sound.duration)} s` : ''].filter(Boolean).join(' · ')}</div></td>
                <td className="mono" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{t.sound?.bpm ? `${Math.round(t.sound.bpm)} bpm` : '…'}{t.sound?.feel ? <div className="dim">{t.sound.feel}</div> : null}</td>
                <td><span className="chip">{t.family ?? '—'}</span></td>
                <td style={{ fontSize: 12 }}>{(t.mood ?? []).join(', ')}</td>
                <td className="mono" style={{ fontSize: 12 }}>{t.uses ? `${t.uses} recent` : '—'}</td>
                <td><Toggle on={t.enabled !== false} onChange={(v) => patch(t, { enabled: v })} label={`Use ${t.title}`} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn sm" onClick={() => useNext(t)} title="The next reel uses this track">Use for next reel</button>
                  {t.own && <button className="btn sm danger" style={{ marginLeft: 6 }} onClick={() => del(t)} title="Delete"><I.trash /></button>}
                </td>
              </tr>))}</tbody>
              </table>
            </div>);
          if (!list.length) return <p className="muted">No tracks here.</p>;
          if (filter !== 'all') return table(list);
          const fams = [...FAMILIES, ...new Set(list.map((t) => t.family ?? '').filter((f) => !FAMILIES.includes(f)))];
          return <div>{fams.map((f) => [f, list.filter((t) => (t.family ?? '') === f)] as [string, any[]]).filter(([, rows]) => rows.length).map(([f, rows]) => {
            const off = rows.filter((t) => t.enabled === false).length, own = rows.filter((t) => t.own).length;
            return <FoldGroup key={f} id={`music:${f}`} title={f ? f[0].toUpperCase() + f.slice(1) : 'No family'} count={rows.length} extra={<>{own > 0 && <span className="chip acc plain">{own} yours</span>}{off > 0 && <span className="dim" style={{ fontSize: 12.5 }}>{off} off</span>}</>}>{table(rows)}</FoldGroup>;
          })}</div>;
        })()}
      </div>
    </>
  );
}

function UploadCard({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null); const [title, setTitle] = useState(''); const [mood, setMood] = useState<string[]>([]);
  const [rights, setRights] = useState(false); const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const go = async () => {
    if (!file) return;
    setBusy(true);
    try { const t = await uploadMusic(file, title, mood); toast(`“${t.title}” added${t.sound?.bpm ? ` (${Math.round(t.sound.bpm)} bpm)` : ''}`); setFile(null); setTitle(''); setMood([]); setRights(false); onDone(); }
    catch (e) { toast((e as Error).message, 'err'); }
    setBusy(false);
  };
  return (
    <div className="card" style={{ marginBottom: 18 }}>
      <h3><I.upload /> Add your own music</h3>
      <div className="grid g3" style={{ gap: 12, alignItems: 'end' }}>
        <Field label="Music file (MP3, WAV, M4A)">
          <div className="row" style={{ gap: 8 }}><button className="btn" onClick={() => ref.current?.click()}><I.plus /> {file ? 'Change file' : 'Choose file'}</button><span className="dim" style={{ fontSize: 12.5 }}>{file?.name ?? 'No file chosen'}</span></div>
          <input ref={ref} type="file" accept=".mp3,.wav,.m4a,.aac,audio/*" hidden onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, '')); e.target.value = ''; }} />
        </Field>
        <Field label="Name"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Brand jingle" /></Field>
        <Field label="Mood (helps the factory choose it)">
          <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>{MOODS.slice(0, 12).map((m) => <button key={m} className={`btn sm ${mood.includes(m) ? 'primary' : ''}`} onClick={() => setMood(mood.includes(m) ? mood.filter((x) => x !== m) : [...mood, m])}>{m}</button>)}</div>
        </Field>
      </div>
      <div className="row between" style={{ marginTop: 12, flexWrap: 'wrap', gap: 10 }}>
        <label className="row" style={{ gap: 8, fontSize: 13 }}><input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} /> I have the right to use this music in my reels (my own, licensed or royalty-free). Copyrighted songs can get reels muted or blocked on Instagram.</label>
        <button className="btn primary" disabled={!file || !rights || busy} onClick={go}>{busy ? <><Spinner /> Adding…</> : <><I.check /> Add to the library</>}</button>
      </div>
    </div>
  );
}
