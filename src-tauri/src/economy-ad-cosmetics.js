// Cosmetic companion to the Economy pane's native ad-request filter.
// Top-level poe.ninja pane only. Preserve navigation, search, prices and charts.
(() => {
  if (window !== window.top || location.origin !== 'https://poe.ninja') return;
  const signInPage = () => /\/(?:account|login|auth|oauth2?|signin)(?:\/|$)/.test(location.pathname);
  const slot = [
    '[data-ad-slot]', 'ins.adsbygoogle', '[id^="ezoic-pub-ad-placeholder-"]',
    '#ezoic-pub-outstream-placeholder', '.ezoic-outstream', '.ezoic-ad-disclosure',
    '.ads:has(> [id^="ezoic-pub-ad-placeholder-"])',
    '.leaderboard-top:has(> #leaderboard-top.ads)', '.leaderboard-bottom:has(> #leaderboard-bottom.ads)',
    '[id^="ez-video-"]', '[id^="ez-video_"]', '[id^="ez-floater"]', '[id^="div-gpt-ad-"]',
    'iframe[title="Advertisement"]', 'iframe[title="advertisement"]',
    '[aria-label="Advertisement"]', '[aria-label="Advertisements"]',
    '[role="region"][aria-label="Video Player"]:has(iframe)',
  ].join(',');
  const standardLabel = /^(advertisement|advertisements|advertisement:\s*\d+:\d+)$/i;
  const protectedContent = 'main,nav,header,footer,table,svg,[role="table"],[role="search"],input,select';
  const originals = new WeakMap();
  const hide = el => {
    if (originals.has(el)) return;
    originals.set(el, [el.style.display, el.style.getPropertyPriority('display')]);
    el.dataset.luminaEconomyAd = '1';
    el.style.setProperty('display', 'none', 'important');
  };
  const restore = el => {
    const prior = originals.get(el);
    if (!prior) return;
    if (el.style.display === 'none') el.style.setProperty('display', ...prior);
    delete el.dataset.luminaEconomyAd;
    originals.delete(el);
  };
  const onlySlotContent = element => {
    if (element.matches(protectedContent) || element.querySelector(protectedContent)) return false;
    return [...element.childNodes].every(node => node.nodeType === 8 ||
      (node.nodeType === 3 && (!node.textContent.trim() || standardLabel.test(node.textContent.trim()))) ||
      (node.nodeType === 1 && (node.matches(slot) || node.matches('script,style,template') ||
        node.dataset.luminaEconomyAd === '1' ||
        (node.childElementCount === 0 && standardLabel.test(node.textContent.trim())))));
  };
  const labels = 'span,small,p,div';
  const marked = '[data-lumina-economy-ad]';
  const candidates = [slot, labels, marked].join(',');
  function inspect(el) {
    const label = !el.childElementCount && el.matches(labels) && standardLabel.test(el.textContent.trim());
    if (label || (el.matches(slot) && !el.matches(protectedContent) && !el.querySelector(protectedContent))) {
      hide(el);
      const parent = el.parentElement;
      if (parent?.matches('div,aside,section') && onlySlotContent(parent)) hide(parent);
    } else if (originals.has(el) && (!el.querySelector(marked) || !onlySlotContent(el))) {
      restore(el);
    }
  }
  const added = new Set();
  const changed = new Set();
  let skipped = signInPage();
  function scrub() {
    const skip = signInPage();
    if (skip !== skipped) {
      if (skip) document.querySelectorAll(marked).forEach(restore);
      else added.add(document.body);
      skipped = skip;
    }
    if (!skip) {
      for (const el of added) {
        if (!el.isConnected) continue;
        let parent = el.parentElement;
        while (parent && !added.has(parent)) parent = parent.parentElement;
        if (parent) continue;
        el.querySelectorAll(candidates).forEach(inspect);
        inspect(el);
      }
      for (const el of changed) {
        if (!el.isConnected) continue;
        inspect(el);
        // A previously empty ad wrapper can be reused for a table or search controls.
        for (let p = el.parentElement; p; p = p.parentElement) {
          if (originals.has(p) || p.matches('.leaderboard-top,.leaderboard-bottom,.ads,[role="region"]')) inspect(p);
        }
      }
    }
    added.clear();
    changed.clear();
  }
  let queued = false;
  const enqueue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; scrub(); });
  };
  function start() {
    added.add(document.body);
    scrub();
    new MutationObserver(changes => {
      for (const change of changes) {
        const el = change.type === 'characterData' ? change.target.parentElement : change.target;
        if (el) changed.add(el);
        for (const node of change.addedNodes) if (node.nodeType === 1) added.add(node);
      }
      enqueue();
    }).observe(document.body, {subtree: true, childList: true, characterData: true,
      attributeFilter: ['id','class','aria-label','data-ad-slot','title','role']});
    window.addEventListener('popstate', enqueue);
  }
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, {once: true});
})();
