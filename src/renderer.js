const ROOT_VIDEOS_KEY = '__ROOT__';

const SUBTITLE_SIZES = [
  { id: 'sm', label: 'S' },
  { id: 'md', label: 'M' },
  { id: 'lg', label: 'L' },
  { id: 'xl', label: 'XL' }
];

const state = {
  library: null,
  activeFolderKey: null,
  query: '',
  pendingDelete: null,
  contextFolder: null,
  contextFile: null,
  player: {
    movie: null,
    playlist: [],
    index: -1,
    speedIndex: 0,
    fallbackTriggered: false,
    isFullscreen: false,
    volume: 1,
    muted: false,
    audioMode: 'native',
    mediaPort: 0,
    audioBaseTime: 0,
    audioLoadToken: 0,
    subtitles: [],
    activeSubtitleId: 'off',
    activeSubtitleUrl: null,
    subtitleSize: localStorage.getItem('moviestore.subtitleSize') || 'md'
  }
};

const PLAYBACK_SPEEDS = [1, 1.25, 1.5, 2];

const pathBarEl = document.getElementById('pathBar');
const libraryContentEl = document.getElementById('libraryContent');
const searchInputEl = document.getElementById('searchInput');
const addFolderBtnEl = document.getElementById('addFolderBtn');
const refreshBtnEl = document.getElementById('refreshBtn');
const toastEl = document.getElementById('toast');

const folderContextMenuEl = document.getElementById('folderContextMenu');
const contextDeleteFolderBtnEl = document.getElementById('contextDeleteFolderBtn');
const fileContextMenuEl = document.getElementById('fileContextMenu');
const contextPlayWithVlcBtnEl = document.getElementById('contextPlayWithVlcBtn');

const createFolderModalEl = document.getElementById('createFolderModal');
const createFolderFormEl = document.getElementById('createFolderForm');
const folderNameInputEl = document.getElementById('folderNameInput');
const createFolderErrorEl = document.getElementById('createFolderError');
const cancelCreateFolderBtnEl = document.getElementById('cancelCreateFolderBtn');

const confirmDeleteModalEl = document.getElementById('confirmDeleteModal');
const confirmDeleteTitleEl = document.getElementById('confirmDeleteTitle');
const confirmDeleteMessageEl = document.getElementById('confirmDeleteMessage');
const cancelDeleteBtnEl = document.getElementById('cancelDeleteBtn');
const confirmDeleteBtnEl = document.getElementById('confirmDeleteBtn');

const playerOverlayEl = document.getElementById('playerOverlay');
const playerStageEl = document.getElementById('playerStage');
const playerVideoEl = document.getElementById('playerVideo');
const playerAudioEl = document.getElementById('playerAudio');
const playerBackBtnEl = document.getElementById('playerBackBtn');
const playerEpisodeBadgeEl = document.getElementById('playerEpisodeBadge');
const playerTitleEl = document.getElementById('playerTitle');
const playerCenterIndicatorEl = document.getElementById('playerCenterIndicator');
const playerSeekFeedbackEl = document.getElementById('playerSeekFeedback');
const playerCenterControlsEl = document.getElementById('playerCenterControls');
const playerFallbackCardEl = document.getElementById('playerFallbackCard');
const playerFallbackTextEl = document.getElementById('playerFallbackText');
const playerFallbackRetryVlcBtnEl = document.getElementById('playerFallbackRetryVlcBtn');
const playerFallbackCloseBtnEl = document.getElementById('playerFallbackCloseBtn');
const playerSeekTrackEl = document.getElementById('playerSeekTrack');
const playerSeekBufferedEl = document.getElementById('playerSeekBuffered');
const playerSeekFillEl = document.getElementById('playerSeekFill');
const playerSeekThumbEl = document.getElementById('playerSeekThumb');
const playerSeekTooltipEl = document.getElementById('playerSeekTooltip');
const playerPrevBtnEl = document.getElementById('playerPrevBtn');
const playerBack10BtnEl = document.getElementById('playerBack10Btn');
const playerPlayPauseBtnEl = document.getElementById('playerPlayPauseBtn');
const playerFwd10BtnEl = document.getElementById('playerFwd10Btn');
const playerNextBtnEl = document.getElementById('playerNextBtn');
const playerMuteBtnEl = document.getElementById('playerMuteBtn');
const playerVolumeSliderEl = document.getElementById('playerVolumeSlider');
const playerTimeEl = document.getElementById('playerTime');
const playerSubsBtnEl = document.getElementById('playerSubsBtn');
const playerSubsMenuEl = document.getElementById('playerSubsMenu');
const playerSpeedBtnEl = document.getElementById('playerSpeedBtn');
const playerFullscreenBtnEl = document.getElementById('playerFullscreenBtn');

let toastTimer = null;
let playerIdleTimer = null;
let indicatorTimer = null;
let seekFeedbackTimer = null;
let seekAccumulatedSeconds = 0;
let isSeeking = false;
const thumbnailCache = new Map();

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add('hidden');
  }, 2800);
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  return `${val.toFixed(exp >= 2 ? 2 : 0)} ${units[exp]}`;
}

function getRootFolderName(rootPath) {
  const parts = rootPath.replace(/[\\/]+$/, '').split(/[\\/]/);
  return parts[parts.length - 1] || rootPath;
}

function createSvgIcon(pathsMarkup, viewBox = '0 0 24 24') {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = pathsMarkup;
  return svg;
}

function createTrashIcon() {
  return createSvgIcon(
    '<polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />'
  );
}

function createSeparatorEl() {
  const sep = document.createElement('span');
  sep.className = 'path-sep';
  sep.appendChild(createSvgIcon('<polyline points="9 6 15 12 9 18" />'));
  return sep;
}

function hideContextMenu() {
  state.contextFolder = null;
  state.contextFile = null;
  folderContextMenuEl.classList.add('hidden');
  fileContextMenuEl.classList.add('hidden');
}

function positionContextMenu(menuEl, clientX, clientY) {
  menuEl.classList.remove('hidden');
  const rect = menuEl.getBoundingClientRect();
  const maxX = window.innerWidth - rect.width - 12;
  const maxY = window.innerHeight - rect.height - 12;
  menuEl.style.left = `${Math.max(12, Math.min(clientX, maxX))}px`;
  menuEl.style.top = `${Math.max(12, Math.min(clientY, maxY))}px`;
}

function openContextMenu(clientX, clientY, group) {
  hideContextMenu();
  state.contextFolder = group;
  positionContextMenu(folderContextMenuEl, clientX, clientY);
}

function openFileContextMenu(clientX, clientY, movie) {
  hideContextMenu();
  state.contextFile = movie;
  positionContextMenu(fileContextMenuEl, clientX, clientY);
}

function openCreateFolderModal() {
  hideContextMenu();
  folderNameInputEl.value = '';
  createFolderErrorEl.textContent = '';
  createFolderErrorEl.classList.add('hidden');
  createFolderModalEl.classList.remove('hidden');
  folderNameInputEl.focus();
}

function closeCreateFolderModal() {
  createFolderModalEl.classList.add('hidden');
}

function openDeleteModal({ type, name, path }) {
  hideContextMenu();
  state.pendingDelete = { type, name, path };

  if (type === 'folder') {
    confirmDeleteTitleEl.textContent = 'Delete Folder?';
    confirmDeleteMessageEl.textContent =
      `Are you sure you want to delete "${name}" and everything inside it? It will be moved to the Recycle Bin.`;
  } else {
    confirmDeleteTitleEl.textContent = 'Delete Video?';
    confirmDeleteMessageEl.textContent =
      `Are you sure you want to delete "${name}"? It will be moved to the Recycle Bin.`;
  }

  confirmDeleteModalEl.classList.remove('hidden');
}

function closeDeleteModal() {
  state.pendingDelete = null;
  confirmDeleteModalEl.classList.add('hidden');
}

function renderPathBar(activeGroup) {
  pathBarEl.innerHTML = '';

  const deviceIcon = document.createElement('span');
  deviceIcon.className = 'path-device-icon';
  deviceIcon.appendChild(
    createSvgIcon(
      '<rect x="2" y="3" width="20" height="14" rx="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" />'
    )
  );
  pathBarEl.appendChild(deviceIcon);
  pathBarEl.appendChild(createSeparatorEl());

  const rootName = state.library
    ? getRootFolderName(state.library.rootPath)
    : 'Series and Movies';

  const rootCrumb = document.createElement('button');
  rootCrumb.type = 'button';
  rootCrumb.className = `path-crumb${activeGroup ? '' : ' current'}`;
  rootCrumb.textContent = rootName;
  if (activeGroup) {
    rootCrumb.addEventListener('click', () => {
      state.activeFolderKey = null;
      state.query = '';
      searchInputEl.value = '';
      render();
    });
  }
  pathBarEl.appendChild(rootCrumb);

  if (activeGroup) {
    pathBarEl.appendChild(createSeparatorEl());
    const folderCrumb = document.createElement('button');
    folderCrumb.type = 'button';
    folderCrumb.className = 'path-crumb current';
    folderCrumb.textContent = activeGroup.name;
    pathBarEl.appendChild(folderCrumb);
  }
}

function getAllGroups() {
  if (!state.library) return [];
  const groups = state.library.folders.map((folder) => ({
    key: folder.name,
    name: folder.name,
    path: folder.path,
    isRootGroup: false,
    movies: folder.movies
  }));

  if (state.library.rootMovies.length > 0) {
    groups.push({
      key: ROOT_VIDEOS_KEY,
      name: 'Movies',
      path: state.library.rootPath,
      isRootGroup: true,
      movies: state.library.rootMovies
    });
  }

  return groups;
}

function filterMovies(movies) {
  if (!state.query) return movies;
  const q = state.query.toLowerCase();
  return movies.filter((movie) => {
    const text = `${movie.title} ${movie.episode || ''} ${movie.quality || ''}`.toLowerCase();
    return text.includes(q);
  });
}

function createFolderCard(group, index) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'folder-card';

  const gradId = `folderBackGrad-${index}`;
  const svgNS = 'http://www.w3.org/2000/svg';
  const backSvg = document.createElementNS(svgNS, 'svg');
  backSvg.setAttribute('class', 'folder-back-svg');
  backSvg.setAttribute('viewBox', '0 0 260 210');
  backSvg.setAttribute('preserveAspectRatio', 'none');
  backSvg.setAttribute('aria-hidden', 'true');
  backSvg.innerHTML = `
    <defs>
      <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="rgba(10, 16, 10, 0.82)" />
        <stop offset="100%" stop-color="rgba(10, 16, 10, 0.72)" />
      </linearGradient>
    </defs>
    <path
      d="M 18 14 L 94 14 C 106 14 112 24 122 29 L 242 29 C 252 29 260 37 260 47 L 260 192 C 260 202 252 210 242 210 L 18 210 C 8 210 0 202 0 192 L 0 32 C 0 22 8 14 18 14 Z"
      fill="url(#${gradId})"
      stroke="rgba(255, 255, 255, 0.14)"
      stroke-width="1.2"
    />
  `;

  card.appendChild(backSvg);

  const pocket = document.createElement('div');
  pocket.className = 'folder-pocket';

  const name = document.createElement('span');
  name.className = 'folder-card-name';
  name.textContent = group.name;

  pocket.appendChild(name);
  card.appendChild(pocket);

  card.addEventListener('click', () => {
    hideContextMenu();
    state.activeFolderKey = group.key;
    state.query = '';
    searchInputEl.value = '';
    render();
  });

  if (!group.isRootGroup) {
    card.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      event.stopPropagation();
      openContextMenu(event.clientX, event.clientY, group);
    });
  }

  return card;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

function isPlayerOpen() {
  return !playerOverlayEl.classList.contains('hidden');
}

function updatePlayPauseIcon() {
  playerPlayPauseBtnEl.innerHTML = '';
  const icon = playerVideoEl.paused
    ? createSvgIcon('<polygon points="7 4 20 12 7 20 7 4" />')
    : createSvgIcon('<rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" />');
  icon.setAttribute('fill', 'currentColor');
  icon.setAttribute('stroke', 'none');
  playerPlayPauseBtnEl.appendChild(icon);
}

function updateMuteIcon() {
  playerMuteBtnEl.innerHTML = '';
  const muted = state.player.muted || state.player.volume === 0;
  const icon = muted
    ? createSvgIcon('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><line x1="23" y1="9" x2="17" y2="15" /><line x1="17" y1="9" x2="23" y2="15" />')
    : createSvgIcon('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M15.54 8.46a5 5 0 0 1 0 7.07" /><path d="M19.07 4.93a10 10 0 0 1 0 14.14" />');
  playerMuteBtnEl.appendChild(icon);
}

function updateFullscreenIcon() {
  playerFullscreenBtnEl.innerHTML = '';
  const icon = state.player.isFullscreen
    ? createSvgIcon('<polyline points="4 14 10 14 10 20" /><polyline points="20 10 14 10 14 4" /><line x1="14" y1="10" x2="21" y2="3" /><line x1="3" y1="21" x2="10" y2="14" />')
    : createSvgIcon('<polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" /><line x1="21" y1="3" x2="14" y2="10" /><line x1="3" y1="21" x2="10" y2="14" />');
  playerFullscreenBtnEl.appendChild(icon);
}

function applyAudioSettings() {
  if (state.player.audioMode === 'transcoded') {
    playerVideoEl.muted = true;
    playerAudioEl.volume = state.player.volume;
    playerAudioEl.muted = state.player.muted;
  } else {
    playerVideoEl.volume = state.player.volume;
    playerVideoEl.muted = state.player.muted;
  }
  updateMuteIcon();
}

function stopTranscodedAudio() {
  state.player.audioLoadToken += 1;
  playerAudioEl.pause();
  playerAudioEl.removeAttribute('src');
  playerAudioEl.load();
}

function startTranscodedAudio(startSeconds, shouldPlay) {
  const movie = state.player.movie;
  if (!movie || state.player.audioMode !== 'transcoded' || !state.player.mediaPort) {
    return;
  }

  const token = ++state.player.audioLoadToken;
  const safeStart = Math.max(0, Number(startSeconds) || 0);
  state.player.audioBaseTime = safeStart;

  const streamUrl =
    `http://127.0.0.1:${state.player.mediaPort}/audio?path=${encodeURIComponent(movie.path)}` +
    `&start=${safeStart.toFixed(3)}&t=${Date.now()}`;

  playerAudioEl.pause();
  playerAudioEl.src = streamUrl;
  playerAudioEl.playbackRate = PLAYBACK_SPEEDS[state.player.speedIndex];
  applyAudioSettings();

  if (!shouldPlay) return;

  const onCanPlay = () => {
    playerAudioEl.removeEventListener('canplay', onCanPlay);
    if (token !== state.player.audioLoadToken || !isPlayerOpen()) return;
    playerVideoEl.currentTime = safeStart;
    playerAudioEl.play().catch(() => {});
    playerVideoEl.play().catch(() => {});
  };

  playerAudioEl.addEventListener('canplay', onCanPlay);
}

function applySubtitleSize(sizeId) {
  const valid = SUBTITLE_SIZES.some((s) => s.id === sizeId) ? sizeId : 'md';
  state.player.subtitleSize = valid;
  localStorage.setItem('moviestore.subtitleSize', valid);
  SUBTITLE_SIZES.forEach((s) => {
    playerVideoEl.classList.remove(`sub-size-${s.id}`);
  });
  playerVideoEl.classList.add(`sub-size-${valid}`);
}

function positionSubtitlesHigher(textTrack) {
  if (!textTrack || !textTrack.cues) return;
  for (let i = 0; i < textTrack.cues.length; i += 1) {
    const cue = textTrack.cues[i];
    if ('snapToLines' in cue && 'line' in cue) {
      if (cue.line === 'auto' || (typeof cue.line === 'number' && cue.line >= 50) || cue.line < 0) {
        cue.snapToLines = false;
        cue.line = 82;
      }
    }
  }
}

function clearActiveSubtitleTrack() {
  const existingTracks = playerVideoEl.querySelectorAll('track');
  existingTracks.forEach((tr) => tr.remove());
  if (state.player.activeSubtitleUrl) {
    URL.revokeObjectURL(state.player.activeSubtitleUrl);
    state.player.activeSubtitleUrl = null;
  }
  state.player.activeSubtitleId = 'off';
  playerSubsBtnEl.classList.remove('active');
}

function renderSubtitlesMenu() {
  playerSubsMenuEl.innerHTML = '';

  const offBtn = document.createElement('button');
  offBtn.type = 'button';
  offBtn.className = `player-subs-item${state.player.activeSubtitleId === 'off' ? ' active' : ''}`;
  offBtn.textContent = 'Off';
  offBtn.addEventListener('click', () => {
    clearActiveSubtitleTrack();
    renderSubtitlesMenu();
    playerSubsMenuEl.classList.add('hidden');
  });
  playerSubsMenuEl.appendChild(offBtn);

  state.player.subtitles.forEach((sub) => {
    const itemBtn = document.createElement('button');
    itemBtn.type = 'button';
    itemBtn.className = `player-subs-item${state.player.activeSubtitleId === sub.id ? ' active' : ''}`;
    itemBtn.textContent = sub.label;
    itemBtn.addEventListener('click', async () => {
      await activateSubtitle(sub);
      playerSubsMenuEl.classList.add('hidden');
    });
    playerSubsMenuEl.appendChild(itemBtn);
  });

  const divider = document.createElement('div');
  divider.className = 'player-subs-divider';
  playerSubsMenuEl.appendChild(divider);

  const pickBtn = document.createElement('button');
  pickBtn.type = 'button';
  pickBtn.className = 'player-subs-item';
  pickBtn.textContent = 'Choose Subtitle File...';
  pickBtn.addEventListener('click', async () => {
    playerSubsMenuEl.classList.add('hidden');
    const movie = state.player.movie;
    const defaultDir = movie ? movie.path.replace(/[\\/][^\\/]+$/, '') : undefined;
    const picked = await window.movieStoreApi.pickSubtitleFile(defaultDir);
    if (picked.canceled || !picked.subtitlePath) return;

    const customSub = {
      id: `ext:${picked.subtitlePath}`,
      type: 'external',
      subtitlePath: picked.subtitlePath,
      label: picked.label
    };
    if (!state.player.subtitles.some((s) => s.id === customSub.id)) {
      state.player.subtitles.push(customSub);
    }
    await activateSubtitle(customSub);
  });
  playerSubsMenuEl.appendChild(pickBtn);

  const sizeDivider = document.createElement('div');
  sizeDivider.className = 'player-subs-divider';
  playerSubsMenuEl.appendChild(sizeDivider);

  const sizeRow = document.createElement('div');
  sizeRow.className = 'player-subs-size-row';

  const sizeLabel = document.createElement('span');
  sizeLabel.className = 'player-subs-size-label';
  sizeLabel.textContent = 'Size';

  const sizePills = document.createElement('div');
  sizePills.className = 'player-subs-size-pills';

  SUBTITLE_SIZES.forEach((sizeOption) => {
    const sizeBtn = document.createElement('button');
    sizeBtn.type = 'button';
    sizeBtn.className = `player-subs-size-btn${state.player.subtitleSize === sizeOption.id ? ' active' : ''}`;
    sizeBtn.textContent = sizeOption.label;
    sizeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      applySubtitleSize(sizeOption.id);
      renderSubtitlesMenu();
    });
    sizePills.appendChild(sizeBtn);
  });

  sizeRow.append(sizeLabel, sizePills);
  playerSubsMenuEl.appendChild(sizeRow);
}

async function activateSubtitle(sub) {
  const result = await window.movieStoreApi.loadSubtitle(
    sub.type === 'embedded'
      ? { type: 'embedded', videoPath: sub.videoPath, streamIndex: sub.streamIndex }
      : { type: 'external', subtitlePath: sub.subtitlePath }
  );

  if (!result.ok || !result.vttText) {
    showToast(result.error || 'Could not load subtitle.');
    return;
  }

  clearActiveSubtitleTrack();
  const blob = new Blob([result.vttText], { type: 'text/vtt' });
  const blobUrl = URL.createObjectURL(blob);

  const track = document.createElement('track');
  track.kind = 'subtitles';
  track.label = sub.label;
  track.srclang = 'en';
  track.src = blobUrl;
  track.default = true;
  track.addEventListener('load', () => {
    if (track.track) {
      track.track.mode = 'showing';
      positionSubtitlesHigher(track.track);
    }
  });
  playerVideoEl.appendChild(track);
  if (playerVideoEl.textTracks && playerVideoEl.textTracks[0]) {
    playerVideoEl.textTracks[0].mode = 'showing';
    positionSubtitlesHigher(playerVideoEl.textTracks[0]);
  }

  state.player.activeSubtitleId = sub.id;
  state.player.activeSubtitleUrl = blobUrl;
  playerSubsBtnEl.classList.add('active');
  renderSubtitlesMenu();
}

function showCenterIndicator(paused) {
  playerCenterIndicatorEl.innerHTML = '';
  const icon = paused
    ? createSvgIcon('<rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" />')
    : createSvgIcon('<polygon points="7 4 20 12 7 20 7 4" />');
  icon.setAttribute('fill', 'currentColor');
  icon.setAttribute('stroke', 'none');
  playerCenterIndicatorEl.appendChild(icon);
  playerCenterIndicatorEl.classList.remove('hidden');
  clearTimeout(indicatorTimer);
  indicatorTimer = setTimeout(() => {
    playerCenterIndicatorEl.classList.add('hidden');
  }, 550);
}

function resetPlayerIdleTimer() {
  playerOverlayEl.classList.remove('idle');
  clearTimeout(playerIdleTimer);
  const subsOpen = !playerSubsMenuEl.classList.contains('hidden');
  if (isPlayerOpen() && !playerVideoEl.paused && !subsOpen && playerFallbackCardEl.classList.contains('hidden')) {
    playerIdleTimer = setTimeout(() => {
      if (isPlayerOpen() && !playerVideoEl.paused && playerSubsMenuEl.classList.contains('hidden')) {
        playerOverlayEl.classList.add('idle');
      }
    }, 2500);
  }
}

function updateSeekUi() {
  const duration = playerVideoEl.duration;
  const current = playerVideoEl.currentTime || 0;
  const pct = Number.isFinite(duration) && duration > 0 ? Math.min(100, (current / duration) * 100) : 0;
  playerSeekFillEl.style.width = `${pct}%`;
  playerSeekThumbEl.style.left = `${pct}%`;
  playerTimeEl.textContent = `${formatDuration(current)} / ${formatDuration(duration)}`;

  if (playerVideoEl.buffered.length > 0 && Number.isFinite(duration) && duration > 0) {
    const bufferedEnd = playerVideoEl.buffered.end(playerVideoEl.buffered.length - 1);
    playerSeekBufferedEl.style.width = `${Math.min(100, (bufferedEnd / duration) * 100)}%`;
  } else {
    playerSeekBufferedEl.style.width = '0%';
  }
}

async function launchInVlc(reasonMessage) {
  const movie = state.player.movie;
  if (!movie) return;

  const resumeTime = Number.isFinite(playerVideoEl.currentTime) ? playerVideoEl.currentTime : 0;
  playerVideoEl.pause();
  stopTranscodedAudio();
  playerOverlayEl.classList.remove('idle');

  const result = await window.movieStoreApi.openInVlc(movie.path, resumeTime);
  if (reasonMessage) {
    playerFallbackTextEl.textContent = result.ok
      ? `${reasonMessage} VLC Player has been launched.`
      : (result.error || 'Could not launch VLC Player.');
    playerFallbackCardEl.classList.remove('hidden');
  } else if (result.ok) {
    showToast(result.usedVlc ? 'Opened in VLC Player' : 'Opened in default media player');
  } else {
    showToast(result.error || 'Could not launch VLC Player.');
  }
}

function triggerAutoVlcFallback(reasonMessage) {
  if (state.player.fallbackTriggered || !isPlayerOpen()) return;
  state.player.fallbackTriggered = true;
  launchInVlc(reasonMessage);
}

async function openMovie(movie, playlist = [movie]) {
  hideContextMenu();
  stopTranscodedAudio();
  clearActiveSubtitleTrack();
  playerSubsMenuEl.classList.add('hidden');

  state.player.movie = movie;
  state.player.playlist = playlist;
  state.player.index = playlist.findIndex((item) => item.path === movie.path);
  state.player.fallbackTriggered = false;
  state.player.audioMode = 'native';
  state.player.subtitles = [];

  playerTitleEl.textContent = movie.title;
  if (movie.episode) {
    playerEpisodeBadgeEl.textContent = movie.episode;
    playerEpisodeBadgeEl.classList.remove('hidden');
  } else {
    playerEpisodeBadgeEl.classList.add('hidden');
  }

  playerPrevBtnEl.disabled = state.player.index <= 0;
  playerNextBtnEl.disabled = state.player.index < 0 || state.player.index >= playlist.length - 1;

  playerFallbackCardEl.classList.add('hidden');
  playerSeekFillEl.style.width = '0%';
  playerSeekThumbEl.style.left = '0%';
  playerSeekBufferedEl.style.width = '0%';
  playerTimeEl.textContent = '00:00 / 00:00';
  playerOverlayEl.classList.remove('hidden', 'idle');

  const [mediaUrl, probe] = await Promise.all([
    window.movieStoreApi.getMediaUrl(movie.path),
    window.movieStoreApi.probeMedia(movie.path)
  ]);

  if (!isPlayerOpen() || state.player.movie?.path !== movie.path) return;

  if (!mediaUrl) {
    triggerAutoVlcFallback('Could not load local video URL.');
    return;
  }

  if (probe) {
    state.player.mediaPort = probe.mediaPort || 0;
    state.player.audioMode = probe.needsTranscodedAudio && probe.mediaPort ? 'transcoded' : 'native';

    const embedded = (probe.embeddedSubtitles || []).map((s) => ({
      id: `emb:${s.streamIndex}`,
      type: 'embedded',
      videoPath: movie.path,
      streamIndex: s.streamIndex,
      label: s.label
    }));

    const matchingExternal = (probe.externalSubtitles || [])
      .filter((s) => s.matchesVideo)
      .map((s) => ({
        id: `ext:${s.path}`,
        type: 'external',
        subtitlePath: s.path,
        label: s.label
      }));

    const otherExternal = (probe.externalSubtitles || [])
      .filter((s) => !s.matchesVideo)
      .map((s) => ({
        id: `ext:${s.path}`,
        type: 'external',
        subtitlePath: s.path,
        label: s.label
      }));

    state.player.subtitles = [...matchingExternal, ...embedded, ...otherExternal];
  }

  renderSubtitlesMenu();
  if (state.player.subtitles.length > 0) {
    activateSubtitle(state.player.subtitles[0]);
  }
  playerVideoEl.src = mediaUrl;
  playerVideoEl.playbackRate = PLAYBACK_SPEEDS[state.player.speedIndex];
  applyAudioSettings();
  updatePlayPauseIcon();

  if (state.player.audioMode === 'transcoded') {
    startTranscodedAudio(0, true);
    updatePlayPauseIcon();
    resetPlayerIdleTimer();
    return;
  }

  try {
    await playerVideoEl.play();
    updatePlayPauseIcon();
    resetPlayerIdleTimer();
  } catch (err) {
    if (err && err.name === 'NotSupportedError') {
      triggerAutoVlcFallback('This video codec is not supported natively in the built-in player.');
    }
  }
}

function closePlayer() {
  if (!isPlayerOpen()) return;
  if (state.player.isFullscreen) {
    window.movieStoreApi.setFullscreen(false);
  }
  clearTimeout(playerIdleTimer);
  clearTimeout(seekFeedbackTimer);
  seekAccumulatedSeconds = 0;
  playerSeekFeedbackEl.classList.add('hidden');
  stopTranscodedAudio();
  clearActiveSubtitleTrack();
  playerSubsMenuEl.classList.add('hidden');
  playerVideoEl.pause();
  playerVideoEl.removeAttribute('src');
  playerVideoEl.load();
  playerOverlayEl.classList.add('hidden');
  playerFallbackCardEl.classList.add('hidden');
  state.player.movie = null;
}

function togglePlayPause() {
  if (!playerVideoEl.src || !playerFallbackCardEl.classList.contains('hidden')) return;
  if (playerVideoEl.paused) {
    if (state.player.audioMode === 'transcoded') {
      const expectedAudio = playerAudioEl.src
        ? state.player.audioBaseTime + playerAudioEl.currentTime
        : -1;
      if (!playerAudioEl.src || Math.abs(playerVideoEl.currentTime - expectedAudio) > 0.6) {
        startTranscodedAudio(playerVideoEl.currentTime, true);
      } else {
        playerAudioEl.play().catch(() => {});
        playerVideoEl.play().catch(() => {});
      }
    } else {
      playerVideoEl.play().catch(() => {});
    }
    showCenterIndicator(false);
  } else {
    playerVideoEl.pause();
    if (state.player.audioMode === 'transcoded') {
      playerAudioEl.pause();
    }
    showCenterIndicator(true);
  }
  updatePlayPauseIcon();
  resetPlayerIdleTimer();
}

async function toggleFullscreen() {
  const nextState = !state.player.isFullscreen;
  state.player.isFullscreen = await window.movieStoreApi.setFullscreen(nextState);
  updateFullscreenIcon();
  resetPlayerIdleTimer();
}

function showSeekFeedback(deltaSeconds) {
  if (
    (seekAccumulatedSeconds > 0 && deltaSeconds < 0) ||
    (seekAccumulatedSeconds < 0 && deltaSeconds > 0)
  ) {
    seekAccumulatedSeconds = 0;
  }
  seekAccumulatedSeconds += deltaSeconds;
  const sign = seekAccumulatedSeconds > 0 ? '+' : '';
  playerSeekFeedbackEl.textContent = `${sign}${seekAccumulatedSeconds}s`;
  playerSeekFeedbackEl.classList.remove('hidden');

  clearTimeout(seekFeedbackTimer);
  seekFeedbackTimer = setTimeout(() => {
    seekAccumulatedSeconds = 0;
    playerSeekFeedbackEl.classList.add('hidden');
  }, 900);
}

function skipBySeconds(deltaSeconds) {
  seekToTime((playerVideoEl.currentTime || 0) + deltaSeconds);
  showSeekFeedback(deltaSeconds);
  resetPlayerIdleTimer();
}

function seekToTime(targetSeconds) {
  const duration = playerVideoEl.duration;
  const maxTime = Number.isFinite(duration) ? duration : Infinity;
  const clamped = Math.max(0, Math.min(maxTime, targetSeconds));
  const wasPlaying = !playerVideoEl.paused;

  playerVideoEl.currentTime = clamped;
  updateSeekUi();

  if (state.player.audioMode === 'transcoded') {
    if (wasPlaying) {
      playerVideoEl.pause();
    }
    startTranscodedAudio(clamped, wasPlaying);
  }
}

function playRelative(offset) {
  const nextIndex = state.player.index + offset;
  if (nextIndex >= 0 && nextIndex < state.player.playlist.length) {
    openMovie(state.player.playlist[nextIndex], state.player.playlist);
  }
}

async function loadSnapshotImage(moviePath, imgEl) {
  const cached = thumbnailCache.get(moviePath);
  if (cached) {
    imgEl.src = cached;
    imgEl.classList.add('loaded');
    return;
  }

  const dataUrl = await window.movieStoreApi.getThumbnail(moviePath);
  if (dataUrl) {
    thumbnailCache.set(moviePath, dataUrl);
    if (imgEl.isConnected) {
      imgEl.src = dataUrl;
      imgEl.classList.add('loaded');
    }
  } else if (imgEl.isConnected) {
    imgEl.src = '../main bg.jpg';
    imgEl.classList.add('loaded');
  }
}

function createMovieCard(movie, playlist = [movie]) {
  const card = document.createElement('article');
  card.className = 'movie-card';

  const snapshot = document.createElement('div');
  snapshot.className = 'movie-snapshot';
  snapshot.addEventListener('click', () => openMovie(movie, playlist));

  const snapshotImg = document.createElement('img');
  snapshotImg.className = 'snapshot-img';
  snapshotImg.alt = movie.title;
  snapshotImg.loading = 'lazy';
  snapshot.appendChild(snapshotImg);

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'btn-play-icon';
  playBtn.title = `Play ${movie.title}`;
  playBtn.setAttribute('aria-label', `Play ${movie.title}`);

  const playSvg = createSvgIcon('<polygon points="7 4 20 12 7 20 7 4" />');
  playSvg.setAttribute('fill', 'currentColor');
  playSvg.setAttribute('stroke', 'none');
  playBtn.appendChild(playSvg);

  playBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    openMovie(movie, playlist);
  });

  snapshot.appendChild(playBtn);
  loadSnapshotImage(movie.path, snapshotImg);

  const body = document.createElement('div');
  body.className = 'movie-card-body';

  const badges = document.createElement('div');
  badges.className = 'movie-badges';

  if (movie.episode) {
    const epBadge = document.createElement('span');
    epBadge.className = 'badge primary';
    epBadge.textContent = movie.episode;
    badges.appendChild(epBadge);
  }

  if (movie.quality) {
    const qualityBadge = document.createElement('span');
    qualityBadge.className = 'badge';
    qualityBadge.textContent = movie.quality;
    badges.appendChild(qualityBadge);
  }

  const extBadge = document.createElement('span');
  extBadge.className = 'badge';
  extBadge.textContent = movie.extension;
  badges.appendChild(extBadge);

  const title = document.createElement('h3');
  title.className = 'movie-title';
  title.textContent = movie.title;

  const footer = document.createElement('div');
  footer.className = 'movie-footer';

  const size = document.createElement('span');
  size.className = 'movie-size';
  size.textContent = formatBytes(movie.sizeBytes);

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'btn-delete-file';
  deleteBtn.title = `Delete ${movie.title}`;
  deleteBtn.setAttribute('aria-label', `Delete ${movie.title}`);
  deleteBtn.appendChild(createTrashIcon());
  deleteBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    openDeleteModal({
      type: 'file',
      name: movie.title,
      path: movie.path
    });
  });

  footer.append(size, deleteBtn);
  body.append(badges, title, footer);
  card.append(snapshot, body);

  card.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    event.stopPropagation();
    openFileContextMenu(event.clientX, event.clientY, movie);
  });

  return card;
}

function renderFolderList(groups) {
  searchInputEl.placeholder = 'Search folders...';

  const q = state.query.toLowerCase();
  const visibleGroups = q
    ? groups.filter((group) => group.name.toLowerCase().includes(q))
    : groups;

  if (visibleGroups.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-box';
    empty.textContent = q
      ? 'No folders match your search.'
      : 'No folders found in Series and Movies.';
    libraryContentEl.appendChild(empty);
    return;
  }

  const grid = document.createElement('div');
  grid.className = 'folder-grid';
  visibleGroups.forEach((group, index) => {
    grid.appendChild(createFolderCard(group, index));
  });
  libraryContentEl.appendChild(grid);
}

function renderFolderContents(group) {
  searchInputEl.placeholder = `Search in ${group.name}...`;

  const section = document.createElement('section');
  section.className = 'folder-view';

  const header = document.createElement('div');
  header.className = 'folder-header';

  const filteredMovies = filterMovies(group.movies);

  const titleText = document.createElement('div');
  const h2 = document.createElement('h2');
  h2.className = 'folder-title';
  h2.textContent = group.name;

  const sub = document.createElement('p');
  sub.className = 'folder-subtitle';
  sub.textContent = `${filteredMovies.length} video${filteredMovies.length === 1 ? '' : 's'}`;

  titleText.append(h2, sub);

  const openFolderBtn = document.createElement('button');
  openFolderBtn.type = 'button';
  openFolderBtn.className = 'btn-open-folder';
  openFolderBtn.textContent = 'Open in Explorer';
  openFolderBtn.addEventListener('click', () => {
    window.movieStoreApi.openPath(group.path);
  });

  header.append(titleText, openFolderBtn);
  section.appendChild(header);

  if (filteredMovies.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-box';
    empty.textContent = state.query
      ? 'No matching videos in this folder.'
      : 'No supported video files in this folder yet.';
    section.appendChild(empty);
  } else {
    const grid = document.createElement('div');
    grid.className = 'movie-grid';
    filteredMovies.forEach((movie) => {
      grid.appendChild(createMovieCard(movie, filteredMovies));
    });
    section.appendChild(grid);
  }

  libraryContentEl.appendChild(section);
}

function render() {
  if (!state.library) return;

  libraryContentEl.innerHTML = '';

  if (!state.library.exists) {
    renderPathBar(null);
    const missing = document.createElement('div');
    missing.className = 'empty-box';
    missing.textContent = `Folder not found: ${state.library.rootPath}`;
    libraryContentEl.appendChild(missing);
    return;
  }

  const groups = getAllGroups();
  const activeGroup = state.activeFolderKey
    ? groups.find((group) => group.key === state.activeFolderKey)
    : null;

  renderPathBar(activeGroup);

  if (!activeGroup) {
    state.activeFolderKey = null;
    renderFolderList(groups);
  } else {
    renderFolderContents(activeGroup);
  }
}

async function loadLibrary() {
  thumbnailCache.clear();
  state.library = await window.movieStoreApi.scanLibrary();
  render();
}

searchInputEl.addEventListener('input', (event) => {
  state.query = event.target.value.trim();
  render();
});

addFolderBtnEl.addEventListener('click', openCreateFolderModal);
cancelCreateFolderBtnEl.addEventListener('click', closeCreateFolderModal);

createFolderModalEl.addEventListener('click', (event) => {
  if (event.target === createFolderModalEl) {
    closeCreateFolderModal();
  }
});

createFolderFormEl.addEventListener('submit', async (event) => {
  event.preventDefault();
  const folderName = folderNameInputEl.value.trim();
  const result = await window.movieStoreApi.createFolder(folderName);
  if (!result.ok) {
    createFolderErrorEl.textContent = result.error || 'Could not create folder.';
    createFolderErrorEl.classList.remove('hidden');
    return;
  }

  closeCreateFolderModal();
  state.activeFolderKey = null;
  state.query = '';
  searchInputEl.value = '';
  await loadLibrary();
  showToast(`Created folder "${result.name}"`);
});

contextDeleteFolderBtnEl.addEventListener('click', () => {
  if (!state.contextFolder) return;
  openDeleteModal({
    type: 'folder',
    name: state.contextFolder.name,
    path: state.contextFolder.path
  });
});

cancelDeleteBtnEl.addEventListener('click', closeDeleteModal);

confirmDeleteModalEl.addEventListener('click', (event) => {
  if (event.target === confirmDeleteModalEl) {
    closeDeleteModal();
  }
});

confirmDeleteBtnEl.addEventListener('click', async () => {
  if (!state.pendingDelete) return;
  const target = state.pendingDelete;
  const result = await window.movieStoreApi.deleteItem(target.path);
  closeDeleteModal();

  if (!result.ok) {
    showToast(result.error || 'Could not delete item.');
    return;
  }

  if (target.type === 'folder' && state.activeFolderKey === target.name) {
    state.activeFolderKey = null;
  }

  await loadLibrary();
  showToast(`Deleted "${target.name}"`);
});

contextPlayWithVlcBtnEl.addEventListener('click', async () => {
  const movie = state.contextFile;
  hideContextMenu();
  if (!movie) return;
  const result = await window.movieStoreApi.openInVlc(movie.path, 0);
  if (!result.ok) {
    showToast(result.error || 'Could not open in VLC.');
  }
});

refreshBtnEl.addEventListener('click', async () => {
  await loadLibrary();
  showToast('Library refreshed');
});

window.addEventListener('click', (event) => {
  if (
    !folderContextMenuEl.contains(event.target) &&
    !fileContextMenuEl.contains(event.target)
  ) {
    hideContextMenu();
  }
  if (
    !playerSubsMenuEl.contains(event.target) &&
    !playerSubsBtnEl.contains(event.target)
  ) {
    playerSubsMenuEl.classList.add('hidden');
  }
});

window.addEventListener('keydown', (event) => {
  if (isPlayerOpen()) {
    if (event.key === 'Escape') {
      if (state.player.isFullscreen) {
        window.movieStoreApi.setFullscreen(false);
      } else if (!playerSubsMenuEl.classList.contains('hidden')) {
        playerSubsMenuEl.classList.add('hidden');
      }
      return;
    }

    if (event.key === ' ' || event.key.toLowerCase() === 'k') {
      event.preventDefault();
      togglePlayPause();
    } else if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'j') {
      event.preventDefault();
      skipBySeconds(-10);
    } else if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'l') {
      event.preventDefault();
      skipBySeconds(10);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      state.player.muted = false;
      state.player.volume = Math.min(1, state.player.volume + 0.1);
      playerVolumeSliderEl.value = String(state.player.volume);
      applyAudioSettings();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      state.player.volume = Math.max(0, state.player.volume - 0.1);
      playerVolumeSliderEl.value = String(state.player.volume);
      applyAudioSettings();
    } else if (event.key.toLowerCase() === 'm') {
      state.player.muted = !state.player.muted;
      applyAudioSettings();
    } else if (event.key.toLowerCase() === 'f') {
      toggleFullscreen();
    }
    return;
  }

  if (event.key === 'Escape') {
    hideContextMenu();
    closeCreateFolderModal();
    closeDeleteModal();
  }
});

playerBackBtnEl.addEventListener('click', closePlayer);
playerFallbackCloseBtnEl.addEventListener('click', closePlayer);
playerFallbackRetryVlcBtnEl.addEventListener('click', () => launchInVlc(null));

playerCenterControlsEl.addEventListener('click', (event) => {
  event.stopPropagation();
});
playerCenterControlsEl.addEventListener('dblclick', (event) => {
  event.stopPropagation();
});

playerPlayPauseBtnEl.addEventListener('click', togglePlayPause);
playerStageEl.addEventListener('click', (event) => {
  if (event.target === playerVideoEl || event.target === playerStageEl) {
    togglePlayPause();
  }
});
playerStageEl.addEventListener('dblclick', (event) => {
  if (event.target === playerVideoEl || event.target === playerStageEl) {
    toggleFullscreen();
  }
});

playerBack10BtnEl.addEventListener('click', () => skipBySeconds(-10));
playerFwd10BtnEl.addEventListener('click', () => skipBySeconds(10));

playerPrevBtnEl.addEventListener('click', () => playRelative(-1));
playerNextBtnEl.addEventListener('click', () => playRelative(1));

playerMuteBtnEl.addEventListener('click', () => {
  state.player.muted = !state.player.muted;
  applyAudioSettings();
  resetPlayerIdleTimer();
});

playerVolumeSliderEl.addEventListener('input', (event) => {
  const value = Number(event.target.value);
  state.player.volume = value;
  state.player.muted = value === 0;
  applyAudioSettings();
  resetPlayerIdleTimer();
});

playerSubsBtnEl.addEventListener('click', (event) => {
  event.stopPropagation();
  playerSubsMenuEl.classList.toggle('hidden');
  resetPlayerIdleTimer();
});

playerSpeedBtnEl.addEventListener('click', () => {
  state.player.speedIndex = (state.player.speedIndex + 1) % PLAYBACK_SPEEDS.length;
  const speed = PLAYBACK_SPEEDS[state.player.speedIndex];
  playerVideoEl.playbackRate = speed;
  if (state.player.audioMode === 'transcoded') {
    playerAudioEl.playbackRate = speed;
  }
  playerSpeedBtnEl.textContent = `${speed}x`;
  resetPlayerIdleTimer();
});

playerFullscreenBtnEl.addEventListener('click', toggleFullscreen);

function previewSeekFromClientX(clientX) {
  const duration = playerVideoEl.duration;
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  const rect = playerSeekTrackEl.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  const target = ratio * duration;
  playerVideoEl.currentTime = target;
  updateSeekUi();
  return target;
}

playerSeekTrackEl.addEventListener('mousedown', (event) => {
  isSeeking = true;
  if (state.player.audioMode === 'transcoded') {
    playerAudioEl.pause();
  }
  previewSeekFromClientX(event.clientX);
  resetPlayerIdleTimer();
});

window.addEventListener('mousemove', (event) => {
  if (isSeeking) {
    previewSeekFromClientX(event.clientX);
  }
  if (isPlayerOpen()) {
    resetPlayerIdleTimer();
  }
});

window.addEventListener('mouseup', () => {
  if (isSeeking) {
    isSeeking = false;
    if (state.player.audioMode === 'transcoded') {
      seekToTime(playerVideoEl.currentTime || 0);
    }
  }
});

playerSeekTrackEl.addEventListener('mousemove', (event) => {
  const duration = playerVideoEl.duration;
  if (!Number.isFinite(duration) || duration <= 0) return;
  const rect = playerSeekTrackEl.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  playerSeekTooltipEl.textContent = formatDuration(ratio * duration);
  playerSeekTooltipEl.style.left = `${ratio * 100}%`;
  playerSeekTooltipEl.classList.remove('hidden');
});

playerSeekTrackEl.addEventListener('mouseleave', () => {
  playerSeekTooltipEl.classList.add('hidden');
});

playerVideoEl.addEventListener('loadedmetadata', () => {
  updateSeekUi();
  if (playerVideoEl.videoWidth === 0 || playerVideoEl.videoHeight === 0) {
    triggerAutoVlcFallback('Video stream is not supported natively in the built-in player.');
  }
});

playerVideoEl.addEventListener('timeupdate', () => {
  updateSeekUi();
  if (
    state.player.audioMode === 'transcoded' &&
    !isSeeking &&
    !playerVideoEl.paused &&
    !playerAudioEl.paused &&
    Number.isFinite(playerAudioEl.currentTime)
  ) {
    const expected = state.player.audioBaseTime + playerAudioEl.currentTime;
    if (Math.abs((playerVideoEl.currentTime || 0) - expected) > 0.35) {
      playerVideoEl.currentTime = expected;
    }
  }
});

playerVideoEl.addEventListener('progress', updateSeekUi);
playerVideoEl.addEventListener('play', () => {
  updatePlayPauseIcon();
  resetPlayerIdleTimer();
});
playerVideoEl.addEventListener('pause', () => {
  updatePlayPauseIcon();
  playerOverlayEl.classList.remove('idle');
});
playerVideoEl.addEventListener('ended', () => {
  stopTranscodedAudio();
  if (state.player.index >= 0 && state.player.index < state.player.playlist.length - 1) {
    playRelative(1);
  } else {
    updatePlayPauseIcon();
    playerOverlayEl.classList.remove('idle');
  }
});
playerVideoEl.addEventListener('error', () => {
  if (isPlayerOpen() && playerVideoEl.getAttribute('src')) {
    triggerAutoVlcFallback('This video format cannot be played natively in the built-in player.');
  }
});

window.movieStoreApi.onFullscreenChanged((isFull) => {
  state.player.isFullscreen = isFull;
  updateFullscreenIcon();
});

updatePlayPauseIcon();
updateMuteIcon();
updateFullscreenIcon();
applySubtitleSize(state.player.subtitleSize);

window.movieStoreApi.onLibraryChanged(() => {
  loadLibrary();
});

loadLibrary();
