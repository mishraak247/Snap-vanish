// A one-time setup page outside the Chrome extension. Only the chosen
// extension's lib directory is written, after the downloads are verified.
const choose = document.querySelector('#choose');
const message = document.querySelector('#status');
const progress = document.querySelector('#progress');

async function digest(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function checkFolder(directory) {
  let manifest;
  try {
    const handle = await directory.getFileHandle('manifest.json');
    manifest = JSON.parse(await (await handle.getFile()).text());
  } catch {
    // Show the same folder guidance for a missing or unreadable manifest.
  }
  if (manifest?.name !== 'Snap Vanish' || manifest?.background?.service_worker !== 'worker.js') {
    throw new Error('Choose the inner snap-vanish folder, inside the extracted repository.');
  }
  return directory.getDirectoryHandle('lib');
}

async function install(directory) {
  const lib = await checkFolder(directory);
  progress.hidden = false;
  progress.max = snapVanishAssets.length;
  progress.value = 0;
  for (const asset of snapVanishAssets) {
    message.textContent = 'Checking ' + asset.name + '…';
    let existing;
    try {
      existing = await lib.getFileHandle(asset.name);
    } catch (error) {
      if (error.name !== 'NotFoundError') throw error;
    }
    if (existing && await digest(await (await existing.getFile()).arrayBuffer()) === asset.sha256) {
      progress.value++;
      continue;
    }
    message.textContent = 'Downloading ' + asset.name + '…';
    const response = await fetch(asset.url, { credentials: 'omit' });
    if (!response.ok) throw new Error('Download failed for ' + asset.name + ' (HTTP ' + response.status + ').');
    const data = await response.arrayBuffer();
    if (await digest(data) !== asset.sha256) throw new Error('Checksum mismatch for ' + asset.name + '. File skipped.');
    const handle = existing || await lib.getFileHandle(asset.name, { create: true });
    const stream = await handle.createWritable();
    await stream.write(data);
    await stream.close();
    progress.value++;
  }
}

if (!window.showDirectoryPicker || typeof snapVanishAssets === 'undefined') {
  choose.disabled = true;
  message.textContent = 'Extract the full ZIP and open SETUP.html in desktop Chrome, or use the Node setup below.';
}
choose.addEventListener('click', async () => {
  choose.disabled = true;
  progress.hidden = true;
  message.className = '';
  try {
    const directory = await window.showDirectoryPicker({ mode: 'readwrite' });
    await install(directory);
    message.textContent = 'Ready! All seven files verified. Continue to step 2.';
    choose.textContent = 'Check files again';
  } catch (error) {
    message.className = 'error';
    message.textContent = error.name === 'AbortError'
      ? 'Selection canceled. Choose the folder to try again.'
      : error.message + ' You can retry or use the Node setup below.';
  } finally {
    choose.disabled = false;
  }
});
