# Lumina

Windows Path of Exile 2 companion. Tauri 2 and Rust handle native windows, the explicit capture key, opt-in Client.txt and public GGG currency data. Vite and TypeScript provide the local dashboard and compact overlay.

- `pnpm install`, `pnpm check`, `pnpm test`, `pnpm tauri dev`, `pnpm setup`.
- `cargo test --manifest-path src-tauri/Cargo.toml` and `cargo fmt --manifest-path src-tauri/Cargo.toml --check`.
- `python scripts/prepare-art.py <source image>` rebuilds the WebP and Windows icon with Pillow. Assets are committed.
- Use only player-provided inputs, disclosed log reads, and supported data integrations. Keep game input manual and game internals untouched. Preserve observed vs inferred data throughout the UI.
- Keep the app responsive offline. Keep any currency estimate league-specific, timestamped and clearly historical. First release targets Windows keyboard/mouse and English item copy.
- Update version in package.json, src-tauri/Cargo.toml and src-tauri/tauri.conf.json before handing over a new installer. Publishing requires explicit approval.
