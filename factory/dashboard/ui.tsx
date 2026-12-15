// Shared UI: API client, icons, modal, confirm, toasts, small components.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// ------------------------------------------------------------------ API
export async function api<T = any>(path: string, opts: { method?: string; body?: any; form?: FormData } = {}): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
    headers: opts.body ? { 'content-type': 'application/json' } : undefined,
    body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
  });
  const data = await r.json().catch(() => ({}));
  // the session ended (or another device changed the password): show the login screen again
  if (r.status === 401 && data.login && !path.startsWith('/auth/')) window.dispatchEvent(new Event('rf-login'));
  if (!r.ok) throw new Error(data.error ?? `Request failed (${r.status})`);
  return data as T;
}
// no file → undefined (an empty src makes the browser fetch the page itself again)
export const media = (rel?: string | null): string => (rel ? `/media/${rel.split('/').map(encodeURIComponent).join('/')}` : (undefined as unknown as string));

/** Load data from the API; reload() to refresh; polls when `every` ms is given. */
export function useApi<T>(path: string | null, every?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  // a slow answer that comes back after a newer one (or after the page moved to another reel) is dropped
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    try { const d = await api<T>(path); if (n === seq.current) { setData(d); setError(null); } }
    catch (e) { if (n === seq.current) setError((e as Error).message); }
  }, [path]);
  useEffect(() => {
    reload();
    // refreshAll(): a change on one page (approve, reject…) shows at once in every list, menu badge and count
    window.addEventListener('rf-refresh', reload);
    const id = every ? setInterval(reload, every) : undefined;
    return () => { window.removeEventListener('rf-refresh', reload); if (id) clearInterval(id); };
  }, [reload, every]);
  return { data, error, reload, setData };
}
/** Reload every open list after a change (status, queue…), instead of waiting for the next poll. */
export const refreshAll = () => window.dispatchEvent(new Event('rf-refresh'));

/** Approve / reject / mark posted / request changes, from any page. Returns true when it worked. */
export async function setReelStatus(id: string, status: string, toast: (t: string, k?: any) => void, note = '') {
  try {
    await api(`/reels/${id}/status`, { body: { status, note } });
    toast(status === 'approved' ? 'Approved: it is in the Approved list now' : status === 'posted' ? 'Marked as posted' : status === 'rejected' ? 'Rejected' : status === 'changes-requested' ? 'Sent to the factory: it will make the changes' : `Marked as ${statusLabel(status)}`);
    refreshAll();
    return true;
  } catch (e) { toast((e as Error).message, 'err'); return false; }
}

// ------------------------------------------------------------------ toasts
type Toast = { id: number; text: string; kind: 'ok' | 'err' | 'info' };
const ToastCtx = createContext<(text: string, kind?: Toast['kind']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastHost({ children }: { children: React.ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: Toast['kind'] = 'ok') => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, text, kind }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">{list.map((t) => <div key={t.id} className={`toast ${t.kind}`} role={t.kind === 'err' ? 'alert' : undefined}>{t.text}</div>)}</div>
    </ToastCtx.Provider>
  );
}

// ------------------------------------------------------------------ modal + confirm
export function Modal({ title, onClose, children, wide, footer, className = '' }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; footer?: React.ReactNode; className?: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  // the page behind a popup must not scroll along (on a phone the finger scrolled the page under the sheet)
  useEffect(() => {
    const b = document.body;
    b.dataset.modals = String(Number(b.dataset.modals ?? 0) + 1);
    b.classList.add('modal-open');
    return () => { const n = Number(b.dataset.modals ?? 1) - 1; b.dataset.modals = String(n); if (n <= 0) b.classList.remove('modal-open'); };
  }, []);
  // Portal to <body>: a modal opened from the sidebar or a card would otherwise be trapped in that element's
  // stacking context and the page would paint over it.
  return createPortal(
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`card modal ${wide ? 'wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="btn ghost sm" onClick={onClose} aria-label="Close"><I.x /></button>
        </div>
        {children}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

const ConfirmCtx = createContext<(q: { title: string; text: string; ok?: string; danger?: boolean }) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);
export function ConfirmHost({ children }: { children: React.ReactNode }) {
  const [q, setQ] = useState<{ title: string; text: string; ok?: string; danger?: boolean } | null>(null);
  const res = useRef<((v: boolean) => void) | undefined>(undefined);
  // a second question while one is open: the first one counts as "Cancel" (its caller is never left waiting)
  const ask = useCallback((x: NonNullable<typeof q>) => new Promise<boolean>((r) => { res.current?.(false); res.current = r; setQ(x); }), []);
  const done = (v: boolean) => { const r = res.current; res.current = undefined; r?.(v); setQ(null); };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      {q && (
        <Modal title={q.title} onClose={() => done(false)} footer={<>
          <button className="btn ghost" onClick={() => done(false)}>Cancel</button>
          <button className={`btn ${q.danger ? 'danger' : 'primary'}`} onClick={() => done(true)}>{q.ok ?? 'OK'}</button>
        </>}>
          <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>{q.text}</p>
        </Modal>
      )}
    </ConfirmCtx.Provider>
  );
}

// ------------------------------------------------------------------ small components
/** Live render progress: bar, percent and a countdown that ticks every second between updates. */
export function RenderProgress({ p, title, paused }: { p: any; title?: string; paused?: boolean }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!p) return null;
  const pct = p.total ? Math.min(100, (p.frames / p.total) * 100) : null;
  const left = typeof p.etaSec === 'number' ? Math.max(0, p.etaSec - (paused ? 0 : (now - Date.parse(p.at)) / 1000)) : null;
  const fmt = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);
  return (
    <div className="rprog">
      <div className="row between"><b>{title ?? 'Rendering'}</b><span className="mono">{paused ? '⏸ Paused · ' : ''}{pct !== null ? `${pct.toFixed(0)}%` : ''}{left !== null ? ` · ${fmt(left)} left` : ''}</span></div>
      <div className="meter" style={{ margin: '8px 0 6px' }}><i style={{ width: `${pct ?? 4}%`, transition: 'width 1s linear' }} /></div>
      <div className="dim" style={{ fontSize: 12 }}>{p.stage}{p.frames ? ` · frame ${p.frames.toLocaleString('en-IN')} of ${p.total.toLocaleString('en-IN')} · ${p.fps} fps` : ''}{left !== null ? ' · then about 3 min for the files' : ''}</div>
    </div>
  );
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <div className="field"><label>{label}</label>{children}{hint && <span className="hint">{hint}</span>}</div>;
}
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button type="button" className={`toggle ${on ? 'on' : ''}`} aria-pressed={on} aria-label={label} onClick={() => onChange(!on)} />;
}
const STATUS: Record<string, [string, string]> = {
  ready: ['Ready to review', 'acc'], approved: ['Approved', 'ok'], posted: ['Posted', 'info'], rejected: ['Rejected', 'bad'],
  'changes-requested': ['Changes requested', 'warn'], 'needs-voice': ['Needs voice', 'warn'], uploading: ['Uploading clips', 'info'], 'clips-uploaded': ['Clips uploaded', 'info'], 'needs-edit': ['AI is editing the clips', 'info'], 'voice-received': ['Voice received', 'info'],
  rendering: ['Rendering', 'info'], draft: ['Draft', 'plain'], queued: ['Waiting to start', 'plain'], failed: ['Failed', 'bad'], done: ['Done', 'ok'],
  analysing: ['Looking at the clips', 'info'], 'needs-script': ['Writing script', 'info'], invalid: ['Needs fixing (failed a check)', 'bad'], 'stills-ready': ['Preview stills ready', 'info'], running: ['Running', 'info'], waiting: ['Waiting', 'warn'], 'needs-claude': ['The AI will do it next run', 'info'], new: ['Fresh', 'acc'], used: ['Used', 'plain'], pinned: ['Pinned', 'warn'], off: ['Switched off', 'bad'], 'render-queued': ['Waiting to render', 'info'], 'needs-flow-prompts': ['AI is writing the Flow shots', 'info'], 'needs-qc': ['AI is checking the clips', 'info'], 'needs-final-check': ['Final check by the factory', 'info'], improving: ['Improving the score', 'info'], stopped: ['Stopped', 'warn'], interrupted: ['Interrupted', 'warn'],
};
export const statusLabel = (s: string) => STATUS[s]?.[0] ?? s;
export function Status({ s }: { s?: string }) {
  const [t, k] = STATUS[s ?? 'draft'] ?? [s ?? 'unknown', 'plain'];
  return <span className={`chip ${k}`}>{t}</span>;
}
export function Empty({ icon, title, text, action }: { icon?: React.ReactNode; title: string; text?: string; action?: React.ReactNode }) {
  return <div className="empty">{icon ?? <I.inbox />}<div style={{ fontWeight: 700, color: 'var(--text)' }}>{title}</div>{text && <p style={{ margin: '6px 0 14px' }}>{text}</p>}{action}</div>;
}
export const Spinner = () => <span className="spin" />;
export function fmtDate(s?: string) {
  if (!s) return '';
  const d = new Date(s);
  return isNaN(+d) ? s : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
export async function copy(text: string, toast: (t: string, k?: any) => void, what = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(what); return; } catch { /* phones on plain http have no clipboard API */ }
  // fallback for a phone that opens the dashboard over http (no secure context): a hidden text box + the old copy command
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
  let ok = false; try { ok = document.execCommand('copy'); } catch { /* blocked */ }
  ta.remove();
  if (ok) toast(what); else toast('Could not copy here. Press and hold the text, then choose Copy.', 'err');
}

// ------------------------------------------------------------------ dropdown cards
// Every top-level card whose first child is an <h3> opens and closes when its heading is clicked, so long pages
// stay short. The choice is remembered per page and heading. On the long set-up pages the cards start closed
// (except the first one) until the user opens them.
const FOLD_START_CLOSED = new Set(['facts', 'automation', 'engine']);
const foldStore = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
export function useFoldCards(page: string) {
  useEffect(() => {
    const main = document.querySelector('main');
    if (!main) return;
    // the heading's first line without counts ("Do more of 4" and "Do more of 5" are the same card)
    const keyOf = (h: HTMLElement) => `fold:${page}:${(h.textContent ?? '').split('\n')[0].replace(/[\d·,.:]+/g, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 40)}`;
    // data-nofold: a card that must always stay open (the reel's decision buttons)
    const heads = () => [...main.querySelectorAll<HTMLElement>('.card > h3:first-child')].filter((h) => !h.hasAttribute('data-nofold') && !h.parentElement!.parentElement?.closest('.card'));
    const set = (h: HTMLElement, open: boolean) => { h.parentElement!.dataset.fold = open ? 'open' : 'closed'; h.setAttribute('aria-expanded', String(open)); };
    const apply = () => heads().forEach((h, i) => {
      if (h.dataset.foldKey) return;
      const k = keyOf(h); h.dataset.foldKey = k;
      h.setAttribute('role', 'button'); h.tabIndex = 0; h.title = h.title || 'Open or close';
      const saved = foldStore.get(k);
      set(h, saved ? saved === 'open' : !(FOLD_START_CLOSED.has(page) && i > 0));
    });
    const toggle = (h: HTMLElement) => { const open = h.parentElement!.dataset.fold !== 'open'; set(h, open); foldStore.set(h.dataset.foldKey!, open ? 'open' : 'closed'); };
    const headOf = (e: Event) => {
      const t = e.target as HTMLElement;
      if (t.closest('button, a, input, select, textarea, label')) return null; // controls inside a heading keep working
      const h = t.closest<HTMLElement>('h3[data-fold-key]');
      return h && main.contains(h) ? h : null;
    };
    const onClick = (e: MouseEvent) => { const h = headOf(e); if (h) toggle(h); };
    const onKey = (e: KeyboardEvent) => { if (e.key !== 'Enter' && e.key !== ' ') return; const h = headOf(e); if (h) { e.preventDefault(); toggle(h); } };
    apply();
    const mo = new MutationObserver(apply);
    mo.observe(main, { childList: true, subtree: true });
    main.addEventListener('click', onClick); main.addEventListener('keydown', onKey);
    return () => { mo.disconnect(); main.removeEventListener('click', onClick); main.removeEventListener('keydown', onKey); };
  }, [page]);
}
/** Open or close every dropdown card on the page. */
export function foldAll(open: boolean) {
  document.querySelectorAll<HTMLElement>('main h3[data-fold-key]').forEach((h) => {
    h.parentElement!.dataset.fold = open ? 'open' : 'closed'; h.setAttribute('aria-expanded', String(open)); foldStore.set(h.dataset.foldKey!, open ? 'open' : 'closed');
  });
}
/** A dropdown group inside a card (a category of topics, a music family, a style pack). Remembers its state. */
export function FoldGroup({ id, title, count, extra, defaultOpen = false, children }: { id: string; title: React.ReactNode; count?: number; extra?: React.ReactNode; defaultOpen?: boolean; children: React.ReactNode }) {
  const k = `fold:${id}`;
  const [open, setOpen] = useState(() => { const v = foldStore.get(k); return v ? v === 'open' : defaultOpen; });
  const shown = open;
  return (
    <div className={`fold-group${shown ? ' open' : ''}`}>
      <button type="button" className="fold-head" aria-expanded={shown} onClick={() => { const v = !shown; setOpen(v); foldStore.set(k, v ? 'open' : 'closed'); }}>
        <span className="chev" aria-hidden />{title}{count != null && <span className="count">{count}</span>}{extra && <span className="fold-extra">{extra}</span>}
      </button>
      {shown && <div className="fold-body">{children}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ icons (stroke, 24px grid)
const ico = (d: React.ReactNode) => (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...p}>{d}</svg>
);
export const I = {
  home: ico(<><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /></>),
  check: ico(<path d="M5 12l5 5 9-10" />),
  film: ico(<><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></>),
  list: ico(<><path d="M8 6h13M8 12h13M8 18h13" /><circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" /></>),
  chart: ico(<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>),
  layers: ico(<><path d="M12 3l9 5-9 5-9-5 9-5z" /><path d="M3 13l9 5 9-5" /></>),
  wand: ico(<><path d="M15 4l5 5L9 20l-5-5L15 4z" /><path d="M5 3v3M3.5 4.5h3M19 15v3M17.5 16.5h3" /></>),
  shield: ico(<><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z" /></>),
  gear: ico(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></>),
  key: ico(<><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M17 6l3 3M14 9l2 2" /></>),
  plus: ico(<path d="M12 5v14M5 12h14" />),
  x: ico(<path d="M6 6l12 12M18 6L6 18" />),
  edit: ico(<><path d="M4 20h4L19 9l-4-4L4 16v4z" /></>),
  trash: ico(<><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>),
  play: ico(<path d="M7 4l13 8-13 8V4z" />),
  download: ico(<><path d="M12 4v11M7 10l5 5 5-5M4 20h16" /></>),
  copy: ico(<><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3" /></>),
  upload: ico(<><path d="M12 20V9M7 14l5-5 5 5M4 4h16" /></>),
  mic: ico(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0014 0M12 18v3" /></>),
  bolt: ico(<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />),
  refresh: ico(<><path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7" /></>),
  inbox: ico(<><path d="M3 13l3-8h12l3 8v6H3v-6z" /><path d="M3 13h5l1 3h6l1-3h5" /></>),
  clock: ico(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  pin: ico(<><path d="M9 4h6l-1 6 4 3H6l4-3-1-6zM12 13v8" /></>),
  eye: ico(<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>),
  test: ico(<><path d="M9 3h6M10 3v6L4 19a1.5 1.5 0 001.3 2h13.4a1.5 1.5 0 001.3-2L14 9V3" /></>),
  left: ico(<path d="M15 5l-7 7 7 7" />),
  right: ico(<path d="M9 5l7 7-7 7" />),
  search: ico(<><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>),
  menu: ico(<path d="M4 7h16M4 12h16M4 17h16" />),
  logout: ico(<><path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3" /><path d="M10 16l-4-4 4-4M6 12h10" /></>),
};

// ------------------------------------------------------------------ which AI runs the factory (owner, 15 Dec 2026:
// "if Antigravity is checking the reel, the page should say Antigravity, not Claude"). App keeps it current.
let chosenAI = { id: 'claude', name: 'Claude', draws: 'Antigravity' };
/** The short name of the AI that runs the factory now ("Claude", "Codex", "Antigravity", …). */
export const ai = () => chosenAI.name;
/** The AI that draws pictures for picture clips (the chosen AI when it can draw, else Antigravity). */
export const aiDraws = () => chosenAI.draws;
export function setAI(a: { id?: string; name?: string; draws?: string } | null | undefined) { if (a?.name) chosenAI = { id: a.id ?? chosenAI.id, name: a.name, draws: a.draws ?? chosenAI.draws }; }
