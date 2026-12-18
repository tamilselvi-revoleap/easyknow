
(() => {
  "use strict";

  console.log("Easyknow v1.4 initializing...");

  const DEFAULT_API_URL = "http://127.0.0.1:8000";
  const API_URL_STORAGE_KEY = "easyknowApiUrl";
  const RESPONSE_SELECTOR = "[data-response-body]";
  const TOOLBAR_SELECTOR = ".turn-action-controls";
  const MAX_TEXT_LENGTH = 100000;
  const MAX_PROMPT_LENGTH = 3000;

  let activeAudio = null;

  // ------------------------------------------------------------
  // 1. STYLES
  // ------------------------------------------------------------

  function addStyles() {
    if (document.getElementById("easyknow-styles-v14")) return;

    const style = document.createElement("style");
    style.id = "easyknow-styles-v14";
    style.textContent = `
      .easyknow-icon-button {
        opacity: .68 !important;
        cursor: pointer !important;
      }
      .easyknow-icon-button:hover { opacity: 1 !important; }
      .easyknow-icon-button svg { width: 21px; height: 21px; }

      .easyknow-panel {
        width: 100%;
        max-width: 760px;
        margin: 12px 0 20px;
        padding: 12px 0 4px;
        border-top: 1px solid var(--border-light, #e5e5e5);
        background: transparent;
        color: var(--text-primary, inherit);
        font: inherit;
        box-sizing: border-box;
      }
      .easyknow-panel[hidden],
      .easyknow-prompt-area[hidden] { display: none !important; }
      .easyknow-panel * { box-sizing: border-box; }

      .easyknow-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 8px;
      }
      .easyknow-heading { font-size: 14px; font-weight: 650; }
      .easyknow-icon-action {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        flex: 0 0 32px;
        border: 0;
        border-radius: 8px;
        background: transparent;
        color: var(--text-secondary, #777);
        cursor: pointer;
      }
      .easyknow-icon-action:hover {
        background: var(--main-surface-secondary, #eee);
        color: var(--text-primary, #222);
      }
      .easyknow-icon-action svg { width: 18px; height: 18px; }

      .easyknow-prompt-area {
        margin: 8px 0 13px;
        padding: 12px;
        border: 1px solid var(--border-light, #e5e5e5);
        border-radius: 12px;
        background: var(--main-surface-primary, transparent);
      }
      .easyknow-prompt-label {
        display: block;
        margin: 0 0 7px;
        font-size: 12px;
        font-weight: 600;
      }
      .easyknow-url-row {
        display: flex;
        gap: 8px;
        margin-bottom: 10px;
      }
      .easyknow-url-input {
        flex: 1;
        min-width: 0;
        padding: 7px 10px;
        border: 1px solid var(--border-light, #ddd);
        border-radius: 8px;
        background: var(--main-surface-primary, transparent);
        color: var(--text-primary, inherit);
        font: inherit;
        font-size: 12px;
      }
      .easyknow-prompt-input {
        display: block;
        width: 100%;
        min-height: 76px;
        resize: vertical;
        padding: 9px 10px;
        border: 1px solid var(--border-light, #ddd);
        border-radius: 8px;
        background: var(--main-surface-primary, transparent);
        color: var(--text-primary, inherit);
        font: inherit;
        font-size: 13px;
        line-height: 1.5;
      }
      .easyknow-prompt-help {
        margin-top: 6px;
        color: var(--text-secondary, #888);
        font-size: 11px;
        line-height: 1.45;
      }
      .easyknow-prompt-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        margin-top: 10px;
      }
      .easyknow-small-button {
        border: 1px solid var(--border-light, #ddd);
        border-radius: 8px;
        padding: 7px 11px;
        background: transparent;
        color: inherit;
        cursor: pointer;
        font: inherit;
        font-size: 12px;
      }
      .easyknow-small-button.primary {
        border-color: transparent;
        background: var(--text-primary, #222);
        color: var(--main-surface-primary, #fff);
      }
      .easyknow-small-button:disabled { opacity: .45; cursor: wait; }

      .easyknow-status {
        margin: 7px 0 10px;
        color: var(--text-secondary, #888);
        font-size: 12px;
      }
      .easyknow-status.error { color: #dc2626; }
      .easyknow-explanation {
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        font-size: 14px;
        line-height: 1.7;
      }
      .easyknow-audio-player {
        width: 100%;
        max-width: 100%;
        margin: 9px 0 13px;
        padding: 9px 11px;
        border: 1px solid var(--border-light, #e5e5e5);
        border-radius: 11px;
        background: var(--main-surface-primary, transparent);
      }
      .easyknow-audio-player audio { display: none !important; }
      .easyknow-player-controls {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 7px;
      }
      .easyknow-player-button {
        min-width: 34px;
        min-height: 32px;
        padding: 6px 9px;
        border: 0;
        border-radius: 8px;
        background: transparent;
        color: inherit;
        font-size: 13px;
        cursor: pointer;
      }
      .easyknow-player-button:hover {
        background: var(--main-surface-secondary, #eee);
      }
      .easyknow-player-button:disabled { opacity: .4; cursor: not-allowed; }
      .easyknow-play-button { min-width: 76px; font-weight: 650; }
      .easyknow-speed {
        margin-left: auto;
        padding: 5px 7px;
        border: 1px solid var(--border-light, #ddd);
        border-radius: 7px;
        background: transparent;
        color: inherit;
        font-size: 12px;
      }
      .easyknow-seek {
        width: 100%;
        margin: 10px 0 4px;
        accent-color: var(--text-primary, #444);
      }
      .easyknow-player-times {
        display: flex;
        justify-content: space-between;
        color: var(--text-secondary, #888);
        font-size: 11px;
      }
      .easyknow-player-status {
        margin-top: 5px;
        color: var(--text-secondary, #888);
        font-size: 11px;
      }

      .easyknow-chat {
        margin-top: 17px;
        padding-top: 13px;
        border-top: 1px solid var(--border-light, #e5e5e5);
      }
      .easyknow-chat-title { margin-bottom: 10px; font-size: 14px; font-weight: 650; }
      .easyknow-chat-history {
        display: flex;
        flex-direction: column;
        gap: 16px;
        margin-bottom: 12px;
      }
      .easyknow-followup-entry {
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .easyknow-user-message {
        align-self: flex-end;
        max-width: 88%;
        padding: 9px 12px;
        border-radius: 15px;
        background: var(--main-surface-secondary, #f1f1f1);
        font-size: 13px;
        line-height: 1.55;
        overflow-wrap: anywhere;
      }
      .easyknow-assistant-message {
        width: 100%;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        font-size: 14px;
        line-height: 1.7;
      }
      .easyknow-followup-composer {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 7px 8px 7px 13px;
        border: 1px solid var(--border-light, #ddd);
        border-radius: 13px;
        background: var(--main-surface-primary, transparent);
      }
      .easyknow-followup-input {
        flex: 1;
        min-width: 0;
        padding: 5px 0;
        border: 0;
        outline: none;
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: 13px;
      }
      .easyknow-followup-input::placeholder { color: var(--text-secondary, #888); }
      .easyknow-followup-send {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 31px;
        height: 31px;
        flex: 0 0 31px;
        border: 0;
        border-radius: 50%;
        background: var(--text-primary, #222);
        color: var(--main-surface-primary, #fff);
        font-size: 17px;
        cursor: pointer;
      }
      .easyknow-followup-send:disabled { opacity: .4; cursor: not-allowed; }
      .easyknow-close {
        margin-top: 11px;
        padding: 6px 10px;
        border: 1px solid var(--border-light, #ddd);
        border-radius: 8px;
        background: transparent;
        color: inherit;
        font-size: 12px;
        cursor: pointer;
      }
      .easyknow-close:hover { background: var(--main-surface-secondary, #eee); }
    `;

    document.head.appendChild(style);
  }

  // ------------------------------------------------------------
  // 2. API HELPERS
  // ------------------------------------------------------------

  function getErrorMessage(data, status) {
    if (Array.isArray(data?.detail)) {
      return data.detail.map(item => {
        const location = Array.isArray(item.loc) ? item.loc.join(" → ") : "Request";
        return `${location}: ${item.msg || "Invalid value"}`;
      }).join("\n");
    }
    if (typeof data?.detail === "string") return data.detail;
    if (data?.detail && typeof data.detail === "object") return JSON.stringify(data.detail);
    return data?.message || `Backend error: ${status}`;
  }

  function cleanPlainText(text) {
    if (typeof text !== "string") return "";
    return text
      .replace(/```[a-zA-Z0-9_-]*\n?/g, "")
      .replace(/```/g, "")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
      .replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, "")
      .replace(/^[ \t]{0,3}>[ \t]?/gm, "")
      .replace(/^([ \t]*)[*+][ \t]+/gm, "$1- ")
      .replace(/\*{1,3}([^*\n]+?)\*{1,3}/g, "$1")
      .replace(/__([^_\n]+?)__/g, "$1")
      .replace(/`([^`\n]+?)`/g, "$1")
      .replace(/\*\*|`/g, "")
      .replace(/(?<!\d)\*(?!\d)/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function normalizeApiUrl(rawUrl) {
    const trimmed = String(rawUrl || "").trim().replace(/\/+$/, "");
    if (!trimmed) return "";
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      return "";
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.origin + parsed.pathname.replace(/\/+$/, "");
  }

  async function getApiUrl() {
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        const stored = await chrome.storage.local.get({ [API_URL_STORAGE_KEY]: DEFAULT_API_URL });
        return normalizeApiUrl(stored[API_URL_STORAGE_KEY]) || DEFAULT_API_URL;
      }
    } catch {}
    try {
      return normalizeApiUrl(localStorage.getItem(API_URL_STORAGE_KEY)) || DEFAULT_API_URL;
    } catch {}
    return DEFAULT_API_URL;
  }

  async function saveApiUrl(rawUrl) {
    const normalized = normalizeApiUrl(rawUrl);
    if (!normalized) {
      throw new Error("Enter a valid http:// or https:// backend URL.");
    }
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        await chrome.storage.local.set({ [API_URL_STORAGE_KEY]: normalized });
      }
    } catch {}
    try {
      localStorage.setItem(API_URL_STORAGE_KEY, normalized);
    } catch {}
    return normalized;
  }

  async function apiPost(path, payload) {
    const apiUrl = await getApiUrl();
    let response;
    try {
      response = await fetch(`${apiUrl}${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify(payload)
      });
    } catch (error) {
      throw new Error(`Cannot connect to Easyknow backend (${apiUrl}). Check your server or Backend URL in the gear menu.`);
    }

    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("Invalid response from Easyknow backend.");
    }

    if (!response.ok) throw new Error(getErrorMessage(data, response.status));
    return data;
  }

  async function fetchAudioBlob(audioPath) {
    if (typeof audioPath !== "string" || !audioPath.startsWith("/api/audio/")) {
      throw new Error("Invalid audio URL.");
    }

    const apiUrl = await getApiUrl();
    let response;
    try {
      response = await fetch(`${apiUrl}${audioPath}`, { cache: "no-store" });
    } catch {
      throw new Error("Unable to connect to the audio service.");
    }

    if (!response.ok) throw new Error(`Audio retrieval failed: HTTP ${response.status}`);
    const blob = await response.blob();
    if (!blob.size) throw new Error("Generated audio file is empty.");
    return blob;
  }

  // ------------------------------------------------------------
  // 3. SHARED PLAYBACK CONTROL
  // ------------------------------------------------------------

  function claimAudio(audio) {
    if (activeAudio && activeAudio !== audio) {
      const previousAudio = activeAudio;
      activeAudio = audio;
      previousAudio.pause();
      return;
    }
    activeAudio = audio;
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds)) return "0:00";
    const minutes = Math.floor(seconds / 60);
    const remaining = Math.floor(seconds % 60);
    return `${minutes}:${String(remaining).padStart(2, "0")}`;
  }

  // ------------------------------------------------------------
  // 4. INDEPENDENT AUDIO PLAYER FOR EACH ANSWER
  // No Stop button. Closing a panel pauses its players.
  // ------------------------------------------------------------

  function createAudioPlayer(audioPath, label) {
    const wrapper = document.createElement("div");
    wrapper.className = "easyknow-audio-player";

    const audio = document.createElement("audio");
    audio.preload = "none";

    const controls = document.createElement("div");
    controls.className = "easyknow-player-controls";

    const backButton = document.createElement("button");
    backButton.type = "button";
    backButton.className = "easyknow-player-button";
    backButton.textContent = "↶ 10s";
    backButton.title = "Back 10 seconds";

    const playButton = document.createElement("button");
    playButton.type = "button";
    playButton.className = "easyknow-player-button easyknow-play-button";
    playButton.textContent = "▶ Play";

    const forwardButton = document.createElement("button");
    forwardButton.type = "button";
    forwardButton.className = "easyknow-player-button";
    forwardButton.textContent = "10s ↷";
    forwardButton.title = "Forward 10 seconds";

    const speed = document.createElement("select");
    speed.className = "easyknow-speed";
    speed.setAttribute("aria-label", "Playback speed");
    [0.75, 1, 1.25, 1.5, 2].forEach(value => {
      const option = document.createElement("option");
      option.value = String(value);
      option.textContent = `${value}×`;
      option.selected = value === 1;
      speed.appendChild(option);
    });

    const seek = document.createElement("input");
    seek.className = "easyknow-seek";
    seek.type = "range";
    seek.min = "0";
    seek.max = "100";
    seek.step = "0.1";
    seek.value = "0";
    seek.setAttribute("aria-label", "Audio progress");

    const times = document.createElement("div");
    times.className = "easyknow-player-times";
    const currentTime = document.createElement("span");
    currentTime.textContent = "0:00";
    const duration = document.createElement("span");
    duration.textContent = "0:00";
    times.append(currentTime, duration);

    const playerStatus = document.createElement("div");
    playerStatus.className = "easyknow-player-status";
    playerStatus.textContent = `Preparing ${label} audio...`;

    controls.append(backButton, playButton, forwardButton, speed);
    wrapper.append(controls, seek, times, playerStatus, audio);

    let objectUrl = null;
    let ready = false;
    let disposed = false;
    let seeking = false;

    function setEnabled(enabled) {
      [backButton, playButton, forwardButton, speed, seek].forEach(control => {
        control.disabled = !enabled;
      });
    }

    function updatePlayButton() {
      playButton.textContent = audio.paused ? "▶ Play" : "❚❚ Pause";
    }

    setEnabled(false);

    async function load() {
      try {
        const blob = await fetchAudioBlob(audioPath);
        if (disposed) return;
        objectUrl = URL.createObjectURL(blob);
        audio.src = objectUrl;
        audio.load();
        ready = true;
        setEnabled(true);
        playerStatus.textContent = "Audio ready. Press Play to listen.";
      } catch (error) {
        if (disposed) return;
        playerStatus.textContent = error.message;
        playerStatus.style.color = "#dc2626";
      }
    }

    playButton.addEventListener("click", async () => {
      if (!ready || disposed) return;
      if (!audio.paused) {
        audio.pause();
        return;
      }
      claimAudio(audio);
      try {
        await audio.play();
      } catch (error) {
        if (activeAudio === audio) activeAudio = null;
        playerStatus.textContent = `Unable to play audio: ${error.message}`;
      }
    });

    audio.addEventListener("play", () => {
      claimAudio(audio);
      updatePlayButton();
    });
    audio.addEventListener("pause", () => {
      if (activeAudio === audio) activeAudio = null;
      updatePlayButton();
    });
    audio.addEventListener("ended", () => {
      if (activeAudio === audio) activeAudio = null;
      updatePlayButton();
    });

    backButton.addEventListener("click", () => {
      if (ready) audio.currentTime = Math.max(0, audio.currentTime - 10);
    });
    forwardButton.addEventListener("click", () => {
      if (ready && Number.isFinite(audio.duration)) {
        audio.currentTime = Math.min(audio.duration, audio.currentTime + 10);
      }
    });
    speed.addEventListener("change", () => {
      audio.playbackRate = Number(speed.value);
    });
    audio.addEventListener("loadedmetadata", () => {
      duration.textContent = formatTime(audio.duration);
    });
    audio.addEventListener("timeupdate", () => {
      currentTime.textContent = formatTime(audio.currentTime);
      if (!seeking && Number.isFinite(audio.duration) && audio.duration > 0) {
        seek.value = String((audio.currentTime / audio.duration) * 100);
      }
    });
    seek.addEventListener("input", () => {
      seeking = true;
      if (Number.isFinite(audio.duration)) {
        currentTime.textContent = formatTime((Number(seek.value) / 100) * audio.duration);
      }
    });
    seek.addEventListener("change", () => {
      if (Number.isFinite(audio.duration)) {
        audio.currentTime = (Number(seek.value) / 100) * audio.duration;
      }
      seeking = false;
    });

    function pause() {
      audio.pause();
    }

    function dispose() {
      disposed = true;
      audio.pause();
      if (activeAudio === audio) activeAudio = null;
      audio.removeAttribute("src");
      audio.load();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
    }

    // Load the recording but never autoplay it.
    load();

    return { element: wrapper, audio, pause, dispose };
  }

  // ------------------------------------------------------------
  // 5. SMALL ICON BUTTON FACTORY
  // ------------------------------------------------------------

  function makeGearButton(label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "easyknow-icon-action";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" stroke-width="2"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3"/>
        <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.7 2.94-.08-.02a1.7 1.7 0 0 0-1.82.6l-.05.07h-3.4l-.05-.08a1.7 1.7 0 0 0-1.82-.59l-.08.02-1.7-2.94.06-.06A1.7 1.7 0 0 0 9.4 15l-.08-.05v-3.4l.08-.05a1.7 1.7 0 0 0 .59-1.82l-.02-.08 2.94-1.7.06.06a1.7 1.7 0 0 0 1.88.34l.05-.08h3.4l.05.08a1.7 1.7 0 0 0 1.82.59l.08-.02 1.7 2.94-.06.06A1.7 1.7 0 0 0 19.4 15z" transform="translate(-2 -2)"/>
      </svg>`;
    return button;
  }

  // ------------------------------------------------------------
  // 6. CREATE PANEL FOR ONE CHATGPT RESPONSE
  // ------------------------------------------------------------

  function createPanel(responseElement) {
    const panel = document.createElement("section");
    panel.className = "easyknow-panel";
    panel.hidden = true;

    let sessionId = null;
    let isProcessing = false;
    let hasResult = false;
    let initialCustomPrompt = "";
    const players = [];

    // Header and initial-explanation settings.
    const header = document.createElement("div");
    header.className = "easyknow-header";
    const heading = document.createElement("div");
    heading.className = "easyknow-heading";
    heading.textContent = "Easyknow";
    const initialSettingsButton = makeGearButton("Initial explanation instructions");
    header.append(heading, initialSettingsButton);

    const initialPromptArea = document.createElement("div");
    initialPromptArea.className = "easyknow-prompt-area";
    initialPromptArea.hidden = true;
    const backendUrlLabel = document.createElement("label");
    backendUrlLabel.className = "easyknow-prompt-label";
    backendUrlLabel.textContent = "Backend server URL";
    const backendUrlRow = document.createElement("div");
    backendUrlRow.className = "easyknow-url-row";
    const backendUrlInput = document.createElement("input");
    backendUrlInput.type = "url";
    backendUrlInput.className = "easyknow-url-input";
    backendUrlInput.placeholder = "https://your-backend.hf.space or http://127.0.0.1:8000";
    const saveBackendUrlButton = document.createElement("button");
    saveBackendUrlButton.type = "button";
    saveBackendUrlButton.className = "easyknow-small-button";
    saveBackendUrlButton.textContent = "Save URL";
    backendUrlRow.append(backendUrlInput, saveBackendUrlButton);

    const initialPromptLabel = document.createElement("label");
    initialPromptLabel.className = "easyknow-prompt-label";
    initialPromptLabel.textContent = "Custom instructions for this explanation";
    const initialPromptInput = document.createElement("textarea");
    initialPromptInput.className = "easyknow-prompt-input";
    initialPromptInput.maxLength = MAX_PROMPT_LENGTH;
    initialPromptInput.placeholder = "Example: Explain this in two short lines using very simple English and one everyday example.";
    const initialPromptHelp = document.createElement("div");
    initialPromptHelp.className = "easyknow-prompt-help";
    initialPromptHelp.textContent = "Leave this empty to use Easyknow's default instructions. These instructions apply only to the initial explanation.";
    const initialPromptActions = document.createElement("div");
    initialPromptActions.className = "easyknow-prompt-actions";
    const cancelInitialPrompt = document.createElement("button");
    cancelInitialPrompt.type = "button";
    cancelInitialPrompt.className = "easyknow-small-button";
    cancelInitialPrompt.textContent = "Cancel";
    const applyInitialPrompt = document.createElement("button");
    applyInitialPrompt.type = "button";
    applyInitialPrompt.className = "easyknow-small-button primary";
    applyInitialPrompt.textContent = "Apply and regenerate";
    initialPromptActions.append(cancelInitialPrompt, applyInitialPrompt);
    initialPromptArea.append(
      backendUrlLabel,
      backendUrlRow,
      initialPromptLabel,
      initialPromptInput,
      initialPromptHelp,
      initialPromptActions
    );

    const status = document.createElement("div");
    status.className = "easyknow-status";
    status.hidden = true;
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");

    const explanation = document.createElement("div");
    explanation.className = "easyknow-explanation";

    const audioLabel = document.createElement("div");
    audioLabel.className = "easyknow-label";
    audioLabel.textContent = "Listen to explanation";

    const mainPlayerArea = document.createElement("div");

    // Follow-up conversation and per-question prompt controls.
    const chat = document.createElement("div");
    chat.className = "easyknow-chat";
    const chatTitle = document.createElement("div");
    chatTitle.className = "easyknow-chat-title";
    chatTitle.textContent = "Ask a follow-up question";
    const chatHistory = document.createElement("div");
    chatHistory.className = "easyknow-chat-history";

    const followupPromptArea = document.createElement("div");
    followupPromptArea.className = "easyknow-prompt-area";
    followupPromptArea.hidden = true;
    const followupPromptLabel = document.createElement("label");
    followupPromptLabel.className = "easyknow-prompt-label";
    followupPromptLabel.textContent = "Instructions for this follow-up only";
    const followupPromptInput = document.createElement("textarea");
    followupPromptInput.className = "easyknow-prompt-input";
    followupPromptInput.maxLength = MAX_PROMPT_LENGTH;
    followupPromptInput.placeholder = "Example: Give a practical AWS example and explain it in simple steps.";
    const followupPromptHelp = document.createElement("div");
    followupPromptHelp.className = "easyknow-prompt-help";
    followupPromptHelp.textContent = "These instructions apply only to the next question. They will not carry over to later follow-ups.";
    followupPromptArea.append(followupPromptLabel, followupPromptInput, followupPromptHelp);

    const composer = document.createElement("div");
    composer.className = "easyknow-followup-composer";
    const questionInput = document.createElement("input");
    questionInput.className = "easyknow-followup-input";
    questionInput.type = "text";
    questionInput.maxLength = 4000;
    questionInput.placeholder = "Ask a follow-up question...";
    const followupSettingsButton = makeGearButton("Instructions for this follow-up");
    followupSettingsButton.style.width = "30px";
    followupSettingsButton.style.height = "30px";
    const sendButton = document.createElement("button");
    sendButton.type = "button";
    sendButton.className = "easyknow-followup-send";
    sendButton.textContent = "↑";
    sendButton.title = "Send question";
    sendButton.disabled = true;
    composer.append(questionInput, followupSettingsButton, sendButton);
    chat.append(chatTitle, chatHistory, followupPromptArea, composer);

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "easyknow-close";
    closeButton.textContent = "Close";

    panel.append(
      header,
      initialPromptArea,
      status,
      explanation,
      audioLabel,
      mainPlayerArea,
      chat,
      closeButton
    );

    function setStatus(message, isError = false) {
      status.textContent = message;
      status.className = isError ? "easyknow-status error" : "easyknow-status";
      status.hidden = !message;
    }

    function clearStatus() {
      status.textContent = "";
      status.hidden = true;
      status.className = "easyknow-status";
    }

    function disposeAllPlayers() {
      players.forEach(player => player.dispose());
      players.length = 0;
      mainPlayerArea.replaceChildren();
    }

    function pauseAllPlayers() {
      players.forEach(player => player.pause());
    }

    function addPlayer(container, audioPath, label) {
      const player = createAudioPlayer(audioPath, label);
      players.push(player);
      container.appendChild(player.element);
      return player;
    }

    // Initial settings are hidden until the main gear is clicked.
    initialSettingsButton.addEventListener("click", async () => {
      initialPromptArea.hidden = !initialPromptArea.hidden;
      if (!initialPromptArea.hidden) {
        backendUrlInput.value = await getApiUrl();
        initialPromptInput.focus();
      }
      initialSettingsButton.setAttribute("aria-expanded", String(!initialPromptArea.hidden));
    });

    saveBackendUrlButton.addEventListener("click", async () => {
      try {
        const saved = await saveApiUrl(backendUrlInput.value);
        backendUrlInput.value = saved;
        setStatus(`Backend URL saved: ${saved}`);
      } catch (error) {
        setStatus(error.message, true);
      }
    });

    cancelInitialPrompt.addEventListener("click", () => {
      initialPromptInput.value = initialCustomPrompt;
      initialPromptArea.hidden = true;
    });

    // Generate the initial explanation. Empty prompt = default behaviour.
    async function generateInitialExplanation(customPrompt = "") {
      if (isProcessing) return;

      const originalText = responseElement.innerText.trim();
      if (!originalText) {
        setStatus("No ChatGPT response text found.", true);
        return;
      }
      if (originalText.length > MAX_TEXT_LENGTH) {
        setStatus("This response exceeds the 100,000-character limit.", true);
        return;
      }

      isProcessing = true;
      hasResult = false;
      sendButton.disabled = true;
      initialSettingsButton.disabled = true;
      applyInitialPrompt.disabled = true;
      setStatus("Gemini is preparing your explanation...");
      explanation.textContent = "";
      chatHistory.replaceChildren();
      followupPromptInput.value = "";
      followupPromptArea.hidden = true;
      sessionId = null;
      disposeAllPlayers();

      try {
        const data = await apiPost("/api/process-response", {
          text: originalText,
          custom_prompt: customPrompt
        });

        if (!data.success || typeof data.explanation !== "string" || !data.session_id || !data.audio_url) {
          throw new Error("Backend did not return a complete explanation session.");
        }

        sessionId = data.session_id;
        initialCustomPrompt = customPrompt;
        explanation.textContent = cleanPlainText(data.explanation);
        addPlayer(mainPlayerArea, data.audio_url, "explanation");
        hasResult = true;
        sendButton.disabled = false;
        initialPromptInput.value = initialCustomPrompt;
        initialPromptArea.hidden = true;
        clearStatus();
        console.log("Easyknow: Initial explanation generated.", data);
      } catch (error) {
        console.error("Easyknow initial explanation error:", error);
        setStatus(error.message, true);
      } finally {
        isProcessing = false;
        initialSettingsButton.disabled = false;
        applyInitialPrompt.disabled = false;
      }
    }

    applyInitialPrompt.addEventListener("click", async () => {
      // This custom prompt applies to the initial explanation only.
      const prompt = initialPromptInput.value.trim();
      initialCustomPrompt = prompt;
      initialPromptArea.hidden = true;
      await generateInitialExplanation(prompt);
    });

    // Each follow-up has its own optional instructions area.
    followupSettingsButton.addEventListener("click", () => {
      followupPromptArea.hidden = !followupPromptArea.hidden;
      if (!followupPromptArea.hidden) followupPromptInput.focus();
      followupSettingsButton.setAttribute("aria-expanded", String(!followupPromptArea.hidden));
    });

    async function askFollowup() {
      const question = questionInput.value.trim();
      if (!question || isProcessing) return;
      if (!sessionId) {
        setStatus("Generate the initial explanation before asking a follow-up.", true);
        return;
      }

      // Capture this question's prompt. It is not saved for the next question.
      const customPromptForThisQuestion = followupPromptInput.value.trim();
      isProcessing = true;
      sendButton.disabled = true;
      questionInput.disabled = true;
      followupSettingsButton.disabled = true;
      clearStatus();

      const entry = document.createElement("div");
      entry.className = "easyknow-followup-entry";
      const questionBubble = document.createElement("div");
      questionBubble.className = "easyknow-user-message";
      questionBubble.textContent = question;
      const answer = document.createElement("div");
      answer.className = "easyknow-assistant-message";
      answer.textContent = "Thinking...";
      entry.append(questionBubble, answer);
      chatHistory.appendChild(entry);

      questionInput.value = "";
      followupPromptInput.value = "";
      followupPromptArea.hidden = true;

      try {
        const data = await apiPost("/api/follow-up", {
          session_id: sessionId,
          question,
          custom_prompt: customPromptForThisQuestion
        });

        if (!data.success || typeof data.answer !== "string") {
          throw new Error("Gemini did not return a valid follow-up answer.");
        }

        answer.textContent = cleanPlainText(data.answer);

        // Every follow-up gets a new player. The initial audio is untouched.
        if (data.audio_url) {
          addPlayer(entry, data.audio_url, "follow-up answer");
        }

        console.log("Easyknow: Follow-up answer generated.", data);
      } catch (error) {
        console.error("Easyknow follow-up error:", error);
        answer.textContent = error.message;
      } finally {
        isProcessing = false;
        sendButton.disabled = false;
        questionInput.disabled = false;
        followupSettingsButton.disabled = false;
        questionInput.focus();
      }
    }

    sendButton.addEventListener("click", askFollowup);
    questionInput.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        askFollowup();
      }
    });

    closeButton.addEventListener("click", () => {
      pauseAllPlayers();
      panel.hidden = true;
    });

    return {
      panel,
      runEasyknow() {
        if (hasResult) {
          panel.hidden = !panel.hidden;
          return;
        }
        if (!panel.hidden && isProcessing) return;

        panel.hidden = false;

        // Headphones click always uses the default prompt.
        generateInitialExplanation("");
      }
    };
  }

  // ------------------------------------------------------------
  // 7. ADD EASYKNOW HEADPHONES ICON
  // ------------------------------------------------------------

  function createToolbarButton(responseElement, toolbar) {
    if (toolbar.querySelector("[data-easyknow-control]")) return;

    const readAloud = toolbar.querySelector('button[aria-label="Read aloud"]');
    if (!readAloud) return;

    const iconButton = readAloud.cloneNode(false);
    iconButton.type = "button";
    iconButton.disabled = false;
    iconButton.classList.add("easyknow-icon-button");
    iconButton.setAttribute("data-easyknow-control", "true");
    iconButton.setAttribute("aria-label", "Explain and listen with Easyknow");
    iconButton.title = "Explain & Listen with Easyknow";
    iconButton.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" stroke-width="2"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 14v-3a9 9 0 0 1 18 0v3"/>
        <path d="M5 14h2a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2Z"/>
        <path d="M17 14h2a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2Z"/>
      </svg>`;

    const instance = createPanel(responseElement);
    toolbar.insertAdjacentElement("afterend", instance.panel);
    readAloud.insertAdjacentElement("afterend", iconButton);
    iconButton.addEventListener("click", () => instance.runEasyknow());
    console.log("Easyknow: Native toolbar icon inserted.");
  }

  // ------------------------------------------------------------
  // 8. FIND CHATGPT'S RESPONSE TOOLBAR
  // ------------------------------------------------------------

  function initializeEasyknow() {
    addStyles();

    document.querySelectorAll(RESPONSE_SELECTOR).forEach(response => {
      const turn = response.closest('[data-talvt-turn-state="complete"]');
      if (!turn) return;

      const toolbars = [...turn.querySelectorAll(TOOLBAR_SELECTOR)];
      const toolbar = toolbars.find(item =>
        item.querySelector('button[aria-label="Read aloud"]')
      );
      if (!toolbar) return;
      if (toolbar.querySelector("[data-easyknow-control]")) return;

      createToolbarButton(response, toolbar);
    });
  }

  // ------------------------------------------------------------
  // 9. WATCH FOR NEW CHATGPT RESPONSES
  // ------------------------------------------------------------

  let observerTimer = null;
  const observer = new MutationObserver(() => {
    clearTimeout(observerTimer);
    observerTimer = setTimeout(initializeEasyknow, 300);
  });

  function start() {
    initializeEasyknow();
    observer.observe(document.body, { childList: true, subtree: true });
    console.log("Easyknow v1.4 ready.");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
