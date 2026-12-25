// Presentation only. No account data is read, injected into Lumina, or transferred.
(() => {
  if (window !== window.top || location.origin !== 'https://poe.ninja') return;
  let showMenu = false;
  let frame = 0;
  let pendingLeagueChoice = location.pathname.replace(/\/$/, '') === '/poe2/economy';
  // Only open the site's own first live league, never infer a league slug.
  const currencyRoute = /^\/poe2\/economy\/[^/]+\/currency\/?$/;
  function sync() {
    frame = 0;
    const nav = document.querySelector('header nav[aria-label="primary"]');
    const header = nav?.closest('header');
    if (header && !header.querySelector('main, article, table')) {
      if (showMenu) header.style.removeProperty('display');
      else header.style.setProperty('display', 'none', 'important');
    }
    if (!pendingLeagueChoice || location.pathname.replace(/\/$/, '') !== '/poe2/economy') return;
    const available = [...document.querySelectorAll('a[href]')].find(a => {
      if (a.closest('header,footer,nav') || !/(?:^|\s)Active(?:\s|$)/.test(a.innerText)) return false;
      let url;
      try { url = new URL(a.href, location.href); } catch { return false; }
      return !url.username && !url.password && url.origin === location.origin && currencyRoute.test(url.pathname);
    });
    if (available) {
      pendingLeagueChoice = false;
      location.replace(available.href);
    }
  }
  function findSearchTarget() {
    const inputs = [...document.querySelectorAll('input[type="search"], input[placeholder*="Search" i], input[aria-label*="Search" i], [role="search"] input')];
    const visible = inputs.filter(el => {
      if (!['search', 'text'].includes(el.type) || el.disabled || el.readOnly ||
          el.closest('[inert], [aria-hidden="true"]') || getComputedStyle(el).visibility !== 'visible') return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    return visible.find(el => el.closest('main, [role="main"]')) ?? visible[0];
  }
  function focusSearch() {
    let target = findSearchTarget();
    if (!target && !showMenu) {
      showMenu = true;
      sync();
      target = findSearchTarget();
    }
    if (!target) return;
    target.scrollIntoView({ block: 'nearest' });
    target.focus();
    target.select();
  }
  function queue() { if (!frame) frame = requestAnimationFrame(sync); }
  window.addEventListener('lumina-poe-ninja-site-menu', () => { showMenu = !showMenu; sync(); });
  window.addEventListener('lumina-poe-ninja-focus-search', focusSearch);
  function mount() {
    sync();
    new MutationObserver(queue).observe(document.body, { childList:true, subtree:true, characterData:true });
  }
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount, { once:true });
})();
