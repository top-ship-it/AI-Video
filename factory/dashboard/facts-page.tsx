// Brand facts as a normal form (no JSON): the only facts a reel may say, edited section by section.
import React, { useEffect, useState } from 'react';
import { api, Field, I, Spinner, useApi, useConfirm, useToast } from './ui';
import { Head } from './pages';

const LABELS: Record<string, string> = {
  name: 'Company name', brandLine: 'Brand line', website: 'Website', phone: 'Phone', phoneLabel: 'Phone label', instagram: 'Instagram', address: 'Office address',
  material: 'Material', cableDiameterMm: 'Cable diameter (mm)', cableConstruction: 'Cable construction', breakingLoadKgfPerLine: 'Breaking load per line (kgf)',
  track: 'Track', anchorPullOut: 'Anchor pull-out', ratedServiceLifeYears: 'Rated service life (years)', ratedServiceLifeNote: 'Service life note',
  warrantyYears: 'Warranty (years)', warrantyType: 'Warranty type',
  ratePerSqFtInr: 'Rate per sq ft (₹)', note: 'Pricing note', minimumSqFt: 'Minimum order (sq ft)', siteAssessment: 'Site assessment',
  language: 'Language', tone: 'Tone',
};
const HINTS: Record<string, string> = {
  address: 'Kept for your records. Reels never show the address (brand rule).',
  phone: 'Shown on the last screen of every reel.', instagram: 'Shown on the last screen of every reel.', website: 'Shown on the last screen of every reel.',
};
const human = (k: string) => LABELS[k] ?? k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

/** A number box that can be empty while you type (clearing it no longer saves 0); empty on leaving = the old number. */
function NumberBox({ v, set }: { v: number; set: (x: number) => void }) {
  const [draft, setDraft] = useState(String(v));
  useEffect(() => { if (draft.trim() === '' || Number(draft) !== v) setDraft(String(v)); }, [v]); // eslint-disable-line
  return <input className="input" type="number" step="any" value={draft}
    onChange={(e) => { setDraft(e.target.value); if (e.target.value.trim() !== '' && Number.isFinite(Number(e.target.value))) set(Number(e.target.value)); }}
    onBlur={() => { if (draft.trim() === '') setDraft(String(v)); }} />;
}
/** One value: number box, short text or long text. */
function Value({ k, v, set }: { k: string; v: any; set: (x: any) => void }) {
  if (typeof v === 'number') return <NumberBox v={v} set={set} />;
  const s = String(v ?? '');
  return s.length > 60 ? <textarea className="textarea" style={{ minHeight: 64 }} value={s} onChange={(e) => set(e.target.value)} />
    : <input className="input" value={s} onChange={(e) => set(e.target.value)} />;
}

/** A group of named facts (company, product, pricing, voice). New facts can be added; built-in ones can't be renamed. */
function Group({ title, icon, obj, set, canAdd, fixed }: { title: string; icon: React.ReactNode; obj: Record<string, any>; set: (o: Record<string, any>) => void; canAdd?: boolean; fixed: string[] }) {
  const confirm = useConfirm();
  const [nk, setNk] = useState(''); const [nv, setNv] = useState('');
  const add = () => {
    const key = nk.trim().replace(/[^A-Za-z0-9 ]/g, '').replace(/ (.)/g, (_, c) => c.toUpperCase()).replace(/^./, (c) => c.toLowerCase());
    if (!key || key in obj) return;
    set({ ...obj, [key]: /^\d+(\.\d+)?$/.test(nv.trim()) ? Number(nv) : nv.trim() }); setNk(''); setNv('');
  };
  return (
    <div className="card">
      <h3>{icon} {title}</h3>
      <div className="stack" style={{ gap: 12 }}>
        {Object.entries(obj).map(([k, v]) => (
          Array.isArray(v) ? (
            <Field key={k} label={k === 'lengthSeconds' ? 'Reel length (seconds, from – to)' : human(k)}>
              <div className="row" style={{ flexWrap: 'nowrap' }}>{v.map((x: any, i: number) => <NumberBox key={i} v={Number(x)} set={(n) => { const a = [...v]; a[i] = n; set({ ...obj, [k]: a }); }} />)}</div>
            </Field>
          ) : (
            <div key={k} className="fact-row">
              <Field label={human(k)} hint={HINTS[k]}><Value k={k} v={v} set={(x) => set({ ...obj, [k]: x })} /></Field>
              {!fixed.includes(k) && <button className="btn sm ghost" title="Remove this fact" onClick={async () => { if (await confirm({ title: `Remove “${human(k)}”?`, text: 'Reels and topics can no longer use this fact.', ok: 'Remove', danger: true })) { const o = { ...obj }; delete o[k]; set(o); } }}><I.trash /></button>}
            </div>
          )
        ))}
        {canAdd && <div className="add-fact">
          <input className="input" placeholder="New fact, e.g. Installation time" value={nk} onChange={(e) => setNk(e.target.value)} />
          <input className="input" placeholder="Value, e.g. 1 day for a balcony" value={nv} onChange={(e) => setNv(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <button className="btn sm" disabled={!nk.trim() || !nv.trim()} onClick={add}><I.plus /> Add</button>
        </div>}
      </div>
    </div>
  );
}

/** A list of sentences: edit, move up/down, remove, add. */
function List({ title, icon, hint, items, set, placeholder, chips }: { title: string; icon: React.ReactNode; hint: string; items: string[]; set: (a: string[]) => void; placeholder: string; chips?: boolean }) {
  const [nv, setNv] = useState('');
  const add = () => { if (!nv.trim()) return; set([...items, nv.trim()]); setNv(''); };
  const move = (i: number, d: number) => { const a = [...items]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j]!, a[i]!]; set(a); };
  return (
    <div className="card">
      <h3>{icon} {title} <small>{items.length}</small></h3>
      <p className="muted" style={{ margin: '0 0 12px', fontSize: 13 }}>{hint}</p>
      {chips ? (
        <div className="row" style={{ marginBottom: 12 }}>{items.map((x, i) => <span key={i} className="chip plain tag">{x}<button title="Remove" onClick={() => set(items.filter((_, j) => j !== i))}>×</button></span>)}</div>
      ) : (
        <div className="stack" style={{ gap: 8, marginBottom: 12 }}>{items.map((x, i) => (
          <div key={i} className="list-row">
            <span className="list-n">{i + 1}</span>
            <textarea className="textarea" rows={1} style={{ minHeight: 42 }} value={x} onChange={(e) => { const a = [...items]; a[i] = e.target.value; set(a); }} />
            <div className="list-tools">
              <button className="btn sm ghost" title="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button className="btn sm ghost" title="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)}>↓</button>
              <button className="btn sm ghost" title="Remove" onClick={() => set(items.filter((_, j) => j !== i))}><I.trash /></button>
            </div>
          </div>
        ))}</div>
      )}
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <input className="input" placeholder={placeholder} value={nv} onChange={(e) => setNv(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn sm" disabled={!nv.trim()} onClick={add}><I.plus /> Add</button>
      </div>
    </div>
  );
}

/** Who the reels speak to (from Creedom's profile of the account): guidance for the script writer, never facts a reel
 *  may state. Text fields plus lists; seasons are "MM-DD to MM-DD: what" and show in the brief only while they are on. */
function Audience({ a, set }: { a: Record<string, any>; set: (o: Record<string, any>) => void }) {
  const text: [string, string, string][] = [['viewer', 'Who is watching', 'The one person every reel speaks to.'], ['hooks', 'Hooks that work', 'How the first 3 seconds should sound.'],
    ['onlineHours', 'When they are online', 'Written into post.md as the best time to post.'], ['opportunity', 'Biggest opportunity', 'The kind of reel to try next.']];
  const lists: [string, string, string, string][] = [['doMore', 'Do more of', 'What works on this account.', 'Add something that works…'], ['doLess', 'Do less of', 'What loses viewers here.', 'Add something to avoid…'],
    ['formats', 'Formats that work', 'Reel shapes to reuse.', 'Add a format…'], ['pillars', 'Content mix', 'What share of reels goes to each kind of topic.', 'e.g. Buyer checklists: 40%'],
    ['seasons', 'Seasons and trends', 'Format: MM-DD to MM-DD: what it is. Shown to the AI only while it is on (and 10 days before).', 'e.g. 01-01 to 01-15: Uttarayan kite-string safety']];
  return (
    <>
      <div className="card" style={{ gridColumn: '1 / -1' }}>
        <h3><I.eye /> Audience &amp; what works <small>guidance for the AI, not facts</small></h3>
        <p className="muted" style={{ margin: '0 0 12px', fontSize: 13 }}>How the AI writes for your viewers (from Creedom's profile of @topgrillsindia). Nothing here is said as a fact in a reel: claims only come from the facts above.</p>
        <div className="grid g2" style={{ gap: 12 }}>{text.map(([k, label, hint]) => <Field key={k} label={label} hint={hint}><Value k={k} v={a[k] ?? ''} set={(x) => set({ ...a, [k]: x })} /></Field>)}</div>
      </div>
      {lists.map(([k, title, hint, ph]) => <List key={k} title={title} icon={<I.list />} hint={hint} items={Array.isArray(a[k]) ? a[k] : []} set={(v) => set({ ...a, [k]: v })} placeholder={ph} />)}
    </>
  );
}

const FIXED = {
  company: ['name', 'brandLine', 'website', 'phone', 'phoneLabel', 'instagram', 'address'],
  product: ['material', 'cableDiameterMm', 'cableConstruction', 'breakingLoadKgfPerLine', 'track', 'anchorPullOut', 'ratedServiceLifeYears', 'ratedServiceLifeNote', 'warrantyYears', 'warrantyType'],
  pricing: ['ratePerSqFtInr', 'note', 'minimumSqFt', 'siteAssessment'],
  voice: ['language', 'tone', 'lengthSeconds'],
};

export function Facts() {
  const { data, reload } = useApi<any>('/facts');
  const toast = useToast(); const confirm = useConfirm();
  const [f, setF] = useState<any>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setF(structuredClone(data)); }, [data]);
  if (!f) return <div className="row" style={{ padding: 40 }}><Spinner /> <span className="muted">Loading…</span></div>;
  const dirty = JSON.stringify(f) !== JSON.stringify(data);
  const put = (k: string, v: any) => setF({ ...f, [k]: v });
  const save = async () => {
    if (!f.company?.name?.trim() || !f.company?.phone?.trim()) { toast('Company name and phone are needed.', 'err'); return; }
    setBusy(true);
    try { await api('/facts', { method: 'PUT', body: f }); toast('Brand facts saved'); reload(); } catch (e) { toast((e as Error).message, 'err'); }
    setBusy(false);
  };
  const discard = async () => { if (await confirm({ title: 'Discard your changes?', text: 'The facts go back to the last saved version.', ok: 'Discard', danger: true })) setF(structuredClone(data)); };
  return (
    <>
      <Head title="Brand facts" sub="The only facts a reel is allowed to say. Change them here when the website changes."
        right={<div className="row">{dirty && <span className="chip warn">Unsaved changes</span>}<button className="btn" disabled={!dirty || busy} onClick={discard}>Discard</button><button className="btn primary" disabled={!dirty || busy} onClick={save}>{busy ? <Spinner /> : <I.check />} Save</button></div>} />
      <div className="grid g2">
        <Group title="Company & contact" icon={<I.shield />} obj={f.company ?? {}} set={(o) => put('company', o)} fixed={FIXED.company} />
        <Group title="Product facts" icon={<I.layers />} obj={f.product ?? {}} set={(o) => put('product', o)} fixed={FIXED.product} canAdd />
        <Group title="Pricing" icon={<I.chart />} obj={f.pricing ?? {}} set={(o) => put('pricing', o)} fixed={FIXED.pricing} canAdd />
        <Group title="Voice" icon={<I.mic />} obj={f.voice ?? {}} set={(o) => put('voice', o)} fixed={FIXED.voice} />
        <List title="How it works (process)" icon={<I.list />} hint="The steps a reel may describe, in order." items={f.process ?? []} set={(a) => put('process', a)} placeholder="Add a step…" />
        <List title="What we refuse to do" icon={<I.x />} hint="Honest refusals that build trust (used in myth / compare reels)." items={f.refusals ?? []} set={(a) => put('refusals', a)} placeholder="Add a refusal…" />
        <List title="Where it is used" icon={<I.home />} hint="Places reels may mention." items={f.uses ?? []} set={(a) => put('uses', a)} placeholder="Add a place, e.g. Terraces" chips />
        <List title="Brand rules (never break)" icon={<I.shield />} hint="Claude follows these when writing every reel. Keep them short and clear." items={f.rules ?? []} set={(a) => put('rules', a)} placeholder="Add a rule…" />
        <List title="Words reels must never say" icon={<I.x />} hint="Checked automatically: a reel that says or shows one of these is stopped until it is fixed." items={f.bannedWords ?? []} set={(a) => put('bannedWords', a.map((x) => x.toLowerCase()))} placeholder="Add a word, e.g. sasta" chips />
        <Audience a={f.audience ?? {}} set={(o) => put('audience', o)} />
        <List title="Ticker (scrolling line at the top)" icon={<I.list />} hint="Short facts that scroll across the top of every new reel." items={f.ticker ?? []} set={(a) => put('ticker', a)} placeholder="Add a short fact, e.g. Free site visit" />
      </div>
    </>
  );
}
