let logoSource = null;
let editingProject = false;
const brandPanel = field('brandPanel');
const logoFrame = field('logoFrame');
const logoImage = field('logoImage');
const captionSwitches = ['importCaptions','editorCaptions','captionsOn'];
const logoSwitches = ['useLogo','exportLogo'];
const shapePaths = {
  circle: 'circle(50%)',
  star: 'polygon(50% 0%,66% 28%,97.55% 34.55%,75.68% 58.34%,79.39% 90.45%,50% 77%,20.61% 90.45%,24.32% 58.34%,2.45% 34.55%,34% 28%)',
  hexagon: 'polygon(50% 0,93.3% 25%,93.3% 75%,50% 100%,6.7% 75%,6.7% 25%)'
};

function placeBrandPanel(editor) {
  editingProject = editor;
  const anchor = editor ? field('notes') : field('importBranding');
  anchor.after(brandPanel);
  brandPanel.hidden = true;
}

function brandingSettings() {
  const seconds = Math.min(30, Math.max(1, Number(field('markSeconds').value) || 6));
  return {
    subtitles: field('captionsOn').checked,
    watermark: !logoSource ? null : {
      source: logoSource, enabled: field('useLogo').checked,
      shape: field('markShape').value, motion: field('markMotion').value,
      background: field('markBackground').value, seconds,
      x: Number(field('markX').value), y: Number(field('markY').value),
      size: Number(field('markSize').value), opacity: Number(field('markOpacity').value)/100
    }
  };
}

function restoreBranding(mix) {
  captionSwitches.forEach(id => field(id).checked = mix.subtitles ?? true);
  const mark = mix.watermark;
  logoSource = mark?.source || null;
  logoSwitches.forEach(id => field(id).checked = !!mark?.enabled);
  if (mark) {
    for (const key of ['Shape','Motion','Background','Seconds','Size','X','Y']) {
      field('mark'+key).value = mark[key.toLowerCase()];
    }
    field('markOpacity').value = Math.round(mark.opacity*100);
  }
  drawBranding();
}

function drawBranding() {
  const {watermark:mark,subtitles} = brandingSettings();
  previewSubtitleBox.hidden = !subtitles;
  logoSwitches.forEach(id => field(id).disabled = !mark);
  logoFrame.hidden = !mark?.enabled;
  field('markSample').replaceChildren();
  field('logoStatus').textContent = mark
    ? (editingProject ? 'Drag the logo in the preview to position it.' : 'The logo appears throughout your video.')
    : 'Choose a PNG, JPG or WebP image.';
  if (!mark) return;
  if (logoImage.dataset.source !== mark.source) {
    logoImage.dataset.source = mark.source;
    logoImage.src = '/api/watermarks/' + mark.source;
  }
  const ratio = mark.shape === 'rectangle' ? 1.65 : 1;
  logoFrame.style.cssText = 'left:'+mark.x+'%;top:'+mark.y+'%;height:'+mark.size+'%;aspect-ratio:'+ratio+
    ';transform:translate(-'+mark.x+'%,-'+mark.y+'%);background:'+mark.background+
    ';opacity:'+mark.opacity+';clip-path:'+(shapePaths[mark.shape] || 'none');
  logoImage.style.animation = mark.motion === 'still' ? 'none' : 'mark-'+mark.motion+' '+mark.seconds+'s linear infinite';
  const sample = logoFrame.cloneNode(true);
  sample.removeAttribute('id');
  sample.firstElementChild.removeAttribute('id');
  sample.hidden = false;
  sample.style.cssText += ';position:relative;left:auto;top:auto;transform:none;height:52px;overflow:hidden';
  field('markSample').append(sample);
}

function saveBranding() {
  if (editingProject) saveTimelineToServer();
}

for (const group of [captionSwitches,logoSwitches]) {
  for (const id of group) field(id).onchange = event => {
    group.forEach(key => field(key).checked = event.target.checked);
    drawBranding();
    saveBranding();
  };
}
for (const button of ['importMark','editMark','closeBrand']) {
  field(button).onclick = () => {
    brandPanel.hidden = !brandPanel.hidden;
    drawBranding();
  };
}
field('markControls').oninput = drawBranding;
field('markControls').onchange = () => {
  field('markSeconds').value = brandingSettings().watermark?.seconds || 6;
  drawBranding();
  saveBranding();
};
field('markCorner').onclick = () => {
  field('markShape').value = 'rectangle';
  field('markSize').value = 20;
  field('markOpacity').value = 100;
  field('markX').value = 99;
  field('markY').value = 98;
  drawBranding();
  saveBranding();
};
field('pickLogo').onclick = () => field('logoFile').click();
field('logoFile').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  const data = new FormData();
  data.append('image',file);
  const key = projectKey;
  field('pickLogo').disabled = true;
  field('logoStatus').textContent = 'Loading logo…';
  try {
    const result = await readAnalysisResponse(await fetch('/api/watermarks',{method:'POST',body:data}));
    if (key !== projectKey) return;
    logoSource = result.source;
    logoSwitches.forEach(id => field(id).checked = true);
    drawBranding();
    saveBranding();
  } catch (err) {
    field('logoStatus').textContent = err.message;
  } finally {
    field('pickLogo').disabled = false;
    event.target.value = '';
  }
};

logoFrame.onpointerdown = event => {
  event.preventDefault();
  const stage = field('logoStage').getBoundingClientRect();
  const frame = logoFrame.getBoundingClientRect();
  const dx = event.clientX-frame.left;
  const dy = event.clientY-frame.top;
  logoFrame.setPointerCapture(event.pointerId);
  logoFrame.onpointermove = e => {
    field('markX').value = 100*(e.clientX-stage.left-dx)/(stage.width-frame.width);
    field('markY').value = 100*(e.clientY-stage.top-dy)/(stage.height-frame.height);
    drawBranding();
  };
  logoFrame.onlostpointercapture = () => {
    logoFrame.onpointermove = null;
    saveBranding();
  };
};
drawBranding();
