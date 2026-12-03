# Lumina

Windows Path of Exile 2 companion. Tauri 2 and Rust handle native windows, the explicit capture key, opt-in Client.txt and public GGG currency data. Vite and TypeScript provide the local dashboard and compact overlay.

- `pnpm install`, `pnpm check`, `pnpm test`, `pnpm tauri dev`, `pnpm setup`.
- `pwsh -File scripts/check.ps1` runs local TypeScript and Rust checks without building an installer.
- `cargo test --manifest-path src-tauri/Cargo.toml` and `cargo fmt --manifest-path src-tauri/Cargo.toml --check`.
- `python scripts/prepare-art.py --help` lists the Pillow commands for rebuilding the committed artwork and Windows icon.
- Use only player-provided inputs, disclosed log reads, and supported data integrations. Keep game input manual and game internals untouched. Preserve observed vs inferred data throughout the UI.
- The inspector is created on first use. Keep its windows non-activating, clipboard reads one per manual shortcut, and log reads event-driven. No overlay data should be needed at startup.
- Keep the app responsive offline. Keep any currency estimate league-specific, timestamped and clearly historical. First release targets Windows keyboard/mouse and English item copy.
- Update version in package.json, src-tauri/Cargo.toml and src-tauri/tauri.conf.json before handing over a new installer. Publishing requires explicit approval.

0.1.1 audit verified per-user install, 0.1.0 upgrade, normal quit, uninstall, and the loaded official exchange feed plus disk cache. Confirm windowed/borderless focus and game frame times on a live client before claiming gameplay coverage. Target-specific dependency audits may report non-Windows crates present in Cargo.lock.

0.1.2 keeps a gear baseline and thresholds per item class, and manual campaign checkmarks per character. Preserve migration from the shared lumina.v1 storage key. The Field Guide remains curated Early Access content until PoE2 1.0 data can be checked.

0.1.3 puts shared tokens in `src/theme.css`, the illustrated dashboard shell in `src/shell.css` and shared tool and inspector components in `src/styles.css`. Keep dashboard illustrations scoped to their elements so the inspector loads none of the large WebP assets. Check the compact rail at 680 px and the inspector at 428 px after layout changes.

0.1.4 bundles a read-only PoE2 catalog and a local PoB2 worker. Run `pnpm catalog` and `pnpm pob:stage` before direct Cargo builds on a fresh checkout. The economy proxy is optional and hosted separately. Keep quotes scoped to the configured proxy, league and category. See `docs/intelligence.md` for pins, settings and verification.

0.1.5 uses PoB2’s calculator baseline for gear swaps and checks attributes with the replaced slot empty. Keep empty active slots available for simulations. Market freshness uses observation time and provider warnings. HTTP cache expiry determines when a refresh revalidates the snapshot. Keep the legacy economy cache readable when its origin and scope match.

0.1.6 listens for Windows foreground changes only during in-game captures and while their inspector is open. Keep hook registration and cleanup on the Windows event-loop thread. Journal events update the current session’s rendered totals and timeline without replacing editable controls.

0.1.7 loads the dashboard and native inspector through separate entry modules. Workbench quick inspection uses the manual paste event and treats partial pastes as normal edits. Keep recent copies in their bounded local key and leave transient overlay results out until the player opens them in Workbench. Share risk rules across the inspector, Workbench and Field Guide. Use the dashboard’s confirmation dialog for saved data changes because the native runtime restricts system dialogs.

0.1.8 keys manual gear baselines and threshold settings by item class and slot. Read older baselines into slot 1. Keep saved comparison choices by class and treat inspector slot changes as temporary until the player opens Workbench.

0.1.9 adds explicit Workbench price checks and PoE2DB plus poe.ninja browser references. Preserve provider `detailsId` separately from the quote ID. Keep inspector price checks local and match uncut gems by their copied level. Verify external site paths before adding shortcuts.

0.1.10 uses a registered GGG public OAuth client for session-only account data. Keep tokens in Rust memory. Use the documented PoE2 routes and keep filter permissions optional. See `docs/intelligence.md` for approved client configuration.
