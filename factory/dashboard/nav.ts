// The dashboard's pages, grouped like the work: what you do daily first, then what you make reels from, then the set-up.
// The computer shows them in the sidebar; a phone shows TABBAR in a bottom bar and everything under "More".
import type { I } from './ui';

export const NAV: { id: string; label: string; short?: string; icon: keyof typeof I; group: string }[] = [
  { id: 'overview', label: 'Overview', icon: 'home', group: 'Daily' },
  { id: 'reels', label: 'Reels', icon: 'film', group: 'Daily' },
  { id: 'reels/approved', label: 'Approved', icon: 'check', group: 'Daily' },
  { id: 'topics', label: 'Topic bank', short: 'Topics', icon: 'list', group: 'Daily' },
  { id: 'styles', label: 'Style Clone', icon: 'wand', group: 'Make reels' },
  { id: 'templates', label: 'Templates & looks', icon: 'layers', group: 'Make reels' },
  { id: 'music', label: 'Music', icon: 'play', group: 'Make reels' },
  { id: 'variety', label: 'Variety map', icon: 'chart', group: 'Make reels' },
  { id: 'facts', label: 'Brand facts', icon: 'shield', group: 'Set-up' },
  { id: 'engine', label: 'AI engine', icon: 'bolt', group: 'Set-up' },
  { id: 'automation', label: 'Automation', icon: 'gear', group: 'Set-up' },
  { id: 'keys', label: 'API keys', icon: 'key', group: 'Set-up' },
  { id: 'logs', label: 'Usage & logs', icon: 'clock', group: 'Set-up' },
];

/** Phone bottom bar: the four daily pages (the fifth button, "More", opens every page with its name). */
export const TABBAR = ['overview', 'reels', 'reels/approved', 'topics'];
