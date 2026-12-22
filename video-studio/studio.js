'use strict';
const editor = document.getElementById('editor');
const status = document.getElementById('status');
const files = document.getElementById('media');
const addFiles = document.getElementById('import');
const fullScreen = document.getElementById('full');
const origin = window.location.origin;
let ready = false;

function downloadFile(name, bytes) {
  const url = URL.createObjectURL(new Blob([bytes]));
  const link = document.createElement('a');
  link.href = url;
  link.download = name.split(/[\\/]/).pop() || 'filmcraft-export';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

window.addEventListener('message', ({source, origin: sender, data}) => {
  if (source !== editor.contentWindow || sender !== origin) return;
  if (data?.type === 'filmcraft:ready') {
    ready = true;
    addFiles.disabled = false;
    status.textContent = 'Private workspace. Import, save, and export stay in this browser or on this device.';
  } else if (data?.type === 'filmcraft:failed') {
    ready = false;
    addFiles.disabled = true;
    status.textContent = 'FilmCraft could not open in this browser.';
  } else if (data?.type === 'filmcraft:save' && typeof data.name === 'string' &&
      (data.bytes instanceof ArrayBuffer || ArrayBuffer.isView(data.bytes))) {
    downloadFile(data.name, data.bytes);
    status.textContent = 'Saved to this device.';
  }
});

addFiles.addEventListener('click', () => files.click());
files.addEventListener('change', async () => {
  const selected = Array.from(files.files);
  files.value = '';
  if (!ready || !selected.length) return;
  if (selected.some(file => file.size > 512 * 1024 * 1024)) {
    status.textContent = 'Choose files of 512 MB or less.';
    return;
  }
  addFiles.disabled = true;
  try {
    for (const file of selected) {
      const bytes = await file.arrayBuffer();
      editor.contentWindow.postMessage({type: 'filmcraft:open', name: file.name, bytes}, origin, [bytes]);
    }
    status.textContent = 'Files sent to the editor. Your originals stay on this device.';
  } catch (_) {
    status.textContent = 'The files could not be opened. Try importing one file at a time.';
  } finally {
    addFiles.disabled = !ready;
  }
});
if (editor.requestFullscreen && document.fullscreenEnabled) {
  fullScreen.hidden = false;
  fullScreen.addEventListener('click', () => editor.requestFullscreen().catch(() => {
    status.textContent = 'Full screen is unavailable in this browser.';
  }));
}
editor.src = './editor/?host=parent&empty';
setTimeout(() => {
  if (!ready) status.textContent = 'The editor has not started. Reload to try again.';
}, 90000);
