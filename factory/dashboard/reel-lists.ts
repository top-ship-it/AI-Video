// Small views of the reel list for the dashboard. The full list (every reel's script, Flow shots, status history,
// stills…) is over 500 KB; the menu badges poll it every 30 s and a phone on mobile data felt it (owner, 14 Dec 2026).
// GET /api/reels?view=ids  → [{ id, status }] for badges and newer / older on a reel's page
// GET /api/reels?view=list → what the Reels list, its cards and the quick player show

/** Only what the menu badges and the reel page's newer / older buttons need. */
export const reelIds = (reels: any[]) => reels.map((r) => ({ id: r.id, status: r.status }));

/** A reel as the Reels list shows it: card, quick player, decision buttons and downloads. */
export function reelCard(r: any) {
  const sc = r.scorecard, pr = r.predicted;
  return {
    id: r.id, title: r.title, status: r.status, createdAt: r.createdAt, durationSec: r.durationSec, topic: r.topic, kind: r.kind,
    clipCount: r.clipCount, files: r.files, draft: r.draft, post: r.post,
    stills: (r.stills ?? []).slice(0, 1), // the card and quick player only ever show the first still
    ...(sc ? { scorecard: { overall: sc.overall, label: sc.label, verdict: sc.verdict } } : {}),
    ...(pr ? { predicted: { overall: pr.overall } } : {}),
  };
}

export function reelListView(reels: any[], view: string | null) {
  if (view === 'ids') return reelIds(reels);
  if (view === 'list') return reels.map(reelCard);
  return reels;
}
