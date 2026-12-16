# MovieStore

![Windows](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?style=for-the-badge&logo=windows&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-45.7.0-47848F?style=for-the-badge&logo=electron&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-24%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![CSS3](https://img.shields.io/badge/CSS3-Glassmorphism-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![FFmpeg](https://img.shields.io/badge/FFmpeg-Static%205.3.0-007808?style=for-the-badge&logo=ffmpeg&logoColor=white)
![VLC](https://img.shields.io/badge/Fallback-VLC%20Player-FF8800?style=for-the-badge&logo=vlcmediaplayer&logoColor=white)
![License](https://img.shields.io/badge/License-ISC-96f105?style=for-the-badge)

![MovieStore Logo](favicon_io/android-chrome-192x192.png)

**A sleek, local-first Windows desktop media library and video player built with Electron.**

MovieStore turns your local `Series and Movies` folder into a clean, frosted-glass desktop storefront—complete with real video frame thumbnails, an in-app theater player with surround-sound audio decoding and subtitles, and seamless VLC Player fallback.

---

## Features

- **Folder-First Library Browser**: Displays top-level folders from your configured library directory using dark frosted glass cards (`#96f105` accent), live search filtering, and a transparent breadcrumb path bar (`Series and Movies > Folder`).
- **Automatic Video Frame Snapshots**: Extracts real video thumbnails directly via Windows Shell (`nativeImage.createThumbnailFromPath`) with in-memory caching, falling back to `main bg.jpg` only when a frame is unavailable.
- **Built-In Video Player**:
  - **Surround Sound Support (`E-AC3`, `AC3`, `DTS`)**: Probes each file with `ffmpeg-static`. When a codec isn't decoded natively by Chromium, MovieStore streams real-time stereo MP3 audio over a local `127.0.0.1` HTTP server synchronized with `<video>` playback and seeking.
  - **Subtitles & Captions**: Automatically loads the first matching external or embedded subtitle track (`SubRip`, `.srt`, `.vtt`, `.ass`, `.ssa`) converted to WebVTT with a transparent background, elevated positioning, and persistent **S / M / L / XL** size presets.
  - **Centered Transport Controls**: Auto-hiding centered playback bar (`Previous`, `Rewind 10s`, `Play/Pause`, `Forward 10s`, `Next`) with cumulative skip feedback (`+10s`, `+20s`, `-10s`) and draggable seek preview.
  - **True Borderless Fullscreen**: Uses Electron's native `BrowserWindow.setFullScreen` so Windows title bar buttons are completely hidden.
- **VLC Player Integration**:
  - Automatic fallback to VLC if the built-in player encounters an unsupported video format.
  - Right-click any video card and choose **Play with VLC**.
- **Library Management & Live Sync**:
  - Create new folders directly from the **Add Folder** button in the top bar.
  - Delete files (trash icon on cards) or folders (right-click **Delete Folder**) safely to the Windows Recycle Bin after confirmation.
  - Watches your library directory with `fs.watch` so new downloads and folders appear automatically.

---

## Supported Formats

| Type | Formats |
| :--- | :--- |
| **Video Files** | `.mp4`, `.mkv`, `.avi`, `.mov`, `.webm`, `.m4v`, `.wmv`, `.flv`, `.ts`, `.mpg`, `.mpeg` |
| **Subtitles** | Embedded text tracks (`subrip`/`ass`/`mov_text`) & external `.srt`, `.vtt`, `.ass`, `.ssa` |
| **Ignored Partial / System Files** | `desktop.ini`, `Thumbs.db`, `.DS_Store`, `.fdmdownload`, `.part`, `.crdownload`, `.tmp` |

---

## Player Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `Space` or `K` | Play / Pause |
| `Left Arrow` or `J` | Rewind 10 seconds |
| `Right Arrow` or `L` | Forward 10 seconds |
| `Up Arrow` / `Down Arrow` | Increase / Decrease volume |
| `M` | Mute / Unmute |
| `F` or Double-Click | Toggle true fullscreen |
| `Esc` | Exit fullscreen (when in fullscreen) |

---

## Configuration (`.env`)

MovieStore reads its library location from your local `.env` file (excluded from Git via `.gitignore`). Use `.env.example` as a starting template:

```env
MOVIESTORE_LIBRARY_PATH=C:\Users\YourName\Desktop\Series and Movies
```

Optional environment variable if VLC is installed in a custom location:

```env
MOVIESTORE_VLC_PATH=C:\Path\To\vlc.exe
```

If `MOVIESTORE_VLC_PATH` is not set, MovieStore automatically checks standard Windows install locations (`Program Files`, `Program Files (x86)`, and `%LOCALAPPDATA%\Programs\VideoLAN\VLC\vlc.exe`), or falls back to the Windows default media player.

---

## Installing & Running on Windows

### Prerequisites

1. **Windows 10 or Windows 11** (64-bit).
2. **Node.js (v20 or newer, v24 recommended)** — download from [nodejs.org](https://nodejs.org/).
3. **VLC Media Player (Optional, recommended for fallback)** — download from [videolan.org](https://www.videolan.org/vlc/).

### Option 1: Run from Source (Development Mode)

1. Clone the repository and enter the `MovieStore` folder in **PowerShell**:
   ```powershell
   git clone https://github.com/richard-thiongo/MovieStore.git
   cd MovieStore
   ```

2. Install dependencies:
   ```powershell
   npm install
   ```

3. **Important for npm v11+**: If npm skips package install scripts (`allow-scripts` warning), run the `electron` and `ffmpeg-static` binary installers once:
   ```powershell
   node .\node_modules\electron\install.js
   node .\node_modules\ffmpeg-static\install.js
   ```

4. Create your local `.env` from `.env.example` and set your media folder path:
   ```powershell
   Copy-Item .env.example .env
   ```
   Edit `.env`:
   ```env
   MOVIESTORE_LIBRARY_PATH=C:\Users\YourName\Desktop\Series and Movies
   ```

5. Start MovieStore:
   ```powershell
   npm start
   ```
   > **Note:** `npm start` runs `node scripts/start.js`, which clears `ELECTRON_RUN_AS_NODE` if launched from an IDE terminal so Electron always opens as a desktop window.

---

### Option 2: Build & Install the Windows `.exe` Installer

You can package MovieStore into a standalone Windows NSIS installer (`.exe`) with the `MovieStore` app icon (`favicon_io/favicon.ico`) and Start Menu / Desktop shortcuts.

1. Complete steps 1–4 from **Option 1** above.
2. Build the Windows installer:
   ```powershell
   npm run build:win
   ```
3. Once finished, open the `dist` folder:
   ```powershell
   explorer .\dist
   ```
4. Double-click the generated installer (e.g. `MovieStore Setup 1.0.0.exe`) and follow the Windows setup wizard to install MovieStore onto your PC.

> **Tip for packaged builds:** Set `MOVIESTORE_LIBRARY_PATH` in your local `.env` before building, or configure `MOVIESTORE_LIBRARY_PATH` as a Windows User/System Environment Variable so the installed app reads your path dynamically.

---

## Project Structure

```text
MovieStore/
├── favicon_io/                 # App icons (.ico for Windows exe/window, 192x192 & 512x512 logos)
├── scripts/
│   └── start.js                # Clean Electron launcher (unsets ELECTRON_RUN_AS_NODE)
├── src/
│   ├── main.js                 # Electron main process, IPC, fs.watch, FFmpeg stream & VLC fallback
│   ├── preload.js              # Sandboxed contextBridge API exposed to renderer
│   ├── index.html              # App layout, modals, context menus, and player overlay
│   ├── styles.css              # Dark glassmorphism UI (#96f105 primary accent) & cue styling
│   └── renderer.js             # Folder navigation, thumbnail loader, player & subtitle logic
├── .env.example                # Sample environment template (copy to .env locally)
├── .gitignore                  # Excludes node_modules, dist, and local .env files
├── main bg.jpg                 # Main background & fallback snapshot image
└── package.json                # Dependencies, scripts, and electron-builder NSIS config
```

---

## Security Architecture

- `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true` are enabled on the Electron `BrowserWindow`.
- All filesystem operations (`library:scan`, `library:get-thumbnail`, `library:create-folder`, `library:delete-item`, `library:open-in-vlc`, and `/audio` streaming) validate that target paths reside inside `MOVIESTORE_LIBRARY_PATH`.
- Deletions use `shell.trashItem()` so removed videos and folders go to the Windows Recycle Bin instead of being wiped irreversibly.
