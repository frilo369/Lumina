# Retired Lumina workspaces

Do not restore Exchange, Atlas Desk, Session Journal, or the old Lumina Build
Planner unless the project owner explicitly requests it. Their code,
configuration, and historical records are not deleted. Item Price Check,
Field Guide, Lumina Craft, currency context in the overlay, and other shared
engines remain available. Labels and app navigation should not advertise
the retired workspaces. New Journal entries are not added while it is retired.

PoE Ninja replaces the Exchange workspace. Leaving that tab hides the
native WebView2 pane instead of destroying it, preserving filters, selected
pages, scroll position and in-browser navigation for the running app.
The profile keeps regular website cookies, but Lumina does not save URLs or
sign-in callback data to reopen at the next app launch.

Build Planner uses the real bundled themed Path of Building 2 editor.
The old dashboard interface and its independent saves remain in place in
the source. Do not convert, overwrite, or delete any old builds automatically.
Lumina prepares the offline archive in the background on an empty profile. It leaves migrations and existing editor files alone until you open Build Planner. Only opening that tab starts the hidden Lumina-owned editor process. The dashboard stays visible while the editor loads, then yields the planner area after the docked renderer has completed frames at a stable size. Build Planner is embedded-only: if docking is unavailable, show the reason and allow retry without opening a separate window. Quit from the tray or title bar requests a normal close of the Lumina-owned editor and waits for the process. If a build needs saving, Lumina brings Build Planner forward and can finish quitting after the editor exits. Setup never force-closes Lumina. An already-running editor from an older copy is not adopted or terminated.

Lumina opens maximized with the standard Windows title bar and taskbar. Use the title bar to restore, maximize, minimize or close the dashboard. The game overlay keeps its own window behavior.

Run `pwsh -File scripts/smoke-windows.ps1 -Mode editor` against a release executable with Python and Pillow available. The test uses an isolated profile, checks the themed tab pixels in the full Lumina client, switches to Skills and verifies the same session after navigation, restore, maximize and Retry. The test also checks for visible startup windows, samples blank frames during launch, dispatches the disposable tray’s Quit command and checks process exit before relaunch. Pass `-KeepProfile` to retain the images, frame sheets and timing CSVs. Cold and warm timings run from the sidebar click to the first sampled themed tab underline.

While panning, the themed inspector keeps its last node and the tree skips hover hit-testing. Skills uses the original type-to-search picker and DPS ranking, with shorter ranking slices while the picker is open. Press Ctrl+F in Skills to focus the next editable gem slot (or select the text in the currently focused slot). The search stays intact during redraws and the skill-set menu is rebuilt only when its labels change. Only the shipped planner modules are refreshed in place; builds and settings are separate.
