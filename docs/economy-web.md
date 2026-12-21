# PoE Ninja workspace

**PoE Ninja** is a full-bleed, isolated Windows WebView2 pane. The sidebar
links to **Economy**, **Builds**, **Passive Tree**, and **Account / Sign in**.
**Site menu** reveals poe.ninja's original navigation (such as language,
game, and other tools). The desktop sidebar also has Back, Reload, Search and three currency shortcuts. Retry repeats the requested section after a panel error. An unknown or conflicting item route returns to Economy. The overlay keeps its own navigation and currency shortcuts. No proxy is needed to view the website, and there is no extraction
of site prices or account data into Lumina.

Economy opens the first active league from poe.ninja's own league picker.
Lumina does not hardcode a league name or rely on an undocumented API. Users
can switch leagues using the site's regular selector. The ad filter covers
the embedded website only, not the user's browser or the official sign-in
page. We do not bypass provider security checks.

The regular pane is backed by a dedicated WebView2 profile under Lumina data
so the site may retain its own login session. The app does not copy or read
the regular browser's cookies, ask for credentials, or inject script into the
game's sign-in pages. The only off-site top-level routes allowed inside this
pane are explicitly listed official Path of Exile sign-in routes. There are
no Lumina capabilities, host objects, or web messaging in the pane. Separate
providers, external links and downloads are not silently opened. Some sites
or account providers may require the regular browser; a successful account
link requires the user to complete the site's sign-in.

Run the native unit tests matching `economy_` and the Playwright fixtures
`check-economy-web.py` and `check-economy-ad-cosmetics.py`. On Windows,
verify the actual current league, Builds, Passive Tree and the signed-out
account page from an isolated test profile before packaging.

Ad filtering is suspended on account and verification pages. Submit credentials only on the official provider page. An embedded browser cannot override Cloudflare or the provider’s sign-in decisions.
