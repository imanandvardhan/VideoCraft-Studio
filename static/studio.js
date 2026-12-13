const field = id => document.getElementById(id);
let waveformData = [];
let projectKey;
let saveQueue = Promise.resolve();
let stopAt = null;

function autoSettings() {
  return {
    minimum: Number(field('minTime').value),
    maximum: Number(field('maxTime').value),
    style: field('styleMode').value,
    speech: field('speechMode').checked
  };
}

function exportSettings(preview) {
  return {
    ...mixerState(),
    music: field('musicPath').value.trim().replace(/^"|"$/g, ''),
    volume: Number(field('volume').value) / 100,
    subtitles: field('captionsOn').checked,
    font: field('subFont').value, color: field('subColor').value, position: Number(field('subPosition').value),
    denoise: field('cleanOn').checked,
    effects: field('fxOn').checked,
    gpu: field('gpuOn').checked,
    quality: Number(field('quality').value),
    batch: !preview && field('batchOn').checked ? ['1280x720','1080x1920'] : []
  };
}

async function loadStudio(restoreMix = true) {
  const state = await readAnalysisResponse(await fetch('/api/state'));
  projectKey = state.key;
  if (restoreMix) applyMix(state.mix);
  const studio = state.studio || {};
  waveformData = studio.wave || [];
  field('studioInfo').textContent = [studio.style, studio.words ? studio.words + ' words detected' : 'Pause timing'].filter(Boolean).join(' Â· ');
  field('notes').textContent = (studio.notes || []).join(' Â· ');
  drawWaveform();
  listProjects();
}

async function listProjects() {
  const projects = await readAnalysisResponse(await fetch('/api/projects'));
  const recent = field('recent');
  recent.replaceChildren();
  if (projects.length) recent.append('Recent projects');
  for (const project of projects) {
    const button = document.createElement('button');
    button.textContent = project.name;
    button.onclick = async () => {
      try {
        await readAnalysisResponse(await fetch('/api/projects/open/' + project.id, {method:'POST'}));
        location.reload();
      } catch (error) { alert(error.message); }
    };
    const entry = document.createElement('div');
    entry.className = 'recentEntry';
    const remove = document.createElement('button');
    remove.textContent = 'Delete';
    remove.className = 'deleteProject';
    remove.setAttribute('aria-label', 'Delete ' + project.name);
    remove.onclick = async () => {
      if (!confirm('Delete saved project “' + project.name + '”? Source media and exported videos stay on disk.')) return;
      remove.disabled = true;
      try {
        await saveQueue;
        const response = await fetch('/api/projects/' + project.id, {method:'DELETE'});
        const result = await readAnalysisResponse(response);
        if (result.current) {
          projectKey = null;
          currentTimeline = [];
          historyStack.length = redoStack.length = 0;
        }
        await listProjects();
      } catch (error) {
        remove.disabled = false;
        alert(error.message);
      }
    };
    entry.append(button, remove);
    recent.append(entry);
  }
}
listProjects();

field('showProjects').onclick = async () => {
  if (await saveTimelineToServer()) {
    await listProjects();
    showMediaSelector();
  }
};
field('saveCopy').onclick = async () => {
  const name = prompt('Save a copy as');
  if (!name || !await saveTimelineToServer()) return;
  await readAnalysisResponse(await fetch('/api/projects/copy?name=' + encodeURIComponent(name), {method:'POST'}));
  await loadStudio();
};
field('stopJob').onclick = () => fetch('/api/render/cancel', {method:'POST'});
field('fullScreen').onclick = () => field('previewScreen').requestFullscreen();
field('trackZoom').oninput = event => {
  field('rails').style.width = event.target.value * 100 + '%';
  drawWaveform();
};
field('playScene').onclick = () => {
  const scene = currentTimeline[selectedIdx];
  voiceoverAudio.currentTime = scene.start;
  stopAt = scene.end;
  voiceoverAudio.play();
};
voiceoverAudio.addEventListener('timeupdate', () => {
  if (stopAt !== null && voiceoverAudio.currentTime >= stopAt) {
    voiceoverAudio.pause();
    stopAt = null;
  }
  const scene = currentTimeline[selectedIdx];
  if (!scene?.words?.length) return;
  const index = scene.words.findIndex(word => word[1] >= voiceoverAudio.currentTime);
  const start = Math.floor(index / 6) * 6;
  previewSubtitleText.replaceChildren();
  if (index < 0) return;
  scene.words.slice(start, start + 6).forEach((word, offset) => {
    const span = document.createElement('span');
    span.textContent = word[2] + ' ';
    if (offset + start === index) span.style.color = '#fcd34d';
    previewSubtitleText.append(span);
  });
});

function updateLock(scene) {
  field('lockScene').checked = !!scene.locked;
  for (const control of field('sceneInspectorPanel').querySelectorAll('input,button,textarea,select')) {
    if (!['lockScene','playScene'].includes(control.id)) control.disabled = !!scene.locked;
  }
}
field('lockScene').onchange = event => {
  pushHistory();
  const scene = currentTimeline[selectedIdx];
  scene.locked = event.target.checked;
  updateLock(scene);
  renderTimelineBlocks();
  saveTimelineToServer();
};

function refreshCuts() {
  recalculateTimelineTimings();
  renderTimelineBlocks();
  renderStoryboard();
  selectScene(selectedIdx, true);
  saveTimelineToServer();
}
field('splitScene').onclick = () => {
  const scene = currentTimeline[selectedIdx];
  const cut = voiceoverAudio.currentTime;
  if (cut < scene.start + 0.25 || cut > scene.end - 0.25) return alert('Move the playhead inside the scene.');
  pushHistory();
  const tokens = scene.script_line.split(/\s+/);
  const position = Math.round(tokens.length * (cut - scene.start) / scene.duration);
  const next = {...scene, words:[], duration:round3(scene.end-cut), script_line:tokens.slice(position).join(' ')};
  scene.duration = round3(cut - scene.start);
  scene.words = [];
  scene.script_line = tokens.slice(0,position).join(' ');
  currentTimeline.splice(selectedIdx+1, 0, next);
  refreshCuts();
};
field('mergeScene').onclick = () => {
  const scene = currentTimeline[selectedIdx];
  const next = currentTimeline[selectedIdx+1];
  if (!next || next.locked) return alert('Choose a scene with an unlocked next scene.');
  pushHistory();
  scene.duration = round3(scene.duration + next.duration);
  scene.script_line += ' ' + next.script_line;
  scene.words = [];
  currentTimeline.splice(selectedIdx+1, 1);
  refreshCuts();
};

field('editFirst').onclick = handleAnalyzeAndBuild;

function addTrimHandle(block, index) {
  const left = currentTimeline[index];
  const right = currentTimeline[index+1];
  if (!right || left.locked || right.locked) return;
  const handle = document.createElement('div');
  handle.style.cssText = 'position:absolute;right:0;top:0;height:100%;width:5px;cursor:ew-resize;z-index:5';
  handle.title = 'Drag to adjust cut';
  block.append(handle);
  handle.onmousedown = event => {
    if (left.locked || right.locked || left.duration + right.duration < 0.5) return;
    event.stopPropagation();
    event.preventDefault();
    const width = timelineBlocksTrack.getBoundingClientRect().width;
    const total = left.duration + right.duration;
    const initial = left.duration;
    const move = e => {
      const seconds = initial + (e.clientX-event.clientX)*audioDuration/width;
      const value = Math.max(0.25,Math.min(total-0.25, seconds));
      block.style.width = value/audioDuration*100 + '%';
      block.nextElementSibling.style.width = (total-value)/audioDuration*100 + '%';
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', e => {
      window.removeEventListener('mousemove', move);
      if (Math.abs(e.clientX-event.clientX)<2) return renderTimelineBlocks();
      pushHistory();
      left.duration = round3(parseFloat(block.style.width)*audioDuration/100);
      right.duration = round3(total-left.duration);
      refreshCuts();
    }, {once:true});
  };
}
