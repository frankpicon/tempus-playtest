const canvas = document.querySelector("#unity-canvas");
const loading = document.querySelector("#loading");
const progressBar = document.querySelector("#progress");
const loadStatus = document.querySelector("#load-status");
const touchControls = document.querySelector("#touch-controls");
const keyboardControls = document.querySelector("#keyboard-controls");
const freezeButton = document.querySelector("#freeze");
const keyboardFreeze = document.querySelector("#keyboard-freeze");
const musicButton = document.querySelector("#music");
const coarsePointer = matchMedia("(any-pointer: coarse)");
const controls = {
  KeyA: { key: "a", keyCode: 65, held: true },
  KeyD: { key: "d", keyCode: 68, held: true },
  KeyE: { key: "e", keyCode: 69 },
  KeyF: { key: "f", keyCode: 70 },
  Space: { key: " ", keyCode: 32 },
  Enter: { key: "Enter", keyCode: 13 },
  KeyR: { key: "r", keyCode: 82 },
  Tab: { key: "Tab", keyCode: 9 },
};
const pointers = new Map();
const pressedKeys = new Set();
const tapTimers = new Map();
let ready = false;
let audioContext;
let musicGain;
let caneImpact;
let mediaMusic;
let mediaImpact;

const musicFile = "Music/The-Clock-Lift.wav";
const impactFile = "Effects/Cane-Impact.wav";
const audioAsset = file => `Audio/${file}?v=lab-audio-1`;

async function loadAudio(file) {
  const response = await fetch(audioAsset(file));
  if (!response.ok) throw new Error(`Could not load ${file}: ${response.status}`);
  return audioContext.decodeAudioData(await response.arrayBuffer());
}

function enableAudio(event) {
  if (!event.isTrusted || !ready) return;
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) {
    enableMediaAudio();
    return;
  }
  if (!audioContext) {
    audioContext = new Context();
    musicGain = audioContext.createGain();
    musicGain.connect(audioContext.destination);
    updateMusicVolume();
    loadAudio(musicFile).then(buffer => {
      const track = audioContext.createBufferSource();
      track.buffer = buffer;
      track.loop = true;
      track.connect(musicGain);
      track.start();
    }).catch(error => console.warn("Music unavailable.", error));
    loadAudio(impactFile).then(buffer => { caneImpact = buffer; })
      .catch(error => console.warn("Cane impact audio unavailable.", error));
  }
  if (audioContext.state !== "running") void audioContext.resume().catch(() => {});
}

function enableMediaAudio() {
  if (!mediaMusic) {
    mediaMusic = new Audio(audioAsset(musicFile));
    mediaMusic.loop = true;
    mediaMusic.volume = 0.82;
    updateMusicVolume();
    mediaImpact = new Audio(audioAsset(impactFile));
    mediaImpact.muted = true;
    // Unlock the effect with the same user gesture as the soundtrack.
    void mediaImpact.play().then(() => {
      mediaImpact.pause();
      mediaImpact.currentTime = 0;
      mediaImpact.muted = false;
    }).catch(() => { mediaImpact.muted = false; });
  }
  if (mediaMusic.paused) void mediaMusic.play().catch(() => {});
}

function updateMusicVolume() {
  const enabled = musicButton.getAttribute("aria-pressed") === "true";
  if (musicGain) musicGain.gain.setTargetAtTime(enabled ? 0.82 : 0, audioContext.currentTime, 0.04);
  if (mediaMusic) mediaMusic.muted = !enabled;
}

document.addEventListener("pointerup", enableAudio, true);
document.addEventListener("keydown", enableAudio, true);
musicButton.addEventListener("click", () => {
  musicButton.setAttribute("aria-pressed", musicButton.getAttribute("aria-pressed") !== "true");
  updateMusicVolume();
  canvas.focus({ preventScroll: true });
});

canvas.addEventListener("tempus-cane-impact", () => {
  if (mediaImpact) {
    mediaImpact.currentTime = 0;
    void mediaImpact.play().catch(() => {});
    return;
  }
  if (!caneImpact || audioContext.state !== "running") return;
  const impact = audioContext.createBufferSource();
  impact.buffer = caneImpact;
  impact.connect(audioContext.destination);
  impact.start();
});

canvas.addEventListener("tempus-freeze", event => {
  freezeButton.textContent = event.detail ? "Unfreeze" : "Freeze";
  freezeButton.toggleAttribute("data-frozen", event.detail);
  keyboardFreeze.textContent = event.detail ? "E to unfreeze" : "E to freeze for 2s";
});

function sendKey(type, code) {
  const { key, keyCode } = controls[code];
  canvas.dispatchEvent(new KeyboardEvent(type, {
    code, key, keyCode, which: keyCode, bubbles: true, cancelable: true,
  }));
}

function pressKey(code) {
  if (pressedKeys.has(code)) return;
  pressedKeys.add(code);
  sendKey("keydown", code);
}

function releaseKey(code) {
  if (!pressedKeys.delete(code)) return;
  sendKey("keyup", code);
}

function tapKey(code) {
  if (pressedKeys.has(code)) return;
  pressKey(code);
  tapTimers.set(code, setTimeout(() => {
    tapTimers.delete(code);
    releaseKey(code);
  }, 85));
}

function releasePointer(event) {
  const button = pointers.get(event.pointerId);
  if (!button) return;
  pointers.delete(event.pointerId);
  if ([...pointers.values()].includes(button)) return;
  button.removeAttribute("data-held");
  if (controls[button.dataset.key].held) releaseKey(button.dataset.key);
}

function clearInputs() {
  for (const timer of tapTimers.values()) clearTimeout(timer);
  tapTimers.clear();
  for (const code of pressedKeys) releaseKey(code);
  for (const button of pointers.values()) button.removeAttribute("data-held");
  pointers.clear();
}

for (const button of touchControls.querySelectorAll("button[data-key]")) {
  const code = button.dataset.key;
  button.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, button);
    button.setAttribute("data-held", "");
    canvas.focus({ preventScroll: true });
    if (controls[code].held) pressKey(code);
    else tapKey(code);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
    button.addEventListener(type, releasePointer);
  button.addEventListener("click", event => {
    if (event.detail === 0) tapKey(code);
  });
}

function updateControls() {
  touchControls.hidden = !ready || !coarsePointer.matches;
  keyboardControls.hidden = !ready || coarsePointer.matches;
  if (touchControls.hidden) clearInputs();
}

function fitViewport() {
  document.documentElement.style.setProperty("--playtest-viewport-width", `${window.innerWidth}px`);
}

window.addEventListener("resize", fitViewport);
window.visualViewport?.addEventListener("resize", fitViewport);
fitViewport();
coarsePointer.addEventListener("change", updateControls);
window.addEventListener("blur", clearInputs);
window.addEventListener("pagehide", clearInputs);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) clearInputs();
});
window.addEventListener("orientationchange", clearInputs);

function showError(error) {
  console.error("The playtest could not start.", error);
  progressBar.hidden = true;
  loadStatus.textContent = "The game couldn’t load. Refresh the page or try another desktop or mobile browser.";
}

const buildAsset = file => `Build/${file}?v=lab-audio-1`;
const config = {
  dataUrl: buildAsset("Web.data"),
  frameworkUrl: buildAsset("Web.framework.js"),
  codeUrl: buildAsset("Web.wasm"),
  streamingAssetsUrl: "StreamingAssets",
  companyName: "TEMPUS",
  productName: "TEMPUS",
  productVersion: "1.3",
  devicePixelRatio: coarsePointer.matches ? Math.min(window.devicePixelRatio, 1.5) : window.devicePixelRatio,
};

const loader = document.createElement("script");
loader.src = buildAsset("Web.loader.js");
loader.onerror = showError;
loader.onload = () => {
  createUnityInstance(canvas, config, progress => {
    progressBar.value = progress;
  }).then(instance => {
    document.querySelector("#fullscreen").onclick = () => instance.SetFullscreen(1);
    ready = true;
    loading.hidden = true;
    musicButton.hidden = false;
    updateControls();
    canvas.focus({ preventScroll: true });
  }).catch(showError);
};
document.body.appendChild(loader);
