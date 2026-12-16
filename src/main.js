const { app, BrowserWindow, Menu, ipcMain, shell, nativeImage, dialog } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const fsp = require('fs/promises');
const http = require('http');
const path = require('path');
const { pathToFileURL } = require('url');
const ffmpegRawPath = require('ffmpeg-static');

const FFMPEG_PATH = ffmpegRawPath ? ffmpegRawPath.replace('app.asar', 'app.asar.unpacked') : null;
const DEFAULT_LIBRARY_ROOT = 'C:\\Users\\thion\\Desktop\\Series and Movies';

function loadEnvFile() {
  const candidates = [
    path.join(__dirname, '..', '.env'),
    path.join(process.cwd(), '.env')
  ];

  for (const envPath of candidates) {
    try {
      if (!fs.existsSync(envPath)) continue;
      const content = fs.readFileSync(envPath, 'utf8');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).trim();
        let value = line.slice(eqIdx + 1).trim();
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1);
        }
        if (!(key in process.env)) {
          process.env[key] = value;
        }
      }
      break;
    } catch {
      // Fall back to existing env or default
    }
  }
}

loadEnvFile();

const APP_ID = 'com.moviestore.desktop';
const ICON_PATH = path.join(__dirname, '..', 'favicon_io', 'favicon.ico');
const LIBRARY_ROOT = path.resolve(process.env.MOVIESTORE_LIBRARY_PATH || DEFAULT_LIBRARY_ROOT);

const VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.mkv',
  '.avi',
  '.mov',
  '.webm',
  '.m4v',
  '.wmv',
  '.flv',
  '.ts',
  '.mpg',
  '.mpeg'
]);

const SUBTITLE_EXTENSIONS = new Set(['.srt', '.vtt', '.ass', '.ssa']);
const NATIVE_AUDIO_CODECS = new Set([
  'aac',
  'mp3',
  'mp3float',
  'opus',
  'vorbis',
  'flac',
  'pcm_s16le',
  'pcm_s24le',
  'pcm_f32le',
  'pcm_u8'
]);

const IGNORED_NAMES = new Set(['desktop.ini', 'thumbs.db', '.ds_store']);
const INVALID_FOLDER_CHARS = /[<>:"/\\|?*\x00-\x1f]/;
const thumbnailCache = new Map();

let mainWindowRef = null;
let mediaServer = null;
let mediaServerPort = 0;

if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID);
}

function isInsideLibrary(targetPath) {
  const resolvedRoot = path.resolve(LIBRARY_ROOT);
  const resolvedTarget = path.resolve(targetPath);
  const rootPrefix = resolvedRoot.endsWith(path.sep)
    ? resolvedRoot
    : resolvedRoot + path.sep;
  return (
    resolvedTarget.toLowerCase() === resolvedRoot.toLowerCase() ||
    resolvedTarget.toLowerCase().startsWith(rootPrefix.toLowerCase())
  );
}

function isChildOfLibrary(targetPath) {
  const resolvedRoot = path.resolve(LIBRARY_ROOT);
  const resolvedTarget = path.resolve(targetPath);
  const rootPrefix = resolvedRoot.endsWith(path.sep)
    ? resolvedRoot
    : resolvedRoot + path.sep;
  return (
    resolvedTarget.toLowerCase() !== resolvedRoot.toLowerCase() &&
    resolvedTarget.toLowerCase().startsWith(rootPrefix.toLowerCase())
  );
}

function isVideoFile(fileName) {
  const lower = fileName.toLowerCase();
  if (IGNORED_NAMES.has(lower) || lower.startsWith('.')) {
    return false;
  }
  const ext = path.extname(lower);
  return VIDEO_EXTENSIONS.has(ext);
}

function parseMediaMeta(fileName) {
  const ext = path.extname(fileName);
  const stem = fileName.slice(0, fileName.length - ext.length);
  const normalized = stem.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
  const episodeMatch = normalized.match(/\b(S\d{1,2}E\d{1,3})\b/i);
  const qualityMatch = normalized.match(/\b(2160p|4K|1080p|720p|480p)\b/i);

  let cleanTitle = normalized;
  if (qualityMatch) {
    cleanTitle = normalized.slice(0, qualityMatch.index).trim();
  }
  cleanTitle = cleanTitle.replace(/[-\s]+$/, '').trim() || stem;

  return {
    title: cleanTitle,
    episode: episodeMatch ? episodeMatch[1].toUpperCase() : null,
    quality: qualityMatch ? qualityMatch[1].toUpperCase() : null,
    extension: ext.replace('.', '').toUpperCase()
  };
}

async function collectVideosRecursively(dirPath) {
  const entries = await fsp.readdir(dirPath, { withFileTypes: true });
  const videos = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.') || IGNORED_NAMES.has(entry.name.toLowerCase())) {
      continue;
    }

    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const nested = await collectVideosRecursively(fullPath);
      videos.push(...nested);
    } else if (entry.isFile() && isVideoFile(entry.name)) {
      const stat = await fsp.stat(fullPath);
      const meta = parseMediaMeta(entry.name);
      videos.push({
        fileName: entry.name,
        path: fullPath,
        sizeBytes: stat.size,
        modifiedAt: stat.mtimeMs,
        ...meta
      });
    }
  }

  videos.sort((a, b) => a.fileName.localeCompare(b.fileName, undefined, { numeric: true }));
  return videos;
}

async function scanLibrary() {
  try {
    const stat = await fsp.stat(LIBRARY_ROOT);
    if (!stat.isDirectory()) {
      return { rootPath: LIBRARY_ROOT, exists: false, folders: [], rootMovies: [] };
    }
  } catch {
    return { rootPath: LIBRARY_ROOT, exists: false, folders: [], rootMovies: [] };
  }

  const entries = await fsp.readdir(LIBRARY_ROOT, { withFileTypes: true });
  const folders = [];
  const rootMovies = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.') || IGNORED_NAMES.has(entry.name.toLowerCase())) {
      continue;
    }

    const fullPath = path.join(LIBRARY_ROOT, entry.name);
    if (entry.isDirectory()) {
      const folderStat = await fsp.stat(fullPath);
      const movies = await collectVideosRecursively(fullPath);
      const latestMovieTime = movies.reduce(
        (maxTime, movie) => Math.max(maxTime, movie.modifiedAt || 0),
        folderStat.mtimeMs
      );
      folders.push({
        name: entry.name,
        path: fullPath,
        lastModifiedAt: latestMovieTime,
        movies
      });
    } else if (entry.isFile() && isVideoFile(entry.name)) {
      const fileStat = await fsp.stat(fullPath);
      const meta = parseMediaMeta(entry.name);
      rootMovies.push({
        fileName: entry.name,
        path: fullPath,
        sizeBytes: fileStat.size,
        modifiedAt: fileStat.mtimeMs,
        ...meta
      });
    }
  }

  folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  rootMovies.sort((a, b) => a.fileName.localeCompare(b.fileName, undefined, { numeric: true }));

  return {
    rootPath: LIBRARY_ROOT,
    exists: true,
    folders,
    rootMovies
  };
}

function startMediaServer() {
  return new Promise((resolve) => {
    if (mediaServer && mediaServerPort) {
      resolve(mediaServerPort);
      return;
    }

    mediaServer = http.createServer((req, res) => {
      const urlObj = new URL(req.url, 'http://127.0.0.1');
      if (urlObj.pathname !== '/audio' || !FFMPEG_PATH) {
        res.writeHead(404);
        res.end();
        return;
      }

      const filePath = urlObj.searchParams.get('path');
      const startSec = Number(urlObj.searchParams.get('start') || '0');
      if (!filePath || !isInsideLibrary(filePath) || !fs.existsSync(filePath)) {
        res.writeHead(403);
        res.end();
        return;
      }

      const args = ['-hide_banner', '-loglevel', 'error'];
      if (Number.isFinite(startSec) && startSec > 0.05) {
        args.push('-ss', startSec.toFixed(3));
      }
      args.push(
        '-i',
        path.resolve(filePath),
        '-vn',
        '-ac',
        '2',
        '-ar',
        '48000',
        '-c:a',
        'libmp3lame',
        '-b:a',
        '192k',
        '-f',
        'mp3',
        'pipe:1'
      );

      res.writeHead(200, {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-store'
      });

      const ffProc = spawn(FFMPEG_PATH, args, { windowsHide: true });
      ffProc.stdout.pipe(res);

      const cleanup = () => {
        if (!ffProc.killed) {
          ffProc.kill();
        }
      };

      req.on('close', cleanup);
      res.on('close', cleanup);
      ffProc.on('error', () => {
        if (!res.writableEnded) res.end();
      });
    });

    mediaServer.listen(0, '127.0.0.1', () => {
      const addr = mediaServer.address();
      mediaServerPort = addr && typeof addr === 'object' ? addr.port : 0;
      resolve(mediaServerPort);
    });
  });
}

function runFfmpegProbe(targetPath) {
  return new Promise((resolve) => {
    if (!FFMPEG_PATH) {
      resolve('');
      return;
    }

    const proc = spawn(FFMPEG_PATH, ['-hide_banner', '-i', targetPath], {
      windowsHide: true
    });

    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    proc.on('close', () => resolve(stderr));
    proc.on('error', () => resolve(''));
  });
}

function convertSubtitleToVtt(args) {
  return new Promise((resolve, reject) => {
    if (!FFMPEG_PATH) {
      reject(new Error('FFmpeg is not available.'));
      return;
    }

    const proc = spawn(FFMPEG_PATH, ['-hide_banner', '-loglevel', 'error', ...args], {
      windowsHide: true
    });

    const chunks = [];
    let errText = '';
    proc.stdout.on('data', (chunk) => chunks.push(chunk));
    proc.stderr.on('data', (chunk) => {
      errText += chunk.toString('utf8');
    });

    proc.on('close', (code) => {
      if (code === 0 && chunks.length > 0) {
        resolve(Buffer.concat(chunks).toString('utf8'));
      } else {
        reject(new Error(errText.trim() || 'Could not convert subtitle track.'));
      }
    });
    proc.on('error', (err) => reject(err));
  });
}

async function findExternalSubtitles(videoPath) {
  const dir = path.dirname(videoPath);
  const videoStem = path.basename(videoPath, path.extname(videoPath)).toLowerCase();
  try {
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    const subs = [];
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!SUBTITLE_EXTENSIONS.has(ext)) continue;
      const subPath = path.join(dir, entry.name);
      const stem = entry.name.slice(0, entry.name.length - ext.length).toLowerCase();
      const matchesVideo = stem === videoStem || stem.startsWith(videoStem);
      subs.push({
        label: entry.name,
        path: subPath,
        matchesVideo
      });
    }
    subs.sort((a, b) => Number(b.matchesVideo) - Number(a.matchesVideo) || a.label.localeCompare(b.label));
    return subs;
  } catch {
    return [];
  }
}

let libraryWatcher = null;
let watchTimer = null;

function setupLibraryWatcher(mainWindow) {
  if (libraryWatcher) {
    libraryWatcher.close();
    libraryWatcher = null;
  }

  try {
    if (!fs.existsSync(LIBRARY_ROOT)) {
      return;
    }
    libraryWatcher = fs.watch(LIBRARY_ROOT, { recursive: true }, () => {
      clearTimeout(watchTimer);
      watchTimer = setTimeout(() => {
        if (!mainWindow.isDestroyed()) {
          mainWindow.webContents.send('library:changed');
        }
      }, 400);
    });
  } catch {
    // Non-fatal if recursive watching is unavailable
  }
}

function createMainWindow() {
  const mainWindow = new BrowserWindow({
    title: 'MovieStore',
    width: 1280,
    height: 800,
    minWidth: 940,
    minHeight: 620,
    backgroundColor: '#0c1208',
    icon: ICON_PATH,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindowRef = mainWindow;
  Menu.setApplicationMenu(null);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('enter-full-screen', () => {
    if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:fullscreen-changed', true);
    }
  });

  mainWindow.on('leave-full-screen', () => {
    if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:fullscreen-changed', false);
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  setupLibraryWatcher(mainWindow);
}

ipcMain.handle('library:scan', async () => {
  return scanLibrary();
});

ipcMain.handle('library:get-thumbnail', async (_event, targetPath) => {
  if (typeof targetPath !== 'string' || !isInsideLibrary(targetPath)) {
    return null;
  }

  try {
    const stat = await fsp.stat(targetPath);
    const cacheKey = `${targetPath}:${stat.mtimeMs}`;
    if (thumbnailCache.has(cacheKey)) {
      return thumbnailCache.get(cacheKey);
    }

    const image = await nativeImage.createThumbnailFromPath(targetPath, {
      width: 480,
      height: 270
    });

    if (!image || image.isEmpty()) {
      return null;
    }

    const dataUrl = `data:image/jpeg;base64,${image.toJPEG(85).toString('base64')}`;
    thumbnailCache.set(cacheKey, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
});

ipcMain.handle('library:create-folder', async (_event, rawName) => {
  if (typeof rawName !== 'string') {
    return { ok: false, error: 'Please enter a folder name.' };
  }

  const name = rawName.trim();
  if (!name || name === '.' || name === '..') {
    return { ok: false, error: 'Please enter a valid folder name.' };
  }

  if (INVALID_FOLDER_CHARS.test(name) || /[. ]$/.test(name)) {
    return {
      ok: false,
      error: 'Folder name cannot contain < > : " / \\ | ? * or end with a dot.'
    };
  }

  const targetPath = path.join(LIBRARY_ROOT, name);
  if (!isChildOfLibrary(targetPath)) {
    return { ok: false, error: 'Invalid folder location.' };
  }

  try {
    await fsp.access(targetPath);
    return { ok: false, error: `Folder "${name}" already exists.` };
  } catch {
    // Does not exist yet, safe to create
  }

  try {
    await fsp.mkdir(targetPath);
    return { ok: true, name, path: targetPath };
  } catch (err) {
    return { ok: false, error: err.message || 'Could not create folder.' };
  }
});

ipcMain.handle('library:delete-item', async (_event, targetPath) => {
  if (typeof targetPath !== 'string' || !isChildOfLibrary(targetPath)) {
    return { ok: false, error: 'Cannot delete items outside the MovieStore library folder.' };
  }

  try {
    await shell.trashItem(path.resolve(targetPath));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message || 'Could not delete item.' };
  }
});

function findVlcExecutable() {
  const candidates = [
    process.env.MOVIESTORE_VLC_PATH,
    'C:\\Program Files\\VideoLAN\\VLC\\vlc.exe',
    'C:\\Program Files (x86)\\VideoLAN\\VLC\\vlc.exe',
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'Programs', 'VideoLAN', 'VLC', 'vlc.exe')
      : null
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

ipcMain.handle('library:get-media-url', async (_event, targetPath) => {
  if (typeof targetPath !== 'string' || !isInsideLibrary(targetPath)) {
    return null;
  }
  return pathToFileURL(path.resolve(targetPath)).href;
});

ipcMain.handle('library:probe-media', async (_event, targetPath) => {
  if (typeof targetPath !== 'string' || !isInsideLibrary(targetPath)) {
    return null;
  }

  const resolvedPath = path.resolve(targetPath);
  const [probeOutput, externalSubtitles, port] = await Promise.all([
    runFfmpegProbe(resolvedPath),
    findExternalSubtitles(resolvedPath),
    startMediaServer()
  ]);

  const audioMatch = probeOutput.match(/Stream #0:\d+(?:\([^)]*\))?: Audio:\s*([a-zA-Z0-9_]+)/);
  const audioCodec = audioMatch ? audioMatch[1].toLowerCase() : null;
  const needsTranscodedAudio = Boolean(audioCodec && !NATIVE_AUDIO_CODECS.has(audioCodec));

  const embeddedSubtitles = [];
  const subRegex = /Stream #0:(\d+)(?:\(([^)]+)\))?: Subtitle:\s*([^\r\n]+)/g;
  let match;
  let subNumber = 1;
  while ((match = subRegex.exec(probeOutput)) !== null) {
    const streamIndex = Number(match[1]);
    const lang = match[2] ? match[2].toUpperCase() : `Track ${subNumber}`;
    const details = match[3].trim();
    const isImageBased = /\b(hdmv_pgs_subtitle|dvd_subtitle|pgssub|vobsub)\b/i.test(details);
    if (!isImageBased) {
      embeddedSubtitles.push({
        streamIndex,
        label: `${lang} (Embedded #${subNumber})`
      });
    }
    subNumber += 1;
  }

  return {
    audioCodec,
    needsTranscodedAudio,
    mediaPort: port,
    embeddedSubtitles,
    externalSubtitles
  };
});

ipcMain.handle('library:load-subtitle', async (_event, options) => {
  if (!options || typeof options !== 'object') {
    return { ok: false, error: 'Invalid subtitle request.' };
  }

  try {
    if (options.type === 'embedded') {
      if (
        typeof options.videoPath !== 'string' ||
        !isInsideLibrary(options.videoPath) ||
        !Number.isInteger(options.streamIndex)
      ) {
        return { ok: false, error: 'Invalid embedded subtitle track.' };
      }

      const vttText = await convertSubtitleToVtt([
        '-i',
        path.resolve(options.videoPath),
        '-map',
        `0:${options.streamIndex}`,
        '-f',
        'webvtt',
        'pipe:1'
      ]);
      return { ok: true, vttText };
    }

    if (options.type === 'external') {
      if (typeof options.subtitlePath !== 'string' || !fs.existsSync(options.subtitlePath)) {
        return { ok: false, error: 'Subtitle file not found.' };
      }

      const ext = path.extname(options.subtitlePath).toLowerCase();
      if (ext === '.vtt') {
        const vttText = await fsp.readFile(options.subtitlePath, 'utf8');
        return { ok: true, vttText };
      }

      const vttText = await convertSubtitleToVtt([
        '-i',
        path.resolve(options.subtitlePath),
        '-f',
        'webvtt',
        'pipe:1'
      ]);
      return { ok: true, vttText };
    }

    return { ok: false, error: 'Unsupported subtitle source.' };
  } catch (err) {
    return { ok: false, error: err.message || 'Could not load subtitle.' };
  }
});

ipcMain.handle('library:pick-subtitle-file', async (_event, defaultDir) => {
  const options = {
    title: 'Choose Subtitle File',
    properties: ['openFile'],
    filters: [{ name: 'Subtitles', extensions: ['srt', 'vtt', 'ass', 'ssa'] }]
  };

  if (typeof defaultDir === 'string' && isInsideLibrary(defaultDir)) {
    options.defaultPath = defaultDir;
  }

  const result = await dialog.showOpenDialog(mainWindowRef, options);
  if (result.canceled || !result.filePaths.length) {
    return { canceled: true };
  }

  const subtitlePath = result.filePaths[0];
  return {
    canceled: false,
    subtitlePath,
    label: path.basename(subtitlePath)
  };
});

ipcMain.handle('window:set-fullscreen', (_event, enabled) => {
  if (!mainWindowRef || mainWindowRef.isDestroyed()) return false;
  mainWindowRef.setFullScreen(Boolean(enabled));
  return mainWindowRef.isFullScreen();
});

ipcMain.handle('window:is-fullscreen', () => {
  if (!mainWindowRef || mainWindowRef.isDestroyed()) return false;
  return mainWindowRef.isFullScreen();
});

ipcMain.handle('library:open-in-vlc', async (_event, targetPath, startTimeSeconds = 0) => {
  if (typeof targetPath !== 'string' || !isInsideLibrary(targetPath)) {
    return { ok: false, error: 'Path is outside the MovieStore library folder.' };
  }

  const resolvedPath = path.resolve(targetPath);
  const vlcPath = findVlcExecutable();

  if (vlcPath) {
    try {
      const args = [];
      if (Number.isFinite(startTimeSeconds) && startTimeSeconds >= 1) {
        args.push(`--start-time=${Math.floor(startTimeSeconds)}`);
      }
      args.push(resolvedPath);

      const child = spawn(vlcPath, args, {
        detached: true,
        stdio: 'ignore'
      });
      child.unref();
      return { ok: true, usedVlc: true };
    } catch {
      // Fall through to default OS handler
    }
  }

  const errorMessage = await shell.openPath(resolvedPath);
  return { ok: !errorMessage, usedVlc: false, error: errorMessage || null };
});

ipcMain.handle('library:open-path', async (_event, targetPath) => {
  if (typeof targetPath !== 'string' || !isInsideLibrary(targetPath)) {
    return { ok: false, error: 'Path is outside the MovieStore library folder.' };
  }
  const errorMessage = await shell.openPath(targetPath);
  return { ok: !errorMessage, error: errorMessage || null };
});

ipcMain.handle('library:reveal-path', async (_event, targetPath) => {
  if (typeof targetPath !== 'string' || !isInsideLibrary(targetPath)) {
    return { ok: false };
  }
  shell.showItemInFolder(targetPath);
  return { ok: true };
});

app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (libraryWatcher) {
    libraryWatcher.close();
  }
  if (mediaServer) {
    mediaServer.close();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
