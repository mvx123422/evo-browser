# Evo Browser (Chromium / Zen-Style Desktop Edition)

A Chromium-based desktop browser inspired by **Zen Browser**, built with **Electron**, featuring:

- **Zen-style Vertical Sidebar:** Workspaces (*Personal*, *Work*, *Dev*) with mesh gradients, Essentials grid, **Compact Mode** (`Alt+C`), and side-by-side **Split View**.
- **Built-in Adblocker:** Powered by `@ghostery/adblocker-electron` (EasyList + EasyPrivacy) with live blocked counter and one-click toggle.
- **Real Chrome Extensions Manager:** Supports **Load unpacked** (real `manifest.json` loading via `session.loadExtension`), **Pack extension** (exports shareable `.evoext.zip`), **Update** (reloads from disk), **Site permissions**, and **Keyboard shortcuts**.
- **Built-in VPN / Proxy Gateway:** Routes browser traffic through any SOCKS5/HTTP proxy or local WireGuard tunnel via `session.setProxy()`.
- **Auto-Updates:** Configured with `electron-updater` + GitHub Actions CI/CD so installed copies automatically download and install new versions from GitHub Releases.

## Quick Start (Run Locally)

Make sure you have **Node.js 20+** installed:

```bash
npm install
npm start
```

## Build Installers for Users

```bash
npm run build:win    # Windows .exe (NSIS installer)
npm run build:mac    # macOS .dmg
npm run build:linux  # Linux .AppImage
```

## Enable Automatic Updates (GitHub Releases)

1. Open `package.json` and replace `"YOUR_GITHUB_USERNAME"` with your GitHub username.
2. Push this project to a GitHub repo named `evo-browser`.
3. Whenever you ship a new version:
   ```bash
   # bump "version" in package.json, e.g. to 1.0.1
   git tag v1.0.1
   git push origin main --tags
   ```
4. GitHub Actions (`.github/workflows/release.yml`) automatically builds the installers and publishes `latest.yml`.
5. Installed copies of Evo silently detect the update, download it in the background, and show a **Restart for v1.0.1** pill right in the sidebar.
