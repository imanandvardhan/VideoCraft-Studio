/**
 * VideoCraft Studio — AI Speech-Synced Video Editor
 * Complete Interactive Front-End Controller
 */

// ==========================================
// App State
// ==========================================
let currentTimeline = [];
let audioDuration = 0;
let selectedIdx = 0;
let isPlaying = false;
let pollInterval = null;
let availableImagesPool = [];
let activeFilter = 'all';
let searchQuery = '';
let isDraggingScrubber = false;
let draggedSceneIdx = null;

// Undo / Redo Stacks
const MAX_HISTORY = 30;
const historyStack = [];
const redoStack = [];

// Media input modes: 'folder' | 'upload' for images; 'path' | 'upload' for audio; 'path' | 'text' for script
const inputModes = {
  images: 'folder',
  audio: 'path',
  script: 'path'
};

const uploadedFiles = {
  images: [],
  audio: null,
  script: null
};

// ==========================================
// DOM References
// ==========================================
// Stepper & Header
const stepImport = document.getElementById('stepImport');
const stepAnalyze = document.getElementById('stepAnalyze');
const stepEdit = document.getElementById('stepEdit');
const stepExport = document.getElementById('stepExport');
const undoRedoGroup = document.getElementById('undoRedoGroup');
const btnUndo = document.getElementById('btnUndo');
const btnRedo = document.getElementById('btnRedo');
const btnResetProject = document.getElementById('btnResetProject');
const btnTopPreview = document.getElementById('btnTopPreview');
const btnTopExport = document.getElementById('btnTopExport');
const engineStatusText = document.getElementById('engineStatusText');

// View 1: Media Selector
const mediaSelectorSection = document.getElementById('mediaSelectorSection');
const tabImgFolder = document.getElementById('tabImgFolder');
const tabImgUpload = document.getElementById('tabImgUpload');
const imgFolderView = document.getElementById('imgFolderView');
const imgUploadView = document.getElementById('imgUploadView');
const inputImgFolder = document.getElementById('inputImgFolder');
const imgDropzone = document.getElementById('imgDropzone');
const fileInputImages = document.getElementById('fileInputImages');
const imgStatusBadge = document.getElementById('imgStatusBadge');
const imgStatusText = document.getElementById('imgStatusText');

const tabAudioPath = document.getElementById('tabAudioPath');
const tabAudioUpload = document.getElementById('tabAudioUpload');
const audioPathView = document.getElementById('audioPathView');
const audioUploadView = document.getElementById('audioUploadView');
const inputAudioFile = document.getElementById('inputAudioFile');
const audioDropzone = document.getElementById('audioDropzone');
const fileInputAudio = document.getElementById('fileInputAudio');
const audioStatusBadge = document.getElementById('audioStatusBadge');
const audioStatusText = document.getElementById('audioStatusText');

const tabScriptPath = document.getElementById('tabScriptPath');
const tabScriptText = document.getElementById('tabScriptText');
const scriptPathView = document.getElementById('scriptPathView');
const scriptTextView = document.getElementById('scriptTextView');
const inputScriptFile = document.getElementById('inputScriptFile');
const textareaScript = document.getElementById('textareaScript');
const scriptStatusBadge = document.getElementById('scriptStatusBadge');
const scriptStatusText = document.getElementById('scriptStatusText');

const btnAnalyzeAndBuild = document.getElementById('btnAnalyzeAndBuild');
const syncProgressWrap = document.getElementById('syncProgressWrap');
const syncProgressText = document.getElementById('syncProgressText');
const syncProgressPct = document.getElementById('syncProgressPct');
const syncProgressFill = document.getElementById('syncProgressFill');

// View 2: Studio Dashboard
const studioDashboard = document.getElementById('studioDashboard');
const compactStatusBar = document.getElementById('compactStatusBar');
const statDuration = document.getElementById('statDuration');
const statImages = document.getElementById('statImages');
const pillReviewIssues = document.getElementById('pillReviewIssues');
const statReviewCount = document.getElementById('statReviewCount');
const activeScenePill = document.getElementById('activeScenePill');

// Preview Player
const previewScreen = document.getElementById('previewScreen');
const previewImage = document.getElementById('previewImage');
const previewSceneBadge = document.getElementById('previewSceneBadge');
const previewMotionBadge = document.getElementById('previewMotionBadge');
const previewSubtitleBox = document.getElementById('previewSubtitleBox');
const previewSubtitleText = document.getElementById('previewSubtitleText');
const btnPrevScene = document.getElementById('btnPrevScene');
const btnPlayPause = document.getElementById('btnPlayPause');
const btnNextScene = document.getElementById('btnNextScene');
const currentTimeDisplay = document.getElementById('currentTimeDisplay');
const totalTimeDisplay = document.getElementById('totalTimeDisplay');
const voiceoverAudio = document.getElementById('voiceoverAudio');

// Visual Timeline
const timelineTrackWrap = document.getElementById('timelineTrackWrap');
const waveformCanvas = document.getElementById('waveformCanvas');
const playheadScrubber = document.getElementById('playheadScrubber');
const timelineBlocksTrack = document.getElementById('timelineBlocksTrack');

// Storyboard & Inspector
const storyboardCount = document.getElementById('storyboardCount');
const compactSceneList = document.getElementById('compactSceneList');
const filterAll = document.getElementById('filterAll');
const filterReview = document.getElementById('filterReview');
const filterReviewNum = document.getElementById('filterReviewNum');
const searchScenesInput = document.getElementById('searchScenesInput');

const sceneInspectorPanel = document.getElementById('sceneInspectorPanel');
const inspectSceneBadge = document.getElementById('inspectSceneBadge');
const btnDeleteScene = document.getElementById('btnDeleteScene');
const inspectImageThumb = document.getElementById('inspectImageThumb');
const btnOpenImageModal = document.getElementById('btnOpenImageModal');
const btnInspectorAiSuggest = document.getElementById('btnInspectorAiSuggest');
const aiMatchCard = document.getElementById('aiMatchCard');
const aiMatchScoreText = document.getElementById('aiMatchScoreText');
const aiMatchDesc = document.getElementById('aiMatchDesc');
const inspectScriptText = document.getElementById('inspectScriptText');
const inspectDurationInput = document.getElementById('inspectDurationInput');
const inspectTimeRangeDisplay = document.getElementById('inspectTimeRangeDisplay');
const inspectMotionSelect = document.getElementById('inspectMotionSelect');
const inspectTransitionSelect = document.getElementById('inspectTransitionSelect');

// Modals
const exportModal = document.getElementById('exportModal');
const btnCloseExportModal = document.getElementById('btnCloseExportModal');
const selectResolution = document.getElementById('selectResolution');
const selectFps = document.getElementById('selectFps');

const selectWorkers = document.getElementById('selectWorkers');
const btnRenderPreview = document.getElementById('btnRenderPreview');
const btnRenderFull = document.getElementById('btnRenderFull');
const renderStatusLabel = document.getElementById('renderStatusLabel');
const renderProgressPct = document.getElementById('renderProgressPct');
const progressBarFill = document.getElementById('progressBarFill');
const terminalLog = document.getElementById('terminalLog');
const playerContainer = document.getElementById('playerContainer');
const savedFilePathText = document.getElementById('savedFilePathText');
const btnOpenFolder = document.getElementById('btnOpenFolder');
const btnDownloadVideo = document.getElementById('btnDownloadVideo');

const imagePickerModal = document.getElementById('imagePickerModal');
const btnCloseImageModal = document.getElementById('btnCloseImageModal');
const modalSceneTarget = document.getElementById('modalSceneTarget');
const btnModalAiSuggest = document.getElementById('btnModalAiSuggest');
const imagePoolGrid = document.getElementById('imagePoolGrid');


// ==========================================
// Initialization
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  setupTabs();
  setupDropzones();
  setupValidationListeners();
  setupActionButtons();
  setupAudioEvents();
  setupTimelineScrubber();
  setupInspectorEvents();
  setupModals();
  setupKeyboardShortcuts();
  setupUndoRedo();
  updateStatusBadges();
  checkInitialServerState();
});


// ==========================================
// Tab Switching (Import Screen)
// ==========================================
function setupTabs() {
  // Images Tabs
  tabImgFolder.addEventListener('click', () => {
    inputModes.images = 'folder';
    tabImgFolder.classList.add('active');
    tabImgUpload.classList.remove('active');
    imgFolderView.classList.add('active');
    imgUploadView.classList.remove('active');
    updateStatusBadges();
  });

  tabImgUpload.addEventListener('click', () => {
    inputModes.images = 'upload';
    tabImgUpload.classList.add('active');
    tabImgFolder.classList.remove('active');
    imgUploadView.classList.add('active');
    imgFolderView.classList.remove('active');
    updateStatusBadges();
  });

  // Audio Tabs
  tabAudioPath.addEventListener('click', () => {
    inputModes.audio = 'path';
    tabAudioPath.classList.add('active');
    tabAudioUpload.classList.remove('active');
    audioPathView.classList.add('active');
    audioUploadView.classList.remove('active');
    updateStatusBadges();
  });

  tabAudioUpload.addEventListener('click', () => {
    inputModes.audio = 'upload';
    tabAudioUpload.classList.add('active');
    tabAudioPath.classList.remove('active');
    audioUploadView.classList.add('active');
    audioPathView.classList.remove('active');
    updateStatusBadges();
  });

  // Script Tabs
  tabScriptPath.addEventListener('click', () => {
    inputModes.script = 'path';
    tabScriptPath.classList.add('active');
    tabScriptText.classList.remove('active');
    scriptPathView.classList.add('active');
    scriptTextView.classList.remove('active');
    updateStatusBadges();
  });

  tabScriptText.addEventListener('click', () => {
    inputModes.script = 'text';
    tabScriptText.classList.add('active');
    tabScriptPath.classList.remove('active');
    scriptTextView.classList.add('active');
    scriptPathView.classList.remove('active');
    updateStatusBadges();
  });
}

// Dropzones
function setupDropzones() {
  imgDropzone.addEventListener('click', () => fileInputImages.click());
  fileInputImages.addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length > 0) {
      uploadedFiles.images = Array.from(e.target.files);
      updateStatusBadges();
    }
  });

  ['dragenter', 'dragover'].forEach(name => {
    imgDropzone.addEventListener(name, (e) => {
      e.preventDefault();
      imgDropzone.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach(name => {
    imgDropzone.addEventListener(name, (e) => {
      e.preventDefault();
      imgDropzone.classList.remove('dragover');
    });
  });
  imgDropzone.addEventListener('drop', (e) => {
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      uploadedFiles.images = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/'));
      updateStatusBadges();
    }
  });

  audioDropzone.addEventListener('click', () => fileInputAudio.click());
  fileInputAudio.addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length > 0) {
      uploadedFiles.audio = e.target.files[0];
      updateStatusBadges();
    }
  });

  ['dragenter', 'dragover'].forEach(name => {
    audioDropzone.addEventListener(name, (e) => {
      e.preventDefault();
      audioDropzone.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach(name => {
    audioDropzone.addEventListener(name, (e) => {
      e.preventDefault();
      audioDropzone.classList.remove('dragover');
    });
  });
  audioDropzone.addEventListener('drop', (e) => {
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      uploadedFiles.audio = e.dataTransfer.files[0];
      updateStatusBadges();
    }
  });
}

function setupValidationListeners() {
  inputImgFolder.addEventListener('input', updateStatusBadges);
  inputAudioFile.addEventListener('input', updateStatusBadges);
  inputScriptFile.addEventListener('input', updateStatusBadges);
  textareaScript.addEventListener('input', updateStatusBadges);
}

function updateStatusBadges() {
  const hasImgFolder = inputModes.images === 'folder' && inputImgFolder.value.trim().length > 0;
  const hasImgUpload = inputModes.images === 'upload' && uploadedFiles.images.length > 0;
  if (hasImgFolder) {
    imgStatusBadge.className = 'file-status-badge ready';
    imgStatusText.innerHTML = `✅ Folder path entered: <strong>${escapeHtml(inputImgFolder.value.trim().split('\\').pop() || 'folder')}</strong>`;
  } else if (hasImgUpload) {
    imgStatusBadge.className = 'file-status-badge ready';
    imgStatusText.innerHTML = `✅ ${uploadedFiles.images.length} images selected`;
  } else {
    imgStatusBadge.className = 'file-status-badge empty';
    imgStatusText.innerHTML = `⚠️ No images selected yet`;
  }

  const hasAudioPath = inputModes.audio === 'path' && inputAudioFile.value.trim().length > 0;
  const hasAudioUpload = inputModes.audio === 'upload' && uploadedFiles.audio !== null;
  if (hasAudioPath) {
    audioStatusBadge.className = 'file-status-badge ready';
    audioStatusText.innerHTML = `✅ Audio path entered: <strong>${escapeHtml(inputAudioFile.value.trim().split('\\').pop() || 'audio')}</strong>`;
  } else if (hasAudioUpload) {
    audioStatusBadge.className = 'file-status-badge ready';
    audioStatusText.innerHTML = `✅ Audio: <strong>${escapeHtml(uploadedFiles.audio.name)}</strong>`;
  } else {
    audioStatusBadge.className = 'file-status-badge empty';
    audioStatusText.innerHTML = `⚠️ No voiceover audio selected`;
  }

  const hasScriptPath = inputModes.script === 'path' && inputScriptFile.value.trim().length > 0;
  const hasScriptText = inputModes.script === 'text' && textareaScript.value.trim().length > 0;
  if (hasScriptPath) {
    scriptStatusBadge.className = 'file-status-badge ready';
    scriptStatusText.innerHTML = `✅ Script ready: <strong>${escapeHtml(inputScriptFile.value.trim().split('\\').pop() || 'script')}</strong>`;
  } else if (hasScriptText) {
    scriptStatusBadge.className = 'file-status-badge ready';
    scriptStatusText.innerHTML = `✅ Script text entered (${textareaScript.value.trim().split(/\s+/).length} words)`;
  } else {
    scriptStatusBadge.className = 'file-status-badge empty';
    scriptStatusText.innerHTML = `⚠️ No script selected`;
  }
}

// Action Buttons
function setupActionButtons() {
  btnAnalyzeAndBuild.addEventListener('click', handleAnalyzeAndBuild);
  btnResetProject.addEventListener('click', handleReset);
  btnTopPreview.addEventListener('click', () => {
    openExportModal();
    startRender(true);
  });
  btnTopExport.addEventListener('click', openExportModal);

  // Stepper navigation
  stepImport.addEventListener('click', () => {
    if (currentTimeline.length > 0) {
      if (confirm("Return to file import? Your current edit session will remain saved on the server.")) {
        showMediaSelector();
      }
    } else {
      showMediaSelector();
    }
  });

  stepEdit.addEventListener('click', () => {
    if (currentTimeline.length > 0) {
      showStudioDashboard();
    }
  });

  stepExport.addEventListener('click', () => {
    if (currentTimeline.length > 0) {
      openExportModal();
    }
  });

  // Storyboard Filters
  filterAll.addEventListener('click', () => {
    activeFilter = 'all';
    filterAll.classList.add('active');
    filterReview.classList.remove('active');
    renderStoryboard();
  });

  filterReview.addEventListener('click', () => {
    activeFilter = 'review';
    filterReview.classList.add('active');
    filterAll.classList.remove('active');
    renderStoryboard();
  });

  pillReviewIssues.addEventListener('click', () => {
    activeFilter = 'review';
    filterReview.classList.add('active');
    filterAll.classList.remove('active');
    renderStoryboard();
  });

  searchScenesInput.addEventListener('input', (e) => {
    searchQuery = e.target.value.toLowerCase().trim();
    renderStoryboard();
  });
}

function updateStepper(step) {
  [stepImport, stepAnalyze, stepEdit, stepExport].forEach(s => s.classList.remove('active'));
  if (step === 'import') stepImport.classList.add('active');
  else if (step === 'analyze') stepAnalyze.classList.add('active');
  else if (step === 'edit') stepEdit.classList.add('active');
  else if (step === 'export') stepExport.classList.add('active');
}


// ==========================================
// Server State Check & Project Loading
// ==========================================
async function checkInitialServerState() {
  try {
    const res = await fetch('/api/state');
    const data = await res.json();
    document.getElementById('engineStatusText').textContent =
      data.engine_ready ? 'FFmpeg Engine Ready' : 'FFmpeg or FFprobe Missing';
    if (data.timeline_count > 0 && data.audio_loaded) {
      projectKey = data.key;
      const timeRes = await fetch('/api/timeline');
      currentTimeline = await timeRes.json();
      audioDuration = data.audio_duration;
      displayStudioDashboard(audioDuration, currentTimeline);
      fetchImagesPool();
    } else {
      showMediaSelector();
    }
  } catch (err) {
    console.warn("Server state check error:", err);
    document.getElementById('engineStatusText').textContent = 'Server Unavailable';
    showMediaSelector();
  }
}

async function readAnalysisResponse(response) {
  if (response.ok) return response.json();

  const error = await response.json().catch(() => null);
  const detail = error?.detail;
  const message = Array.isArray(detail)
    ? detail.map(item => item.msg).filter(Boolean).join(' ')
    : typeof detail === 'string' ? detail : detail?.message;
  throw new Error(message || `The server could not analyze the media (HTTP ${response.status}). Check the server console for details.`);
}

async function handleAnalyzeAndBuild(event) {
  const autoExport = event.currentTarget === btnAnalyzeAndBuild;
  const isImgFolder = inputModes.images === 'folder';
  const isAudioPath = inputModes.audio === 'path';
  const imgPath = inputImgFolder.value.trim();
  const audioPath = inputAudioFile.value.trim();
  const scriptPath = inputModes.script === 'path' ? inputScriptFile.value.trim() : '';
  const scriptText = inputModes.script === 'text' ? textareaScript.value.trim() : '';

  if (isImgFolder && !imgPath) {
    alert("Please enter the Images Directory path or switch to Upload Files.");
    return;
  }
  if (!isImgFolder && uploadedFiles.images.length === 0) {
    alert("Please select images to upload.");
    return;
  }
  if (isAudioPath && !audioPath) {
    alert("Please enter the Audio File path or switch to Upload File.");
    return;
  }
  if (!isAudioPath && !uploadedFiles.audio) {
    alert("Please select an audio file to upload.");
    return;
  }

  field('editFirst').disabled = true;
  btnAnalyzeAndBuild.disabled = true;
  updateStepper('analyze');
  syncProgressWrap.style.display = 'flex';
  syncProgressText.innerText = "Analyzing speech waveforms & detecting breath pauses...";
  syncProgressPct.innerText = "15%";
  syncProgressFill.style.width = "15%";

  const progressTimer = setTimeout(() => {
    syncProgressPct.innerText = "45%";
    syncProgressFill.style.width = "45%";
    syncProgressText.innerText = "Analyzing images and speech locally. First transcription can take several minutes.";
  }, 600);

  try {
    let response;
    if (isImgFolder && isAudioPath) {
      response = await fetch('/api/analyze-paths', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...autoSettings(), images_folder: imgPath,
          audio_path: audioPath,
          transcript_path: scriptPath || null,
          transcript_text: scriptText || null
        })
      });
    } else {
      const formData = new FormData();
      for (const [key, value] of Object.entries(autoSettings())) formData.append(key, value);
      if (isAudioPath) formData.append('audio_path', audioPath);
      else formData.append('audio', uploadedFiles.audio);
      if (isImgFolder) formData.append('images_folder', imgPath);
      else uploadedFiles.images.forEach(img => formData.append('images', img));
      if (scriptText) formData.append('transcript_text', scriptText);
      if (scriptPath) formData.append('transcript_path', scriptPath);

      response = await fetch('/api/upload', {
        method: 'POST',
        body: formData
      });
    }
    const result = await readAnalysisResponse(response);
    clearTimeout(progressTimer);

    syncProgressPct.innerText = "100%";
    syncProgressFill.style.width = "100%";
    syncProgressText.innerText = "Speech alignment complete!";

    currentTimeline = result.timeline;
    audioDuration = result.audio_duration;
    historyStack.length = 0;
    redoStack.length = 0;
    updateUndoRedoUI();

    projectKey = result.key;
    applyMix(brandingSettings());
    displayStudioDashboard(result.audio_duration, result.timeline, false);
    fetchImagesPool();
    if (autoExport) {
      openExportModal();
      await startRender(false);
    } else {
      await saveTimelineToServer();
    }

  } catch (err) {
    alert("Analysis Error: " + err.message);
    updateStepper('import');
  } finally {
    clearTimeout(progressTimer);
    field('editFirst').disabled = false;
    btnAnalyzeAndBuild.disabled = false;
    syncProgressWrap.style.display = 'none';
  }
}

async function handleReset() {
  if (confirm("Close this project? You can reopen it from Projects.")) {
    try {
      await fetch('/api/reset', { method: 'POST' });
    } catch (err) {
      console.warn("Reset error:", err);
    }
    currentTimeline = [];
    projectKey = null;
    audioDuration = 0;
    uploadedFiles.images = [];
    uploadedFiles.audio = null;
    uploadedFiles.script = null;
    historyStack.length = 0;
    redoStack.length = 0;
    updateUndoRedoUI();
    showMediaSelector();
    updateStatusBadges();
  }
}

function showMediaSelector() {
  placeBrandPanel(false);
  mediaSelectorSection.style.display = 'block';
  studioDashboard.style.display = 'none';
  btnResetProject.style.display = 'none';
  btnTopPreview.style.display = 'none';
  btnTopExport.style.display = 'none';
  undoRedoGroup.style.display = 'none';
  updateStepper('import');
  if (voiceoverAudio) voiceoverAudio.pause();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showStudioDashboard() {
  placeBrandPanel(true);
  mediaSelectorSection.style.display = 'none';
  studioDashboard.style.display = 'flex';
  btnResetProject.style.display = 'inline-flex';
  btnTopPreview.style.display = 'inline-flex';
  btnTopExport.style.display = 'inline-flex';
  undoRedoGroup.style.display = 'inline-flex';
  updateStepper('edit');
}

function displayStudioDashboard(duration, timeline, restoreMix = true) {
  showStudioDashboard();
  audioDuration = duration || (timeline.length > 0 ? timeline[timeline.length - 1].end : 0);
  
  // Format total duration
  const mins = Math.floor(audioDuration / 60);
  const secs = (audioDuration % 60).toFixed(1);
  statDuration.innerText = `${mins}m ${secs}s`;
  statImages.innerText = `${timeline.length} Scenes`;
  storyboardCount.innerText = `${timeline.length} Scenes`;
  totalTimeDisplay.innerText = formatTime(audioDuration);

  loadStudio(restoreMix);
  // Setup Audio Source
  voiceoverAudio.src = `/api/audio?t=${Date.now()}`;
  voiceoverAudio.load();

  // Calculate review count
  updateReviewStats();

  // Draw Waveform & Timeline Blocks
  drawWaveform();
  renderTimelineBlocks();

  // Select Scene 0
  selectScene(0, false);

  // Render Storyboard
  renderStoryboard();
}

function updateReviewStats() {
  let issues = 0;
  currentTimeline.forEach(s => {
    const ai = calculateAiScore(s);
    if (ai.needsReview) issues++;
  });
  statReviewCount.innerText = `${issues} Need Review`;
  filterReviewNum.innerText = issues;
  if (issues === 0) {
    pillReviewIssues.style.display = 'none';
  } else {
    pillReviewIssues.style.display = 'inline-flex';
  }
}

// Fetch images pool for replacement modal
async function fetchImagesPool() {
  try {
    const res = await fetch('/api/images-pool');
    const data = await res.json();
    if (data.images) {
      availableImagesPool = data.images;
    }
  } catch (err) {
    console.warn("Images pool fetch error:", err);
  }
}


// ==========================================
// Video Preview Player & Audio Sync
// ==========================================
function setupAudioEvents() {
  btnPlayPause.addEventListener('click', togglePlayPause);
  btnPrevScene.addEventListener('click', jumpPrevScene);
  btnNextScene.addEventListener('click', jumpNextScene);

  voiceoverAudio.addEventListener('play', () => {
    isPlaying = true;
    btnPlayPause.innerText = '⏸';
    btnPlayPause.title = 'Pause (Spacebar)';
  });

  voiceoverAudio.addEventListener('pause', () => {
    isPlaying = false;
    btnPlayPause.innerText = '▶';
    btnPlayPause.title = 'Play (Spacebar)';
  });

  voiceoverAudio.addEventListener('timeupdate', onAudioTimeUpdate);

  voiceoverAudio.addEventListener('ended', () => {
    isPlaying = false;
    btnPlayPause.innerText = '▶';
    voiceoverAudio.currentTime = 0;
    onAudioTimeUpdate();
  });
}

function togglePlayPause() {
  if (voiceoverAudio.paused) {
    voiceoverAudio.play().catch(e => console.warn("Playback error:", e));
  } else {
    voiceoverAudio.pause();
  }
}

function jumpPrevScene() {
  if (selectedIdx > 0) {
    selectScene(selectedIdx - 1, true);
  }
}

function jumpNextScene() {
  if (selectedIdx < currentTimeline.length - 1) {
    selectScene(selectedIdx + 1, true);
  }
}

function onAudioTimeUpdate() {
  if (isDraggingScrubber) return;
  const curTime = voiceoverAudio.currentTime;
  currentTimeDisplay.innerText = formatTime(curTime);

  // Update playhead scrubber
  if (audioDuration > 0) {
    const pct = Math.min(100, Math.max(0, (curTime / audioDuration) * 100));
    playheadScrubber.style.left = `${pct}%`;
  }

  // Detect which scene is active at current time
  const activeSceneIdx = currentTimeline.findIndex(s => curTime >= s.start && curTime < s.end);
  if (activeSceneIdx !== -1 && activeSceneIdx !== selectedIdx) {
    selectScene(activeSceneIdx, false);
  }
}


// ==========================================
// Single-Track Visual Timeline & Waveform
// ==========================================
function setupTimelineScrubber() {
  timelineTrackWrap.addEventListener('mousedown', (e) => {
    isDraggingScrubber = true;
    seekFromMouse(e);
  });

  window.addEventListener('mousemove', (e) => {
    if (isDraggingScrubber) {
      seekFromMouse(e);
    }
  });

  window.addEventListener('mouseup', () => {
    if (isDraggingScrubber) {
      isDraggingScrubber = false;
    }
  });
}

function seekFromMouse(e) {
  const rect = timelineTrackWrap.getBoundingClientRect();
  const clickX = e.clientX - rect.left;
  const pct = Math.max(0, Math.min(1, clickX / rect.width));
  const targetTime = pct * audioDuration;

  voiceoverAudio.currentTime = targetTime;
  currentTimeDisplay.innerText = formatTime(targetTime);
  playheadScrubber.style.left = `${pct * 100}%`;

  const activeSceneIdx = currentTimeline.findIndex(s => targetTime >= s.start && targetTime < s.end);
  if (activeSceneIdx !== -1 && activeSceneIdx !== selectedIdx) {
    selectScene(activeSceneIdx, false);
  }
}

function drawWaveform() {
  if (!waveformCanvas) return;
  const ctx = waveformCanvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const width = timelineTrackWrap.clientWidth || 800;
  const height = 36;

  waveformCanvas.width = width * dpr;
  waveformCanvas.height = height * dpr;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  // Background subtle grid
  ctx.fillStyle = 'rgba(255, 255, 255, 0.02)';
  ctx.fillRect(0, 0, width, height);


  const numBars = Math.floor(width / 3.5);
  const barWidth = 2.2;
  const centerY = height / 2;

  const grad = ctx.createLinearGradient(0, 0, width, 0);
  grad.addColorStop(0, '#8b5cf6');
  grad.addColorStop(0.5, '#38bdf8');
  grad.addColorStop(1, '#a78bfa');
  ctx.fillStyle = grad;

  for (let i = 0; i < numBars; i++) {
    const x = i * 3.5 + 1;
    const peak = waveformData[Math.floor(i / numBars * waveformData.length)] || 0;
    const amp = Math.max(1, Math.min(height, peak * height * 4));
    const y = centerY - amp / 2;
    ctx.beginPath();
    ctx.roundRect(x, y, barWidth, amp, [1.5]);
    ctx.fill();
  }
}

function renderTimelineBlocks() {
  timelineBlocksTrack.innerHTML = '';
  if (!currentTimeline || currentTimeline.length === 0 || audioDuration <= 0) return;

  currentTimeline.forEach((item, idx) => {
    const block = document.createElement('div');
    block.className = `timeline-scene-block ${idx === selectedIdx ? 'active' : ''}`;
    const pctWidth = (item.duration / audioDuration) * 100;
    block.style.width = `${pctWidth}%`;
    block.title = `#${idx + 1}: ${item.image_name} (${item.duration}s)`;
    block.dataset.idx = idx;

    const numSpan = document.createElement('span');
    numSpan.className = 'block-num';
    numSpan.innerText = `${idx + 1}`;
    block.appendChild(numSpan);
    addTrimHandle(block, idx);

    block.addEventListener('click', (e) => {
      e.stopPropagation();
      selectScene(idx, true);
    });

    timelineBlocksTrack.appendChild(block);
  });
}

function updateActiveTimelineBlock(idx) {
  const blocks = timelineBlocksTrack.children;
  for (let i = 0; i < blocks.length; i++) {
    if (i === idx) {
      blocks[i].classList.add('active');
    } else {
      blocks[i].classList.remove('active');
    }
  }
}


// ==========================================
// Compact Storyboard List & Drag-and-Drop
// ==========================================
function renderStoryboard() {
  compactSceneList.innerHTML = '';

  const filtered = currentTimeline.map((item, originalIdx) => ({ item, originalIdx }))
    .filter(({ item, originalIdx }) => {
      // Filter tab
      if (activeFilter === 'review') {
        const ai = calculateAiScore(item);
        if (!ai.needsReview) return false;
      }
      // Search query
      if (searchQuery) {
        const matchName = item.image_name.toLowerCase().includes(searchQuery);
        const matchScript = (item.script_line || '').toLowerCase().includes(searchQuery);
        const matchIdx = `${originalIdx + 1}`.includes(searchQuery);
        if (!matchName && !matchScript && !matchIdx) return false;
      }
      return true;
    });

  if (filtered.length === 0) {
    const emptyRow = document.createElement('div');
    emptyRow.style.cssText = "padding: 2.5rem; text-align: center; color: var(--text-muted); font-size: 0.9rem;";
    emptyRow.innerHTML = `No scenes matched the current filter.`;
    compactSceneList.appendChild(emptyRow);
    return;
  }

  filtered.forEach(({ item, originalIdx }) => {
    const row = document.createElement('div');
    row.className = `compact-scene-row ${originalIdx === selectedIdx ? 'selected' : ''}`;
    row.dataset.idx = originalIdx;
    row.draggable = true;

    const ai = calculateAiScore(item);
    const scriptBeat = item.script_line || "Speech synced scene beat...";

    row.innerHTML = `
      <div class="row-drag-handle" title="Drag to reorder scenes">⠿</div>
      <img class="row-thumb" src="/api/image-by-name/${encodeURIComponent(item.image_name)}" onerror="this.onerror=null; this.src='/api/image/${originalIdx}';" alt="${escapeHtml(item.image_name)}" loading="lazy">
      <div class="row-info">
        <div class="row-header-line">
          <span class="row-badge">#${originalIdx + 1}</span>
          <span class="row-title" title="${escapeHtml(item.image_name)}">${escapeHtml(item.image_name)}</span>
          <span class="row-duration">${item.duration.toFixed(1)}s</span>
          <span class="row-motion-pill">${formatMotionLabel(item.motion)}</span>
          <span class="row-match-pill ${ai.badge}">${ai.score}</span>
        </div>
        <div class="row-script-beat" title="${escapeHtml(scriptBeat)}">"${escapeHtml(scriptBeat)}"</div>
      </div>
    `;

    // Click to select
    row.addEventListener('click', (e) => {
      selectScene(originalIdx, true);
    });

    // Drag and Drop Events
    row.addEventListener('dragstart', (e) => {
      draggedSceneIdx = originalIdx;
      row.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    });

    row.addEventListener('dragend', () => {
      row.classList.remove('dragging');
      document.querySelectorAll('.compact-scene-row').forEach(r => r.classList.remove('drag-over'));
      draggedSceneIdx = null;
    });

    row.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      row.classList.add('drag-over');
    });

    row.addEventListener('dragleave', () => {
      row.classList.remove('drag-over');
    });

    row.addEventListener('drop', (e) => {
      e.preventDefault();
      row.classList.remove('drag-over');
      if (draggedSceneIdx !== null && draggedSceneIdx !== originalIdx) {
        reorderScenes(draggedSceneIdx, originalIdx);
      }
    });

    compactSceneList.appendChild(row);
  });
}

function updateActiveStoryboardRow(idx) {
  const rows = compactSceneList.querySelectorAll('.compact-scene-row');
  rows.forEach(r => {
    if (parseInt(r.dataset.idx) === idx) {
      r.classList.add('selected');
      r.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      r.classList.remove('selected');
    }
  });
}

function reorderScenes(fromIdx, toIdx) {
  if (currentTimeline.slice(Math.min(fromIdx,toIdx), Math.max(fromIdx,toIdx)+1).some(scene => scene.locked)) return;
  pushHistory();
  const moved = currentTimeline.splice(fromIdx, 1)[0];
  currentTimeline.splice(toIdx, 0, moved);
  recalculateTimelineTimings();
  selectScene(toIdx, true);
  renderTimelineBlocks();
  renderStoryboard();
  saveTimelineToServer();
}


// ==========================================
// Scene Selection & Scene Inspector
// ==========================================
function selectScene(idx, seekAudio = false) {
  if (idx < 0 || idx >= currentTimeline.length) return;
  selectedIdx = idx;
  const scene = currentTimeline[idx];

  updateLock(scene);
  showDepth(scene);
  field("matchNote").textContent = "";
  // Update Preview Screen
  previewSceneBadge.innerText = `#${String(idx + 1).padStart(3, '0')}`;
  previewMotionBadge.innerText = formatMotionLabel(scene.motion);
  previewSubtitleText.innerText = scene.script_line ? `"${scene.script_line}"` : '';

  // Update Motion Animation on Preview Image
  previewImage.className = 'preview-img';
  void previewImage.offsetWidth; // trigger reflow
  previewImage.className = `preview-img motion-${scene.motion || 'zoom_in'}`;
  previewImage.src = `/api/image-by-name/${encodeURIComponent(scene.image_name)}`;
  previewImage.onerror = () => {
    previewImage.src = `/api/image/${idx}`;
  };

  // Update Inspector Panel
  inspectSceneBadge.innerText = `#${String(idx + 1).padStart(3, '0')}`;
  inspectImageThumb.src = `/api/image-by-name/${encodeURIComponent(scene.image_name)}`;
  inspectImageThumb.onerror = () => {
    inspectImageThumb.src = `/api/image/${idx}`;
  };

  const ai = calculateAiScore(scene);
  aiMatchScoreText.className = `ai-match-badge ${ai.badge}`;
  aiMatchScoreText.innerText = `${ai.score}`;
  aiMatchDesc.innerText = ai.desc;

  inspectScriptText.value = scene.script_line || '';
  inspectDurationInput.value = scene.duration.toFixed(2);
  inspectTimeRangeDisplay.innerText = `${scene.start.toFixed(2)}s → ${scene.end.toFixed(2)}s`;
  inspectMotionSelect.value = scene.motion || 'zoom_in';
  inspectTransitionSelect.value = scene.transition || 'cut';

  activeScenePill.innerText = `Scene #${idx + 1} Selected`;

  // Update Highlights
  updateActiveTimelineBlock(idx);
  updateActiveStoryboardRow(idx);

  // Sync Audio playback if requested
  if (seekAudio && voiceoverAudio) {
    voiceoverAudio.currentTime = scene.start;
    currentTimeDisplay.innerText = formatTime(scene.start);
    if (audioDuration > 0) {
      playheadScrubber.style.left = `${(scene.start / audioDuration) * 100}%`;
    }
  }
}

function setupInspectorEvents() {
  // Duration Input
  inspectDurationInput.addEventListener('change', (e) => {
    let newDur = parseFloat(e.target.value);
    if (isNaN(newDur) || newDur < 0.5) newDur = 0.5;
    if (newDur > 60) newDur = 60;
    e.target.value = newDur.toFixed(2);

    pushHistory();
    const current = currentTimeline[selectedIdx];
    const neighbor = currentTimeline[selectedIdx+1] || currentTimeline[selectedIdx-1];
    if (!neighbor || neighbor.locked || neighbor.duration+current.duration-newDur < 0.25) {
      e.target.value = current.duration;
      return alert('Leave at least 0.25s for an unlocked adjacent scene.');
    }
    neighbor.duration = round3(neighbor.duration+current.duration-newDur);
    current.duration = newDur;
    recalculateTimelineTimings();
    inspectTimeRangeDisplay.innerText = `${currentTimeline[selectedIdx].start.toFixed(2)}s → ${currentTimeline[selectedIdx].end.toFixed(2)}s`;
    renderTimelineBlocks();
    renderStoryboard();
    saveTimelineToServer();
  });

  // Motion Select
  inspectMotionSelect.addEventListener('change', (e) => {
    const newMotion = e.target.value;
    pushHistory();
    currentTimeline[selectedIdx].motion = newMotion;
    showDepth(currentTimeline[selectedIdx]);
    previewMotionBadge.innerText = formatMotionLabel(newMotion);
    previewImage.className = 'preview-img';
    void previewImage.offsetWidth;
    previewImage.className = `preview-img motion-${newMotion}`;
    renderStoryboard();
    saveTimelineToServer();
  });

  // Transition Select
  inspectTransitionSelect.addEventListener('change', (e) => {
    const newTransition = e.target.value;
    pushHistory();
    currentTimeline[selectedIdx].transition = newTransition;
    saveTimelineToServer();
  });

  // Script text edit
  let scriptDebounce = null;
  inspectScriptText.addEventListener('input', (e) => {
    if (!scriptDebounce) pushHistory();
    const newText = e.target.value;
    currentTimeline[selectedIdx].words = [];
    currentTimeline[selectedIdx].script_line = newText;
    previewSubtitleText.innerText = newText ? `"${newText}"` : '';
    clearTimeout(scriptDebounce);
    scriptDebounce = setTimeout(() => {
      scriptDebounce = null;
      renderStoryboard();
      saveTimelineToServer();
    }, 600);
  });

  // Delete Scene
  btnDeleteScene.addEventListener('click', () => {
    if (currentTimeline.length <= 1) {
      alert("Timeline must have at least one scene.");
      return;
    }
    if (confirm(`Delete Scene #${selectedIdx + 1}? Timing will automatically recalculate.`)) {
      pushHistory();
      const neighbor = currentTimeline[selectedIdx + 1] || currentTimeline[selectedIdx - 1];
      if (neighbor.locked) return alert('Unlock the adjacent scene first.');
      neighbor.duration = round3(neighbor.duration + currentTimeline[selectedIdx].duration);
      currentTimeline.splice(selectedIdx, 1);
      recalculateTimelineTimings();
      if (selectedIdx >= currentTimeline.length) selectedIdx = currentTimeline.length - 1;
      selectScene(selectedIdx, true);
      renderTimelineBlocks();
      renderStoryboard();
      saveTimelineToServer();
    }
  });

  // Inspector Quick AI Suggest
  btnInspectorAiSuggest.addEventListener('click', () => {
    runAiImageSuggestionForScene(selectedIdx);
  });

  // Open Replace Image Modal
  btnOpenImageModal.addEventListener('click', openImagePickerModal);
}

function recalculateTimelineTimings() {
  let cur = 0.0;
  currentTimeline.forEach((item, idx) => {
    item.id = idx;
    if (item.start !== round3(cur) || item.end !== round3(cur + item.duration)) item.words = [];
    item.start = round3(cur);
    item.end = round3(cur + item.duration);
    cur += item.duration;
  });
  audioDuration = round3(cur);
  const mins = Math.floor(audioDuration / 60);
  const secs = (audioDuration % 60).toFixed(1);
  statDuration.innerText = `${mins}m ${secs}s`;
  statImages.innerText = `${currentTimeline.length} Scenes`;
  storyboardCount.innerText = `${currentTimeline.length} Scenes`;
  totalTimeDisplay.innerText = formatTime(audioDuration);
  updateReviewStats();
  drawWaveform();
}

function saveTimelineToServer() {
  if (!projectKey || !currentTimeline.length) return Promise.resolve(false);
  const body = JSON.stringify({timeline: currentTimeline, key: projectKey, mix: mixerState()});
  saveQueue = saveQueue.then(async () => {
    try {
      const response = await fetch('/api/timeline/save', {
        method: 'POST', headers: {'Content-Type':'application/json'}, body
      });
      await readAnalysisResponse(response);
      field('saveStatus').textContent = 'Saved';
      return true;
    } catch (error) {
      field('saveStatus').textContent = error.message;
      return false;
    }
  });
  return saveQueue;
}

function setupModals() {
  // Export Modal
  btnCloseExportModal.addEventListener('click', closeExportModal);
  exportModal.addEventListener('click', (e) => {
    if (e.target === exportModal) closeExportModal();
  });

  btnRenderPreview.addEventListener('click', () => startRender(true));
  btnRenderFull.addEventListener('click', () => startRender(false));

  // Image Picker Modal
  btnCloseImageModal.addEventListener('click', closeImagePickerModal);
  imagePickerModal.addEventListener('click', (e) => {
    if (e.target === imagePickerModal) closeImagePickerModal();
  });

  btnModalAiSuggest.addEventListener('click', () => {
    runAiImageSuggestionForScene(selectedIdx);
    closeImagePickerModal();
  });
}

function openExportModal() {
  exportModal.style.display = 'flex';
  updateStepper('export');
}

function closeExportModal() {
  exportModal.style.display = 'none';
  updateStepper('edit');
}

function openImagePickerModal() {
  modalSceneTarget.innerText = `#${String(selectedIdx + 1).padStart(3, '0')}`;
  imagePickerModal.style.display = 'flex';
  renderImagePoolGrid();
}

function closeImagePickerModal() {
  pickingOverlay = false;
  imagePickerModal.style.display = 'none';
}

function renderImagePoolGrid() {
  imagePoolGrid.innerHTML = '';
  const currentScene = currentTimeline[selectedIdx];
  const scriptText = (currentScene.script_line || '').toLowerCase();
  const keywords = scriptText.split(/\W+/).filter(w => w.length > 3);

  availableImagesPool.forEach((imgObj) => {
    const card = document.createElement('div');
    card.className = `pool-card ${currentScene.image_name === imgObj.filename ? 'active' : ''}`;

    // Score heuristic for recommendation badge
    let score = 70;
    const nameLower = imgObj.filename.toLowerCase();
    keywords.forEach(kw => {
      if (nameLower.includes(kw)) score += 12;
    });

    const isRecommended = currentScene.matches?.slice(0,3).includes(imgObj.filename);

    card.innerHTML = `
      <img src="${imgObj.url}" alt="${imgObj.filename}" loading="lazy">
      <div class="pool-card-name" title="${imgObj.filename}">${imgObj.filename}</div>
      ${isRecommended ? '<span class="pool-match-badge">AI Pick</span>' : ''}
    `;

    card.addEventListener('click', () => {
      if (pickingOverlay) addOverlay(imgObj.filename);
      else replaceSceneImage(selectedIdx, imgObj.filename);
      closeImagePickerModal();
    });

    imagePoolGrid.appendChild(card);
  });
}

function replaceSceneImage(sceneIdx, filename) {
  pushHistory();
  const scene = currentTimeline[sceneIdx];
  scene.image_name = filename;
  selectScene(sceneIdx, false);
  renderStoryboard();
  saveTimelineToServer();
}

async function runAiImageSuggestionForScene(sceneIdx) {
  const scene = currentTimeline[sceneIdx];
  if (!scene || scene.locked) return;
  const note = field('matchNote');
  note.textContent = 'Comparing narration with image content…';
  try {
    const response = await fetch('/api/matches?text=' + encodeURIComponent(scene.script_line), {method:'POST'});
    const names = await readAnalysisResponse(response);
    if (scene !== currentTimeline[selectedIdx] || scene.locked) return;
    const images = availableImagesPool.slice();
    availableImagesPool.sort((a,b) => {
      const rank = name => names.includes(name) ? names.indexOf(name) : names.length;
      return rank(a.filename) - rank(b.filename);
    });
    scene.matches = names;
    openImagePickerModal();
    availableImagesPool = images;
    note.textContent = 'Closest matches first. Choose an image to replace this scene.';
  } catch (err) {
    note.textContent = err.message;
  }
}

function setupUndoRedo() {
  btnUndo.addEventListener('click', undo);
  btnRedo.addEventListener('click', redo);
  updateUndoRedoUI();
}

function pushHistory() {
  const snapshot = JSON.stringify({timeline:currentTimeline,mix:mixerState()});
  historyStack.push(snapshot);
  if (historyStack.length > MAX_HISTORY) historyStack.shift();
  redoStack.length = 0; // clear redo on new action
  updateUndoRedoUI();
}

function undo() {
  if (historyStack.length === 0) return;
  const currentSnap = JSON.stringify({timeline:currentTimeline,mix:mixerState()});
  redoStack.push(currentSnap);

  const prevSnap = historyStack.pop();
  const snapshot = JSON.parse(prevSnap);
  currentTimeline = snapshot.timeline;
  applyMix(snapshot.mix);
  recalculateTimelineTimings();
  selectScene(Math.min(selectedIdx, currentTimeline.length - 1), true);
  renderTimelineBlocks();
  renderStoryboard();
  saveTimelineToServer();
  updateUndoRedoUI();
}

function redo() {
  if (redoStack.length === 0) return;
  const currentSnap = JSON.stringify({timeline:currentTimeline,mix:mixerState()});
  historyStack.push(currentSnap);

  const nextSnap = redoStack.pop();
  const snapshot = JSON.parse(nextSnap);
  currentTimeline = snapshot.timeline;
  applyMix(snapshot.mix);
  recalculateTimelineTimings();
  selectScene(Math.min(selectedIdx, currentTimeline.length - 1), true);
  renderTimelineBlocks();
  renderStoryboard();
  saveTimelineToServer();
  updateUndoRedoUI();
}

function updateUndoRedoUI() {
  btnUndo.disabled = historyStack.length === 0;
  btnRedo.disabled = redoStack.length === 0;
}


// ==========================================
// Keyboard Shortcuts
// ==========================================
function setupKeyboardShortcuts() {
  window.addEventListener('keydown', (e) => {
    // If typing inside an input or textarea, ignore shortcuts except Esc
    const tag = e.target.tagName.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
      if (e.key === 'Escape') {
        closeExportModal();
        closeImagePickerModal();
        e.target.blur();
      }
      return;
    }

    if (e.key === ' ') {
      e.preventDefault();
      togglePlayPause();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      jumpPrevScene();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      jumpNextScene();
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
      e.preventDefault();
      if (e.shiftKey) {
        redo();
      } else {
        undo();
      }
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
      e.preventDefault();
      redo();
    } else if (e.key === 'Escape') {
      closeExportModal();
      closeImagePickerModal();
    }
  });
}


// ==========================================
// Video Rendering & Terminal Monitoring
// ==========================================
async function startRender(isPreview) {
  if (currentTimeline.length === 0) {
    alert("Please import and analyze files first!");
    return;
  }

  if (!await saveTimelineToServer()) return;
  const resolution = selectResolution.value;
  const fps = parseInt(selectFps.value);
  const workers = parseInt(selectWorkers.value);

  btnRenderPreview.disabled = true;
  btnRenderFull.disabled = true;
  playerContainer.style.display = 'none';

  renderStatusLabel.innerText = isPreview ? "Status: Rendering 10s Preview..." : "Status: Rendering Full Master Video...";
  renderProgressPct.innerText = "0%";
  progressBarFill.style.width = "0%";
  terminalLog.innerHTML = `<div class="log-entry">[${new Date().toLocaleTimeString()}] Starting render pipeline (${resolution} @ ${fps}fps)...</div>`;

  try {
    const res = await fetch('/api/render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...exportSettings(isPreview), key: projectKey, is_preview: isPreview,
        preview_count: 10,
        resolution: resolution,
        fps: fps,
        workers: workers
      })
    });

    const data = await res.json();
    if (data.success) {
      addTerminalLog(`Job queued. Parallel rendering started with ${workers} CPU workers...`);
      startPolling();
    } else {
      alert("Render failed to queue: " + (data.detail || "Unknown error"));
      btnRenderPreview.disabled = false;
      btnRenderFull.disabled = false;
    }
  } catch (err) {
    alert("Network error: " + err.message);
    btnRenderPreview.disabled = false;
    btnRenderFull.disabled = false;
  }
}

function startPolling() {
  if (pollInterval) clearInterval(pollInterval);

  pollInterval = setInterval(async () => {
    try {
      const res = await fetch('/api/render/status');
      const job = await res.json();

      renderStatusLabel.innerText = `Status: ${job.status.toUpperCase()}`;
      renderProgressPct.innerText = `${job.progress}%`;
      progressBarFill.style.width = `${job.progress}%`;

      if (job.logs && job.logs.length > 0) {
        terminalLog.innerHTML = job.logs.map(l => `<div class="log-entry">${escapeHtml(l)}</div>`).join('');
        terminalLog.scrollTop = terminalLog.scrollHeight;
      }

      if (job.status === 'completed') {
        clearInterval(pollInterval);
        btnRenderPreview.disabled = false;
        btnRenderFull.disabled = false;

        savedFilePathText.innerText = "outputs/" + job.output_video;
        field('downloads').replaceChildren(...(job.outputs || []).map(name => {
          const link = document.createElement('a');
          link.href = '/api/download/' + name;
          link.textContent = name.split('_')[1] + ' ';
          return link;
        }));
        btnDownloadVideo.href = `/api/download/${job.output_video}`;
        btnDownloadVideo.download = job.output_video;

        btnOpenFolder.onclick = () => {
          fetch('/api/open-folder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename: job.output_video })
          });
        };

        playerContainer.style.display = 'flex';
      } else if (job.status === 'error') {
        clearInterval(pollInterval);
        btnRenderPreview.disabled = false;
        btnRenderFull.disabled = false;
        alert("Render Error: " + job.message);
      }
    } catch (err) {
      console.warn("Poll error:", err);
    }
  }, 1000);
}

function addTerminalLog(msg) {
  const time = new Date().toLocaleTimeString();
  const div = document.createElement('div');
  div.className = 'log-entry';
  div.innerText = `[${time}] ${msg}`;
  terminalLog.appendChild(div);
  terminalLog.scrollTop = terminalLog.scrollHeight;
}


// ==========================================
// Helper Utility Functions
// ==========================================
function formatTime(sec) {
  if (isNaN(sec) || sec < 0) return "00:00.000";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function formatMotionLabel(motion) {
  switch (motion) {
    case 'zoom_in': return 'Zoom In';
    case 'zoom_out': return 'Zoom Out';
    case 'pan_left': return 'Pan Left';
    case 'pan_right': return 'Pan Right';
    case 'zoom_top_left': return 'Zoom Top-Left';
    case 'zoom_bottom_right': return 'Zoom Bottom-Right';
    case 'parallax': return '3D parallax';
    case 'handheld': return 'Handheld';
    case 'cut': return 'Static Cut';
    default: return 'Zoom In';
  }
}

function calculateAiScore(scene) {
  if (scene.duration < 2) {
    return {score:'Short', badge:'low', needsReview:true, desc:'Under two seconds. Merge with the next scene for a longer hold.'};
  }
  if (scene.duration > 8) {
    return {score:'Long', badge:'medium', needsReview:true, desc:'Over eight seconds. Split at the playhead for another image.'};
  }
  return {score:'Steady', badge:'high', needsReview:false, desc:'Scene duration is between two and eight seconds.'};
}

function round3(num) {
  return Math.round(num * 1000) / 1000;
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
