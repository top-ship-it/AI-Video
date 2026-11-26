import React from 'react';
import {Fx} from './core';
import * as E from './effects';

// All 24 effects from the "24 Video Effects" pack, by name, with brand copy passed as args.
type Arg = string | number | E.Card | [string, string] | [string, number];
export const EFFECT_LABELS: Record<string, string> = {
  'glass-widgets': 'Glass widgets', vertigo: 'Vertigo', orbit: 'Orbit', 'locked-on': 'Locked on', 'paper-cut': 'Paper cut',
  'glitter-spotlight': 'Glitter spotlight', 'backdrop-word': 'Backdrop word', 'digital-zoom': 'Digital zoom', 'rabbit-hole': 'Rabbit hole',
  'chat-ui': 'Chat UI', 'shadow-puppet': 'Shadow puppet', 'shortcut-rain': 'Shortcut rain', 'the-bill': 'The bill', 'reject-stamp': 'Reject stamp',
  'giant-captions': 'Giant captions', 'dot-reveal': 'Dot reveal', 'tier-list': 'Tier list', 'profile-wall': 'Profile wall', 'red-collage': 'Red collage',
  'phone-fan': 'Phone fan', scribble: 'Scribble', moody: 'Moody', countdown: 'Countdown', pullback: 'Pullback',
};

export function effectFor(effect: string, args: Arg[] = []): (c: Fx) => React.ReactNode {
  const a = args;
  const s = (i: number, d = '') => String(a[i] ?? d);
  switch (effect) {
    case 'glass-widgets': return E.glassWidgets(a as E.Card[]);
    case 'vertigo': return E.vertigo;
    case 'orbit': return E.orbit(a.map(String));
    case 'locked-on': return E.lockedOn(s(0, 'TARGET LOCKED'));
    case 'paper-cut': return E.paperCut(s(0, 'The Daily Shoot'));
    case 'glitter-spotlight': return E.glitterSpotlight(s(0, 'Top Grills'));
    case 'backdrop-word': return E.backdropWord(a.map(String));
    case 'digital-zoom': return E.digitalZoom;
    case 'rabbit-hole': return E.rabbitHole;
    case 'chat-ui': return E.chatUi(s(0), s(1), s(2));
    case 'shadow-puppet': return E.shadowPuppet;
    case 'shortcut-rain': return E.shortcutRain(a.map(String));
    case 'the-bill': return E.theBill(s(0), s(1), a[2] as unknown as [string, string][], a[3] as [string, string], s(4));
    case 'reject-stamp': return E.rejectStamp(s(0, 'REJECTED'), s(1, 'timeline'));
    case 'giant-captions': return E.giantCaptions(s(0), s(1));
    case 'dot-reveal': return E.dotReveal;
    case 'tier-list': return E.tierList(s(0), s(1));
    case 'profile-wall': return E.profileWall(s(0), a[1] as unknown as [string, number][]);
    case 'red-collage': return E.redCollage(s(0));
    case 'phone-fan': return E.phoneFan(a.map(String));
    case 'scribble': return E.scribble;
    case 'moody': return E.moody;
    case 'countdown': return E.countdown(Number(a[0] ?? 60), s(1));
    case 'pullback': return E.pullback(s(0), s(1));
    default: return E.moody;
  }
}
