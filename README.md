# dsh-release-notes

Preview the official release notes for a new DSH version by hovering over the desktop app's **Update** notice at the bottom left of the sidebar.

![Release notes hover preview](docs/screenshots/preview-en.png)

## Usage

1. Install and enable this plugin (via **Plugins** → install a local plugin, or point the installer at this directory).
2. When DSH shows the **Update** notice at the bottom left, hover over it.
3. Move the pointer into the popover and scroll with the wheel or trackpad to read the full notes. The popover has a capped height and scrolls internally.
4. Close it with the close button, `Escape`, or by moving the pointer away (focus inside the popover or on the button keeps it open for keyboard users). Keyboard focus on the **Update** button also opens it; press `↓` to move focus into the scrollable notes (or the close/retry button while loading or in an error), and `Tab` to enter the popover from the button.
5. Clicking the native **Update** button still performs the normal DSH update action. This plugin never intercepts or changes that click.

## Data source

Release notes come from DeepSeek Harness's official GitHub Releases Atom feed:

- [DeepSeek-Harness Releases](https://github.com/deepseek-ai/DeepSeek-Harness/releases)
- The Host fetches, caches, and parses `releases.atom`. The browser receives only allowlisted text, inline code, and `http(s)` links — never raw upstream HTML.
- Notes display the Chinese or English section matching DSH's current UI language. If the target version is missing from the recent feed or cannot be determined, the popover says so and shows the latest release.

## Behavior and limits

- Attaches to the footer's native update control when it shows a new version, download progress, ready-to-install, or retry state. The popover uses the independent `shell.overlay` seat and does not replace DSH's native settings UI or update button.
- The first open fetches the feed from GitHub (then caches it for about 2 minutes). Offline or upstream failures show an error with a **Retry** button.
- This is an independent third-party plugin. It does not modify DSH installation files or download/install updates.
- Desktop-only: ordinary browsers do not expose the desktop update notice.

## Development

- `index.js`: Host entry and same-origin `GET /api/dsh-release-notes/release` route.
- `release-notes.js`: Atom fetch, parsing, and allowlisted HTML-to-JSON conversion.
- `client.js`: `shell.overlay` hover popover and interactions.
- Run parser tests: `npm test` (or `node --test test/release-notes.test.js`)
