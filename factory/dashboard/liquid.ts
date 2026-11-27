// Liquid-glass effects for the dashboard (pure DOM, no React):
// 1. the light inside a card / button follows the cursor (sets --mx / --my on the hovered element);
// 2. cards blur in and float up the first time they scroll into view, one after another.
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

document.addEventListener('pointermove', (e) => {
  if (document.documentElement.classList.contains('gl-glass')) return; // the WebGL glass draws its own cursor light
  const el = (e.target as HTMLElement | null)?.closest?.('.card, .btn') as HTMLElement | null;
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${e.clientX - r.left}px`);
  el.style.setProperty('--my', `${e.clientY - r.top}px`);
}, { passive: true });

if (!reduce && 'IntersectionObserver' in window) {
  const seen = new WeakSet<Element>();
  let batch = 0;
  const io = new IntersectionObserver((entries) => {
    entries.filter((e) => e.isIntersecting).forEach((e) => {
      const el = e.target as HTMLElement;
      el.style.transitionDelay = `${Math.min(batch++, 8) * 55}ms`;
      el.classList.add('in');
      io.unobserve(el);
      setTimeout(() => { el.style.transitionDelay = ''; }, 900);
    });
    requestAnimationFrame(() => { batch = 0; });
  }, { threshold: 0.08 });
  const scan = () => {
    document.querySelectorAll('.main .card:not(.modal)').forEach((el) => { // never popups: they have their own entrance
      if (seen.has(el)) return;
      seen.add(el);
      el.classList.add('reveal');
      io.observe(el);
      // safety net: if the browser never reports it on screen (background tab, print, old browser), show it anyway
      setTimeout(() => { if (!el.classList.contains('in')) { el.classList.add('in'); io.unobserve(el); } }, 1500);
    });
  };
  new MutationObserver(scan).observe(document.getElementById('root')!, { childList: true, subtree: true });
  scan();
}
