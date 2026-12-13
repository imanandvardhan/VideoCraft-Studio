let layers = [];
let overlays = [];
let pickingOverlay = false;
const players = new Map();
const scorePlayer = new Audio();
scorePlayer.loop = true;
const voiceGain = field('voiceLevel');
const musicGain = field('musicLevel');
const scoreChoice = field('scoreChoice');

function mixerState() {
  return {
    ...brandingSettings(), tracks: layers, overlays, score: scoreChoice.value,
    voice_gain: Number(voiceGain.value)/100, volume: Number(musicGain.value)/100
  };
}

function applyMix(mix = {}) {
  restoreBranding(mix);
  overlays = mix.overlays || [];
  layers = mix.tracks || [];
  voiceGain.value = (mix.voice_gain ?? 1)*100;
  musicGain.value = field('volume').value = Math.round((mix.volume ?? .14)*100);
  scoreChoice.value = mix.score || 'auto';
  drawMixer();
}

function follow(player, seconds, volume, active) {
  player.volume = Math.min(1, Math.max(0, volume));
  if (!active || voiceoverAudio.paused) {
    player.pause();
    return;
  }
  if (Math.abs(player.currentTime-seconds)>.15) player.currentTime = seconds;
  if (player.paused) player.play().catch(() => {});
}

function syncMixer() {
  const time = voiceoverAudio.currentTime;
  overlays.forEach((art,i) => {
    const image = field('overlays').children[i];
    if (image) image.hidden = art.muted || time < art.start || time >= art.start+art.length;
  });
  voiceoverAudio.volume = Math.min(1,Number(voiceGain.value)/100);
  const beat = waveformData[Math.floor(time/audioDuration*waveformData.length)] || 0;
  const level = musicGain.value/100 * (beat > .025 ? .45 : 1);
  follow(scorePlayer, time % (scorePlayer.duration || Infinity), level, scoreChoice.value !== 'off');
  layers.forEach((track,i) => {
    const elapsed = time-track.start;
    const fade = track.fade ? Math.min(1,elapsed/track.fade,(track.length-elapsed)/track.fade) : 1;
    const player = players.get(i);
    if (player) follow(player, elapsed+track.offset, track.gain*fade,
      !track.muted && elapsed >= 0 && elapsed < track.length);
  });
}

function drawMixer() {
  for (const player of players.values()) player.pause();
  players.clear();
  if (scoreChoice.value !== 'off') {
    const url = '/api/score/' + scoreChoice.value + '?project=' + projectKey;
    if (scorePlayer.getAttribute('src') !== url) scorePlayer.src = url;
  }
  field('visualLanes').replaceChildren();
  field('overlays').replaceChildren();
  overlays.forEach(art => {
    const image = document.createElement('img');
    image.src = '/api/image-by-name/'+encodeURIComponent(art.name);
    image.style.cssText = 'width:'+art.size+'%;left:'+art.x+'%;top:'+art.y+'%;opacity:'+art.opacity+
      ';transform:translate(-'+art.x+'%,-'+art.y+'%);max-height:100%;object-fit:contain';
    field('overlays').append(image);
  });
  const lanes = field('audioLanes');
  lanes.replaceChildren();
  if (scoreChoice.value !== 'off') {
    const score = document.createElement('div');
    score.className = 'scoreRail';
    score.textContent = '♫  ' + scoreChoice.selectedOptions[0].text + '  ·  duck under voice';
    lanes.append(score);
  }
  layers.forEach((track,index) => {
    const audio = new Audio('/api/layers/' + track.source);
    audio.preload = 'metadata';
    players.set(index, audio);
  });
  drawTracks(layers, lanes, false);
  drawTracks(overlays, field('visualLanes'), true);
  syncMixer();
}

function drawTracks(tracks, lanes, visual) {
  tracks.forEach((track,index) => {
    const lane = document.createElement('div');
    lane.className = 'audioLane';
    const clip = document.createElement('button');
    clip.className = 'clip';
    clip.textContent = track.name;
    clip.title = track.name;
    clip.style.left = track.start/audioDuration*100+'%';
    clip.style.width = Math.min(track.length,audioDuration-track.start)/audioDuration*100+'%';
    clip.style.opacity = track.muted ? .45 : 1;
    lane.append(clip);
    const controls = document.createElement('div');
    controls.className = 'layerTools';
    const fields = visual ? {start:'Start',length:'Length',size:'Size %',x:'X %',y:'Y %',opacity:'Opacity'}
      : {start:'Start',offset:'Trim in',length:'Length',gain:'Gain',fade:'Fade'};
    for (const [key,title] of Object.entries(fields)) {
      const label = document.createElement('label');
      label.append(title);
      const input = document.createElement('input');
      input.type = 'number';
      input.step = '.05';
      input.min = 0;
      input.value = round3(track[key]);
      input.onchange = () => {
        pushHistory();
        const max = {start:audioDuration-.05,offset:track.total-.05,length:track.total-track.offset,gain:2,fade:track.length/2};
        if (visual) Object.assign(max,{size:100,x:100,y:100,opacity:1,length:audioDuration});
        track[key] = Math.max(key === 'length' || key === 'size' ? .05 : 0, Math.min(input.valueAsNumber || 0, max[key]));
        if (!visual) {
          track.length = Math.min(track.length,track.total-track.offset);
          track.fade = Math.min(track.fade,track.length/2);
        }
        commitMix();
      };
      label.append(input);
      controls.append(label);
    }
    const actions = {
      [track.muted ? 'Unmute' : 'Mute']: () => { track.muted = !track.muted; },
      Duplicate: () => tracks.push({...track, start:Math.min(audioDuration-.05,track.start+track.length)}),
      Remove: () => tracks.splice(index,1)
    };
    for (const [name,action] of Object.entries(actions)) {
      const button = document.createElement('button');
      button.textContent = name;
      button.onclick = () => { pushHistory(); action(); commitMix(); };
      controls.append(button);
    }
    clip.onpointerdown = event => {
      clip.setPointerCapture(event.pointerId);
      const initial = track.start;
      let start = initial;
      clip.onpointermove = e => {
        start = Math.min(audioDuration-.05,Math.max(0,initial+(e.clientX-event.clientX)*audioDuration/lane.clientWidth));
        clip.style.left = start/audioDuration*100+'%';
      };
      clip.onpointerup = () => {
        clip.onpointermove = null;
        if (start !== initial) {
          pushHistory();
          track.start = round3(start);
          commitMix();
        }
      };
    };
    lanes.append(lane,controls);
  });
}

function commitMix() {
  drawMixer();
  saveTimelineToServer();
}
for (const control of [scoreChoice,voiceGain,musicGain,field('volume')]) {
  control.addEventListener('pointerdown', pushHistory);
  control.addEventListener('input', () => {
    if (control === musicGain || control === field('volume')) {
      musicGain.value = field('volume').value = control.value;
    }
    syncMixer();
  });
  control.addEventListener('change', commitMix);
}
field('addLayer').onclick = () => field('layerFile').click();
field('layerFile').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  const form = new FormData();
  form.append('audio', file);
  const key = projectKey;
  try {
    const layer = await readAnalysisResponse(await fetch('/api/layers',{method:'POST',body:form}));
    if (key !== projectKey) return;
    pushHistory();
    layer.start = Math.min(voiceoverAudio.currentTime,audioDuration-.05);
    layers.push(layer);
    commitMix();
    field('layerMessage').textContent = '';
  } catch (error) {
    field('layerMessage').textContent = error.message;
  } finally { event.target.value = ''; }
};
for (const event of ['play','pause','seeked','timeupdate']) voiceoverAudio.addEventListener(event,syncMixer);

field('addVisual').onclick = () => {
  pickingOverlay = true;
  openImagePickerModal();
};
function addOverlay(name) {
  pushHistory();
  const start = Math.min(voiceoverAudio.currentTime,audioDuration-.05);
  overlays.push({name,start,length:Math.min(4,audioDuration-start),size:30,x:95,y:5,opacity:1,muted:false});
  commitMix();
}

const depthProxy = field('depthProxy');
let depthRequest;
function showDepth(scene) {
  clearTimeout(depthRequest);
  depthProxy.pause();
  depthProxy.hidden = true;
  if (scene.motion !== 'parallax') return;
  depthRequest = setTimeout(() => {
    const path = '/api/depth-preview/' + encodeURIComponent(scene.image_name) + '?project=' + projectKey;
    if (depthProxy.getAttribute('src') === path) syncDepth();
    else depthProxy.src = path;
  }, 180);
}
function syncDepth() {
  const scene = currentTimeline[selectedIdx];
  if (scene?.motion !== 'parallax' || depthProxy.readyState < 2) return;
  const name = encodeURIComponent(scene.image_name);
  if (!depthProxy.src.includes('/'+name+'?project='+projectKey)) return;
  const ratio = depthProxy.duration / scene.duration;
  const seconds = Math.max(0, Math.min(depthProxy.duration, (voiceoverAudio.currentTime-scene.start)*ratio));
  depthProxy.hidden = false;
  if (Math.abs(depthProxy.currentTime-seconds) > .12) depthProxy.currentTime = seconds;
  depthProxy.playbackRate = Math.max(.25, Math.min(4,ratio));
  if (voiceoverAudio.paused) depthProxy.pause();
  else if (depthProxy.paused && seconds < depthProxy.duration) depthProxy.play().catch(() => {});
}
depthProxy.onloadeddata = syncDepth;
for (const event of ['play','pause','seeked','timeupdate']) voiceoverAudio.addEventListener(event,syncDepth);
