/**
 * Thanos Snap – Disappear on Calls
 * Popup Controller (popup/popup.js)
 *
 * Hydrates controls from chrome.storage.local (via background.js) and session privacy
 * counters from chrome.storage.session, then relays every setting change immediately.
 */

const PRESET_LABELS = {
  'home-office': 'Home Office',
  cafe: 'Café',
  library: 'Library'
};

const els = {
  enabled: document.getElementById('toggle-enabled'),
  statusLine: document.getElementById('status-line'),
  btnSnapNow: document.getElementById('btn-snap-now'),
  siteProfile: document.getElementById('select-site-profile'),
  btnCapturePlate: document.getElementById('btn-capture-plate'),
  plateImg: document.getElementById('plate-thumb-img'),
  plateEmpty: document.getElementById('plate-thumb-empty'),
  platePreset: document.getElementById('select-plate-preset'),
  aiInpainting: document.getElementById('toggle-ai-inpainting'),
  sensitivity: document.getElementById('range-sensitivity'),
  valSensitivity: document.getElementById('val-sensitivity'),
  duration: document.getElementById('range-duration'),
  valDuration: document.getElementById('val-duration'),
  direction: document.getElementById('select-direction'),
  style: document.getElementById('select-style'),
  halfSnap: document.getElementById('toggle-half-snap'),
  multiHand: document.getElementById('toggle-multi-hand'),
  stealth: document.getElementById('toggle-stealth'),
  silence: document.getElementById('toggle-silence'),
  silenceMinutes: document.getElementById('input-silence-minutes'),
  metricSnaps: document.getElementById('metric-snap-count'),
  metricDisappeared: document.getElementById('metric-disappeared-sec')
};

let currentSiteKey = 'meet.google.com';
let cleanPlatesMap = {};

function renderCleanPlateThumb(plateId) {
  const plate = cleanPlatesMap[plateId];
  if (plate && plate.dataUrl) {
    els.plateImg.src = plate.dataUrl;
    els.plateImg.hidden = false;
    els.plateEmpty.hidden = true;
  } else {
    els.plateImg.hidden = true;
    els.plateEmpty.hidden = false;
    els.plateEmpty.textContent = `No ${PRESET_LABELS[plateId] || 'room'} plate`;
  }
}

function renderRuntimeState(runtimeState, metrics) {
  if (runtimeState) {
    els.statusLine.textContent = runtimeState.statusText || 'Waiting for camera…';
    if (runtimeState.vanished) {
      els.btnSnapNow.textContent = 'Snap back (Reappear)';
      els.btnSnapNow.classList.add('is-vanished');
    } else {
      els.btnSnapNow.textContent = 'Snap now';
      els.btnSnapNow.classList.remove('is-vanished');
    }
  }

  if (metrics) {
    els.metricSnaps.textContent = String(metrics.snapCount || 0);
    els.metricDisappeared.textContent = `${metrics.totalDisappearedSeconds || 0}s`;
  }
}

function hydrateSettings(settings) {
  els.enabled.checked = Boolean(settings.enabled);
  els.sensitivity.value = String(settings.sensitivity ?? 0.6);
  els.valSensitivity.textContent = `${Math.round((settings.sensitivity ?? 0.6) * 100)}%`;

  els.duration.value = String(settings.dustDuration ?? 1.6);
  els.valDuration.textContent = `${Number(settings.dustDuration ?? 1.6).toFixed(1)} s`;

  els.direction.value = settings.dustDirection || 'Wind';
  els.style.value = settings.effectStyle || 'Dust';
  els.halfSnap.checked = Boolean(settings.halfSnap);
  els.aiInpainting.checked = Boolean(settings.aiInpainting);
  els.multiHand.checked = settings.multiHandSnap !== false;
  els.stealth.checked = Boolean(settings.stealthMode);
  els.silence.checked = Boolean(settings.silenceAutoSnap);
  els.silenceMinutes.value = String(settings.silenceMinutes ?? 3);

  const activePlateId = settings.activePlateId || 'home-office';
  els.platePreset.value = activePlateId;
  renderCleanPlateThumb(activePlateId);
}

async function persistPartial(partial) {
  await chrome.runtime.sendMessage({
    type: 'UPDATE_SETTINGS',
    siteKey: currentSiteKey,
    settings: partial
  });
}

async function loadState() {
  const res = await chrome.runtime.sendMessage({ type: 'GET_POPUP_STATE' });
  if (!res || !res.ok) return;

  cleanPlatesMap = res.cleanPlates || {};
  if (res.runtimeState?.activeSite && Array.from(els.siteProfile.options).some((o) => o.value === res.runtimeState.activeSite)) {
    currentSiteKey = res.runtimeState.activeSite;
    els.siteProfile.value = currentSiteKey;
  }

  hydrateSettings(res.settings);
  renderRuntimeState(res.runtimeState, res.metrics);
}

// ---------------------------------------------------------------------------
// Wire all interactive popup controls
// ---------------------------------------------------------------------------

els.enabled.addEventListener('change', () => persistPartial({ enabled: els.enabled.checked }));

els.btnSnapNow.addEventListener('click', async () => {
  const res = await chrome.runtime.sendMessage({ type: 'TRIGGER_SNAP' });
  if (res && res.ok) {
    renderRuntimeState(res.runtimeState, res.metrics);
  }
});

els.siteProfile.addEventListener('change', async () => {
  currentSiteKey = els.siteProfile.value;
  const store = await chrome.storage.local.get(['globalSettings', 'siteProfiles']);
  const merged = {
    ...(store.globalSettings || {}),
    ...((store.siteProfiles || {})[currentSiteKey] || {})
  };
  hydrateSettings(merged);
});

els.btnCapturePlate.addEventListener('click', async () => {
  const plateId = els.platePreset.value;
  const plateName = PRESET_LABELS[plateId] || 'Custom Room';
  els.btnCapturePlate.textContent = 'Capturing…';
  els.btnCapturePlate.disabled = true;

  const res = await chrome.runtime.sendMessage({
    type: 'CAPTURE_CLEAN_PLATE',
    plateId,
    plateName
  });

  els.btnCapturePlate.textContent = 'Capture clean plate';
  els.btnCapturePlate.disabled = false;

  if (res && res.ok) {
    cleanPlatesMap = res.cleanPlates || cleanPlatesMap;
    renderCleanPlateThumb(plateId);
  } else {
    els.statusLine.textContent = res?.error || 'Open a video call camera first';
  }
});

els.platePreset.addEventListener('change', () => {
  const plateId = els.platePreset.value;
  renderCleanPlateThumb(plateId);
  persistPartial({ activePlateId: plateId });
});

els.aiInpainting.addEventListener('change', () => {
  persistPartial({ aiInpainting: els.aiInpainting.checked });
});

els.sensitivity.addEventListener('input', () => {
  const val = Number(els.sensitivity.value);
  els.valSensitivity.textContent = `${Math.round(val * 100)}%`;
  persistPartial({ sensitivity: val });
});

els.duration.addEventListener('input', () => {
  const val = Number(els.duration.value);
  els.valDuration.textContent = `${val.toFixed(1)} s`;
  persistPartial({ dustDuration: val });
});

els.direction.addEventListener('change', () => {
  persistPartial({ dustDirection: els.direction.value });
});

els.style.addEventListener('change', () => {
  persistPartial({ effectStyle: els.style.value });
});

els.halfSnap.addEventListener('change', () => {
  persistPartial({ halfSnap: els.halfSnap.checked });
});

els.multiHand.addEventListener('change', () => {
  persistPartial({ multiHandSnap: els.multiHand.checked });
});

els.stealth.addEventListener('change', () => {
  persistPartial({ stealthMode: els.stealth.checked });
});

els.silence.addEventListener('change', () => {
  persistPartial({ silenceAutoSnap: els.silence.checked });
});

els.silenceMinutes.addEventListener('change', () => {
  const minutes = Math.max(0.5, Math.min(60, Number(els.silenceMinutes.value) || 3));
  els.silenceMinutes.value = String(minutes);
  persistPartial({ silenceMinutes: minutes });
});

// Live state updates pushed from background.js while popup is open
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.target === 'popup' && msg.type === 'STATE_CHANGED') {
    renderRuntimeState(msg.runtimeState, msg.metrics);
  }
});

// Refresh disappeared seconds live every second while popup is open
setInterval(async () => {
  const res = await chrome.runtime.sendMessage({ type: 'GET_POPUP_STATE' }).catch(() => null);
  if (res && res.ok) {
    renderRuntimeState(res.runtimeState, res.metrics);
  }
}, 1000);

loadState();
