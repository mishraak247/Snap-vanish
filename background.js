/**
 * Thanos Snap – Disappear on Calls
 * MV3 Service Worker (background.js)
 *
 * Responsibilities:
 * 1. Maintain the single offscreen document (reason: USER_MEDIA) where all local
 *    camera/audio inference, segmentation, inpainting, and particle rendering live.
 * 2. Inject a lightweight ISOLATED-world relay into call tabs using chrome.scripting
 *    so the MAIN-world content/inject.js can pass MessageChannel ports and frames
 *    without exposing extension privileges to the web page.
 * 3. Manage per-site meeting profiles (chrome.storage.local), session privacy stats
 *    (chrome.storage.session), keyboard shortcut commands, and Stealth Mode icons.
 */

const OFFSCREEN_PATH = 'offscreen/offscreen.html';

const SUPPORTED_SITES = [
  'meet.google.com',
  'teams.microsoft.com',
  'zoom.us',
  'web.whatsapp.com'
];

const DEFAULT_SETTINGS = {
  enabled: true,
  sensitivity: 0.6,
  dustDuration: 1.6,
  dustDirection: 'Wind',
  effectStyle: 'Dust',
  halfSnap: false,
  aiInpainting: false,
  silenceAutoSnap: false,
  silenceMinutes: 3,
  stealthMode: false,
  multiHandSnap: true,
  activePlateId: 'home-office'
};

let creatingOffscreenPromise = null;
let runtimeState = {
  vanished: false,
  cameraActive: false,
  activeSite: '',
  activeTabId: null,
  statusText: 'Waiting for camera…'
};

/**
 * Resolve a URL to one of our meeting-aware profile keys (or raw hostname).
 */
function resolveSiteKey(urlString) {
  try {
    const hostname = new URL(urlString).hostname.toLowerCase();
    for (const site of SUPPORTED_SITES) {
      if (hostname === site || hostname.endsWith('.' + site)) {
        return site;
      }
    }
    return hostname;
  } catch {
    return '';
  }
}

/**
 * Load merged settings for a specific meeting site profile from chrome.storage.local.
 */
async function loadSettingsForSite(siteKey) {
  const data = await chrome.storage.local.get(['globalSettings', 'siteProfiles', 'cleanPlates']);
  const globalSettings = { ...DEFAULT_SETTINGS, ...(data.globalSettings || {}) };
  const siteProfiles = data.siteProfiles || {};
  const siteOverride = siteKey && siteProfiles[siteKey] ? siteProfiles[siteKey] : {};
  return {
    settings: { ...globalSettings, ...siteOverride },
    cleanPlates: data.cleanPlates || {},
    siteProfiles
  };
}

/**
 * Persist settings globally and under the active meeting site's profile.
 */
async function saveSettings(partialSettings, siteKey) {
  const data = await chrome.storage.local.get(['globalSettings', 'siteProfiles']);
  const nextGlobal = { ...DEFAULT_SETTINGS, ...(data.globalSettings || {}), ...partialSettings };
  const siteProfiles = data.siteProfiles || {};

  if (siteKey && SUPPORTED_SITES.includes(siteKey)) {
    siteProfiles[siteKey] = {
      ...(siteProfiles[siteKey] || {}),
      ...partialSettings
    };
  }

  await chrome.storage.local.set({
    globalSettings: nextGlobal,
    siteProfiles
  });

  return nextGlobal;
}

/**
 * Ensure the MV3 offscreen document exists (single-flight guard prevents race errors).
 */
async function ensureOffscreenDocument() {
  if (chrome.runtime.getContexts) {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)]
    });
    if (contexts.length > 0) return;
  }

  if (creatingOffscreenPromise) {
    await creatingOffscreenPromise;
    return;
  }

  creatingOffscreenPromise = chrome.offscreen.createDocument({
    url: OFFSCREEN_PATH,
    reasons: ['USER_MEDIA'],
    justification: 'Local MediaPipe hand tracking, selfie segmentation, AudioWorklet snap detection, and dust canvas compositing.'
  });

  try {
    await creatingOffscreenPromise;
  } finally {
    creatingOffscreenPromise = null;
  }
}

/**
 * Render either a completely transparent 16x16 icon (Stealth Mode) or our crisp
 * amber dust emblem using OffscreenCanvas so no external PNG icon files are needed.
 */
async function applyStealthIcon(stealthEnabled) {
  try {
    const canvas = new OffscreenCanvas(32, 32);
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 32, 32);

    if (!stealthEnabled) {
      // Dark rounded tile with warm amber disintegration sparks
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(2, 2, 28, 28, 7);
      ctx.fill();

      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Solid left half + dispersing right particles
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(8, 9, 7, 14);
      const specks = [
        [17, 10, 3], [21, 8, 2], [18, 15, 3],
        [23, 13, 2], [17, 20, 2.5], [22, 19, 2], [25, 16, 1.5]
      ];
      for (const [x, y, s] of specks) {
        ctx.fillRect(x, y, s, s);
      }
    }

    const imageData = ctx.getImageData(0, 0, 32, 32);
    await chrome.action.setIcon({ imageData });
    await chrome.action.setTitle({
      title: stealthEnabled ? '' : 'Thanos Snap – Disappear on Calls'
    });
  } catch (err) {
    console.warn('[ThanosSnap] Icon update skipped:', err);
  }
}

/**
 * Update session privacy dashboard metrics stored strictly in chrome.storage.session.
 */
async function updateSessionPrivacyMetrics(isNowVanished) {
  const now = Date.now();
  const session = await chrome.storage.session.get([
    'snapCount',
    'totalDisappearedMs',
    'vanishedSince'
  ]);

  let snapCount = (session.snapCount || 0) + 1;
  let totalDisappearedMs = session.totalDisappearedMs || 0;
  let vanishedSince = session.vanishedSince || null;

  if (isNowVanished) {
    vanishedSince = now;
  } else if (vanishedSince) {
    totalDisappearedMs += Math.max(0, now - vanishedSince);
    vanishedSince = null;
  }

  await chrome.storage.session.set({
    snapCount,
    totalDisappearedMs,
    vanishedSince
  });

  return {
    snapCount,
    totalDisappearedSeconds: Math.floor(totalDisappearedMs / 1000),
    vanishedSince
  };
}

/**
 * Get current session metrics including live elapsed disappeared time.
 */
async function getSessionPrivacyMetrics() {
  const session = await chrome.storage.session.get([
    'snapCount',
    'totalDisappearedMs',
    'vanishedSince'
  ]);
  const baseMs = session.totalDisappearedMs || 0;
  const liveMs = session.vanishedSince ? Math.max(0, Date.now() - session.vanishedSince) : 0;
  return {
    snapCount: session.snapCount || 0,
    totalDisappearedSeconds: Math.floor((baseMs + liveMs) / 1000)
  };
}

/**
 * Inject the ISOLATED-world bridge function into a tab so content/inject.js (MAIN world)
 * can exchange frames, mic mute states, and snap triggers with background/offscreen.
 * Injecting via chrome.scripting keeps our file tree strictly to the required layout.
 */
async function ensureIsolatedRelay(tabId) {
  if (!tabId || tabId < 0) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      world: 'ISOLATED',
      func: () => {
        if (window.__THANOS_SNAP_ISOLATED_RELAY__) return;
        window.__THANOS_SNAP_ISOLATED_RELAY__ = true;

        const CHANNEL_TAG = 'THANOS_SNAP_BRIDGE_V1';
        let pagePort = null;

        // Receive MessageChannel port2 from MAIN-world content/inject.js
        window.addEventListener('message', (event) => {
          if (event.source !== window || !event.data || event.data.channel !== CHANNEL_TAG) {
            return;
          }
          if (event.data.type === 'INIT_PORT' && event.ports && event.ports[0]) {
            pagePort = event.ports[0];
            pagePort.onmessage = (portEvent) => {
              const payload = portEvent.data;
              if (!payload) return;
              // Forward page events (camera active, captured frame, mic sync) to extension runtime
              chrome.runtime.sendMessage({
                target: 'background',
                source: 'page-bridge',
                ...payload
              }).catch(() => {});
            };
            pagePort.start();

            // Request current extension settings immediately upon attach
            chrome.runtime.sendMessage({
              target: 'background',
              type: 'PAGE_BRIDGE_READY',
              hostname: window.location.hostname
            }).catch(() => {});
          }
        });

        // Relay commands from background / offscreen down into the MAIN-world MessageChannel
        chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
          if (!msg || msg.target !== 'page') return;
          if (pagePort) {
            pagePort.postMessage(msg);
          } else {
            window.postMessage({ channel: CHANNEL_TAG, ...msg }, '*');
          }
          sendResponse({ ok: true });
        });
      }
    });
  } catch {
    // Restricted chrome:// or extension pages cannot be scripted; ignore quietly.
  }
}

/**
 * Broadcast updated settings & active clean plate to both offscreen and the active call tab.
 */
async function broadcastSettings(siteKey) {
  const { settings, cleanPlates } = await loadSettingsForSite(siteKey);
  const activePlate = cleanPlates[settings.activePlateId] || null;

  await ensureOffscreenDocument();
  chrome.runtime.sendMessage({
    target: 'offscreen',
    type: 'SETTINGS_UPDATED',
    settings,
    activePlateDataUrl: activePlate ? activePlate.dataUrl : null
  }).catch(() => {});

  if (runtimeState.activeTabId) {
    chrome.tabs.sendMessage(runtimeState.activeTabId, {
      target: 'page',
      type: 'SETTINGS_UPDATED',
      settings,
      activePlateDataUrl: activePlate ? activePlate.dataUrl : null
    }).catch(() => {});
  }
}

/**
 * Trigger a vanish/reappear toggle across offscreen and the active video-call tab.
 */
async function dispatchSnapToggle(source = 'manual', doubleEffect = false) {
  await ensureOffscreenDocument();
  const nextVanished = !runtimeState.vanished;
  runtimeState.vanished = nextVanished;
  runtimeState.statusText = nextVanished
    ? 'Disappeared 💨'
    : runtimeState.activeSite
      ? `Active on: ${runtimeState.activeSite}`
      : 'Waiting for camera…';

  const metrics = await updateSessionPrivacyMetrics(nextVanished);

  // Notify offscreen engine (plays snap sound + drives particle physics)
  chrome.runtime.sendMessage({
    target: 'offscreen',
    type: 'EXECUTE_SNAP',
    vanished: nextVanished,
    source,
    doubleEffect
  }).catch(() => {});

  // Notify active call tab to toggle mic mute & canvas particle state immediately
  if (runtimeState.activeTabId) {
    chrome.tabs.sendMessage(runtimeState.activeTabId, {
      target: 'page',
      type: 'EXECUTE_SNAP',
      vanished: nextVanished,
      source,
      doubleEffect
    }).catch(() => {});
  }

  // Notify popup if open
  chrome.runtime.sendMessage({
    target: 'popup',
    type: 'STATE_CHANGED',
    runtimeState,
    metrics
  }).catch(() => {});

  return { runtimeState, metrics };
}

// ---------------------------------------------------------------------------
// Extension lifecycle & tab listeners
// ---------------------------------------------------------------------------

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(['globalSettings']);
  if (!existing.globalSettings) {
    await chrome.storage.local.set({ globalSettings: DEFAULT_SETTINGS });
  }
  await applyStealthIcon(Boolean(existing.globalSettings?.stealthMode));
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === 'loading' || changeInfo.status === 'complete') {
    if (tab.url && /^https?:\/\//.test(tab.url)) {
      await ensureIsolatedRelay(tabId);
      const siteKey = resolveSiteKey(tab.url);
      if (SUPPORTED_SITES.includes(siteKey)) {
        runtimeState.activeTabId = tabId;
        runtimeState.activeSite = siteKey;
        if (!runtimeState.vanished) {
          runtimeState.statusText = `Active on: ${siteKey}`;
        }
        await broadcastSettings(siteKey);
      }
    }
  }
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (tab.url && /^https?:\/\//.test(tab.url)) {
      await ensureIsolatedRelay(tabId);
      const siteKey = resolveSiteKey(tab.url);
      if (SUPPORTED_SITES.includes(siteKey)) {
        runtimeState.activeTabId = tabId;
        runtimeState.activeSite = siteKey;
        await broadcastSettings(siteKey);
      }
    }
  } catch {
    // Tab may have closed before query finished
  }
});

// Keyboard shortcut command: Ctrl+Shift+S (Command+Shift+S on macOS)
chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'trigger-snap') {
    await dispatchSnapToggle('shortcut', false);
  }
});

// ---------------------------------------------------------------------------
// Central message router (Popup <-> Background <-> Offscreen <-> Page Bridge)
// ---------------------------------------------------------------------------

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message) return false;

  (async () => {
    switch (message.type) {
      case 'PAGE_BRIDGE_READY': {
        if (sender.tab?.id) {
          runtimeState.activeTabId = sender.tab.id;
          const siteKey = resolveSiteKey(sender.tab.url || `https://${message.hostname}`);
          if (siteKey) {
            runtimeState.activeSite = siteKey;
          }
          await broadcastSettings(runtimeState.activeSite);
        }
        sendResponse({ ok: true });
        break;
      }

      case 'CAMERA_STREAM_STARTED': {
        runtimeState.cameraActive = true;
        if (sender.tab?.id) runtimeState.activeTabId = sender.tab.id;
        const siteKey = resolveSiteKey(sender.tab?.url || '');
        if (siteKey) runtimeState.activeSite = siteKey;
        runtimeState.statusText = runtimeState.vanished
          ? 'Disappeared 💨'
          : `Active on: ${runtimeState.activeSite || 'video call'}`;

        await ensureOffscreenDocument();
        await broadcastSettings(runtimeState.activeSite);
        chrome.runtime.sendMessage({
          target: 'offscreen',
          type: 'START_PIPELINE',
          width: message.width || 1280,
          height: message.height || 720
        }).catch(() => {});

        sendResponse({ ok: true });
        break;
      }

      case 'CAMERA_FRAME_TO_OFFSCREEN': {
        // Relay raw video frame (base64 / transferable buffer) to offscreen MediaPipe pipeline
        chrome.runtime.sendMessage({
          target: 'offscreen',
          type: 'PROCESS_FRAME',
          dataUrl: message.dataUrl,
          width: message.width,
          height: message.height,
          timestamp: message.timestamp
        }).catch(() => {});
        sendResponse({ ok: true });
        break;
      }

      case 'PROCESSED_FRAME_FROM_OFFSCREEN': {
        // Forward composited/dust frame back to MAIN-world video canvas
        if (runtimeState.activeTabId) {
          chrome.tabs.sendMessage(runtimeState.activeTabId, {
            target: 'page',
            type: 'RENDER_PROCESSED_FRAME',
            dataUrl: message.dataUrl,
            vanished: message.vanished
          }).catch(() => {});
        }
        sendResponse({ ok: true });
        break;
      }

      case 'OFFSCREEN_SNAP_DETECTED': {
        // Triggered by dual-factor Gesture + AudioWorklet fusion or Silence Auto-Snap
        if (message.source === 'silence' && runtimeState.vanished) {
          // Silence auto-snap only vanishes; never auto-returns
          sendResponse({ ok: true, ignored: true });
          break;
        }
        const result = await dispatchSnapToggle(
          message.source || 'gesture+audio',
          Boolean(message.doubleEffect)
        );
        sendResponse({ ok: true, ...result });
        break;
      }

      case 'GET_POPUP_STATE': {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const siteKey = activeTab?.url ? resolveSiteKey(activeTab.url) : runtimeState.activeSite;
        if (SUPPORTED_SITES.includes(siteKey)) {
          runtimeState.activeSite = siteKey;
          runtimeState.activeTabId = activeTab.id;
        }
        const { settings, cleanPlates, siteProfiles } = await loadSettingsForSite(runtimeState.activeSite);
        const metrics = await getSessionPrivacyMetrics();
        sendResponse({
          ok: true,
          settings,
          cleanPlates,
          siteProfiles,
          runtimeState,
          metrics,
          supportedSites: SUPPORTED_SITES
        });
        break;
      }

      case 'UPDATE_SETTINGS': {
        const siteKey = message.siteKey || runtimeState.activeSite;
        const nextSettings = await saveSettings(message.settings || {}, siteKey);
        if (typeof message.settings?.stealthMode === 'boolean') {
          await applyStealthIcon(message.settings.stealthMode);
        }
        await broadcastSettings(siteKey);
        sendResponse({ ok: true, settings: nextSettings });
        break;
      }

      case 'TRIGGER_SNAP': {
        const result = await dispatchSnapToggle('popup-button', false);
        sendResponse({ ok: true, ...result });
        break;
      }

      case 'CAPTURE_CLEAN_PLATE': {
        await ensureOffscreenDocument();
        const plateId = message.plateId || `plate-${Date.now()}`;
        const plateName = message.plateName || 'Home Office';

        // Ask offscreen document to grab the latest raw frame as an empty-room clean plate
        const captureRes = await chrome.runtime.sendMessage({
          target: 'offscreen',
          type: 'CAPTURE_CLEAN_PLATE_FRAME'
        }).catch(() => null);

        if (captureRes?.dataUrl) {
          const store = await chrome.storage.local.get(['cleanPlates']);
          const cleanPlates = store.cleanPlates || {};
          cleanPlates[plateId] = {
            id: plateId,
            name: plateName,
            dataUrl: captureRes.dataUrl,
            capturedAt: Date.now()
          };
          await chrome.storage.local.set({ cleanPlates });
          await saveSettings({ activePlateId: plateId }, runtimeState.activeSite);
          await broadcastSettings(runtimeState.activeSite);
          sendResponse({ ok: true, cleanPlates, activePlateId: plateId });
        } else {
          sendResponse({
            ok: false,
            error: 'No camera frame available yet. Join a video call or preview first.'
          });
        }
        break;
      }

      case 'DELETE_CLEAN_PLATE': {
        const store = await chrome.storage.local.get(['cleanPlates']);
        const cleanPlates = store.cleanPlates || {};
        delete cleanPlates[message.plateId];
        await chrome.storage.local.set({ cleanPlates });
        await broadcastSettings(runtimeState.activeSite);
        sendResponse({ ok: true, cleanPlates });
        break;
      }

      default:
        sendResponse({ ok: false, error: 'Unknown message type' });
    }
  })();

  return true; // Keep async sendResponse channel alive
});
