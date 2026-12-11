"use strict";

const $ = (id) => document.getElementById(id);
const views = ["configure", "uninstall", "working", "complete", "error"];
const installStages = [
  "Verify package integrity", "Extract Lumina & PoB2 engine",
  "Install offline catalog & assets", "Register app & shortcuts",
];
const uninstallStages = ["Remove installed files", "Remove Windows shortcuts and app entry"];
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const state = {
  boot: null, view: null, oldVersion: null, running: false, invalid: true,
  revision: 0, probeTimer: null, options: null, finishError: false,
  busy: false, launch: true, previewInProgress: false,
};

function post(action, args = {}) {
  window.ipc?.postMessage(JSON.stringify({ action, ...args }));
}

function show(view, focus = true) {
  state.view = view;
  for (const name of views) $(name).hidden = name !== view;
  const step = view === "complete" ? 2 : view === "working" || view === "error" ? 1 : 0;
  [...$("steps").children].forEach((node, index) => {
    if (index === step) node.setAttribute("aria-current", "step");
    else node.removeAttribute("aria-current");
  });
  if (focus) $(view).querySelector("h1").focus({ preventScroll: true });
}

function setBusy(busy) {
  state.busy = busy;
  $("shell").classList.toggle("is-busy", busy);
  $("window-close").disabled = busy && !state.boot.preview;
  $("window-close").title = $("window-close").disabled ? "Setup is working" : "Close";
  updateDust();
}

function versionLabel(value) {
  return value && /^\d/.test(value) ? `v${value}` : value || "Unknown version";
}

function mb(bytes) {
  return `${Math.round(bytes / 1_000_000).toLocaleString()} MB`;
}

function spaceLabel(bytes) {
  return bytes >= 1_000_000_000 ? `${(bytes / 1_000_000_000).toFixed(1)} GB` : mb(bytes);
}

function setUpgrade(version) {
  state.oldVersion = version;
  const title = version ? "Update Lumina" : "Install Lumina";
  $("install-heading").textContent = title;
  $("install-button").textContent = title;
  $("upgrade-pill").hidden = !version;
  $("upgrade-pill").textContent = `${versionLabel(version)} → ${versionLabel(state.boot.version)}`;
  $("install-subtitle").textContent = version
    ? "Your builds, notes, and settings stay untouched."
    : "Install Lumina and its offline tools for this Windows account.";
}

function updateBegin() {
  $("install-button").disabled = state.invalid || (state.running && !$("close-running").checked);
  $("uninstall-button").disabled = state.invalid;
}

function showProbe(result) {
  if (state.boot.uninstall) {
    $("uninstall-version").textContent = versionLabel(result.oldVersion);
    $("uninstall-error").textContent = result.error || "";
    $("uninstall-error").hidden = !result.error;
  } else {
    setUpgrade(result.oldVersion);
    const free = result.free === null ? "" : ` · ${spaceLabel(result.free)} free`;
    $("space-readout").textContent = `${mb(state.boot.needed)} needed${free}`;
    $("validation").hidden = !result.error;
    $("validation").textContent = result.error || "";
    $("destination").setAttribute("aria-invalid", String(Boolean(result.error)));
    $("running").hidden = !result.running;
  }
  state.invalid = Boolean(result.error);
  state.running = result.running;
  updateBegin();
}

function previewProbe() {
  const [major, minor, patch] = state.boot.version.split(".");
  showProbe({
    free: 82_400_000_000,
    oldVersion: ["upgrade", "uninstall"].includes(state.boot.preview)
      ? [major, minor, Math.max(0, Number(patch) - 1)].join(".")
      : null,
    running: state.boot.preview === "upgrade",
    error: $("destination").value.trim() ? null : "Enter a destination folder.",
  });
}

function requestProbe(delay = 0) {
  clearTimeout(state.probeTimer);
  if (!state.boot) return;
  if (state.boot.preview) {
    previewProbe();
    return;
  }
  state.invalid = true;
  updateBegin();
  const revision = ++state.revision;
  const dir = state.boot.uninstall ? state.boot.path : $("destination").value;
  $("space-readout").textContent = `${mb(state.boot.needed)} needed · Checking space…`;
  state.probeTimer = setTimeout(() => post("probe", { dir, revision }), delay);
}

function boot(message) {
  if (message.preview) {
    message.needed = 474_000_000;
    message.fileCount = 1154;
  }
  state.boot = message;
  $("shell").classList.toggle("is-uninstall", message.uninstall);
  if (message.uninstall) {
    ["Review", "Remove", "Done"].forEach((label, index) => { $("steps").children[index].textContent = label; });
  }
  $("brand-version").textContent = versionLabel(message.version);
  $("destination").value = message.path;
  $("uninstall-path").textContent = message.path;
  $("start-menu").checked = message.startMenu;
  $("desktop").checked = message.desktop;
  $("close-running").checked = message.closeRunning;
  $("remove-data").checked = message.removeData;
  $("notice-text").textContent = message.notices;
  state.launch = !message.uninstall;
  $("shell").classList.add("is-ready");
  show(message.uninstall ? "uninstall" : "configure");
  requestProbe();
  if (message.preview === "installing") {
    startWorking();
    updateProgress({ stage: 1, percent: 64, files: 739, bytes: 307_000_000, path: "resources/pob2/src/Data/Skills/act_int.lua" });
  } else if (message.preview === "complete") {
    complete(message.path);
  }
  updateDust();
}

function startWorking() {
  const uninstall = state.boot.uninstall;
  $("working-heading").textContent = uninstall ? "Removing Lumina" : state.oldVersion ? "Updating Lumina" : "Installing Lumina";
  const items = (uninstall ? uninstallStages : installStages).map((label) => {
    const row = document.createElement("li");
    const icon = document.createElement("span");
    icon.className = "task-icon";
    icon.setAttribute("aria-hidden", "true");
    const name = document.createElement("span");
    name.textContent = label;
    row.append(icon, name);
    return row;
  });
  $("tasks").replaceChildren(...items);
  setBusy(true);
  updateProgress({ stage: 0, percent: 0, files: 0, bytes: 0, path: "Starting setup" });
  show("working");
}

function updateProgress({ stage, percent, files, bytes, path }) {
  $("progress").value = percent;
  $("progress-fill").style.width = `${percent}%`;
  $("percent-label").value = `${percent}%`;
  for (const [index, row] of [...$("tasks").children].entries()) {
    const name = index < stage || percent === 100 ? "done" : index === stage ? "active" : "pending";
    row.dataset.state = name;
    row.firstElementChild.textContent = { done: "✓", active: "◆", pending: "·" }[name];
    if (name === "active") row.setAttribute("aria-current", "step");
    else row.removeAttribute("aria-current");
  }
  const total = state.boot.fileCount;
  const count = total ? `${files.toLocaleString()} / ${total.toLocaleString()} files` : `${files.toLocaleString()} files`;
  const status = state.boot.uninstall ? (files ? `${count} · ${path}` : path) : `${count} · ${mb(bytes)} · ${path}`;
  $("status").textContent = status;
  $("status").title = status;
}

function complete(path) {
  const uninstall = state.boot.uninstall;
  state.previewInProgress = false;
  setBusy(false);
  $("complete-heading").textContent = uninstall ? "Lumina Removed" : state.oldVersion ? "Lumina Updated" : "Lumina Is Ready";
  $("complete-path").textContent = path;
  $("complete-version").textContent = versionLabel(uninstall ? state.oldVersion : state.boot.version);
  $("hotkeys").hidden = uninstall;
  $("launch-choice").hidden = uninstall;
  $("removed-copy").hidden = !uninstall;
  $("removed-copy").textContent = state.options?.removeData
    ? "Local Lumina data and saved builds were deleted."
    : "Your local Lumina data and saved builds are still available.";
  $("finish-button").textContent = !uninstall && $("launch").checked ? "Finish & Launch" : "Finish";
  show("complete");
}

function begin(options) {
  state.options = options;
  const preview = state.boot.preview;
  startWorking();
  if (!preview) {
    post("begin", { options });
    return;
  }
  state.previewInProgress = true;
  const steps = state.boot.uninstall ? 2 : 4;
  let percent = 0;
  const tick = () => {
    if (!state.previewInProgress) return;
    percent = Math.min(100, percent + 7);
    updateProgress({
      stage: Math.min(steps - 1, Math.floor(percent * steps / 100)),
      percent, files: Math.round(state.boot.fileCount * percent / 100),
      bytes: Math.round(state.boot.needed * percent / 100),
      path: state.boot.uninstall ? "Removing Lumina" : "resources/pob2/src/Data/Skills/act_int.lua",
    });
    if (percent === 100) complete(options.dir);
    else setTimeout(tick, 105);
  };
  setTimeout(tick, 120);
}

window.LuminaSetup = {
  receive(message) {
    switch (message.type) {
      case "boot": boot(message); break;
      case "probe":
        if (!state.busy && message.revision === state.revision) showProbe(message.result);
        break;
      case "browse":
        $("destination").value = message.path;
        requestProbe();
        break;
      case "progress": updateProgress(message.progress); break;
      case "complete": complete(message.path); break;
      case "error":
        setBusy(false);
        state.finishError = message.finish;
        $("error-text").textContent = message.message;
        show("error");
        break;
    }
  },
};

$("titlebar").addEventListener("pointerdown", (event) => {
  if (event.button === 0 && !event.target.closest("button")) post("drag");
});
$("destination").addEventListener("input", () => requestProbe(170));
$("destination").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !$("install-button").disabled) $("install-button").click();
});
$("close-running").addEventListener("change", updateBegin);
$("launch").addEventListener("change", (event) => {
  state.launch = event.target.checked;
  $("finish-button").textContent = state.launch ? "Finish & Launch" : "Finish";
});
window.addEventListener("focus", () => {
  if (state.boot && ["configure", "uninstall"].includes(state.view) && !$("notices").open) requestProbe();
});
document.addEventListener("click", (event) => {
  const action = event.target.closest("button[data-action]")?.dataset.action;
  if (!action || !state.boot) return;
  switch (action) {
    case "close": post("close"); break;
    case "minimize": post("minimize"); break;
    case "browse":
      if (state.boot.preview) $("destination").select();
      else post("browse", { dir: $("destination").value });
      break;
    case "notices": $("notices").showModal(); break;
    case "close-notices": $("notices").close(); break;
    case "begin":
      begin({
        dir: state.boot.uninstall ? state.boot.path : $("destination").value,
        startMenu: $("start-menu").checked, desktop: $("desktop").checked,
        closeRunning: $("close-running").checked, removeData: $("remove-data").checked,
      });
      break;
    case "finish": post("finish", { launch: state.launch }); break;
    case "back":
      if (state.finishError) complete(state.options?.dir ?? state.boot.path);
      else {
        show(state.boot.uninstall ? "uninstall" : "configure");
        requestProbe();
      }
      break;
    case "retry":
      if (state.finishError) post("finish", { launch: state.launch });
      else if (state.options) begin(state.options);
      break;
  }
});
document.addEventListener("contextmenu", (event) => {
  if (!event.target.closest("input, pre, .break-path, #error-text")) event.preventDefault();
});

const canvas = $("dust");
const ctx = canvas.getContext("2d");
const motes = Array.from({ length: 18 }, (_, index) => ({
  x: (index * .273 + .14) % 1, y: (index * .413 + .33) % 1,
  alpha: .12 + (index * .073) % .30, radius: .75 + (index * .41) % 1.2,
  speed: 5 + (index * 2.79) % 9, phase: index * 1.19,
}));
let frame = 0, width = 0, height = 0, time = 0, last = 0;

function renderDust(now) {
  frame = 0;
  if (state.busy || motion.matches || document.hidden) return;
  time += last ? Math.min((now - last) / 1000, .05) : 0;
  last = now;
  ctx.clearRect(0, 0, width, height);
  for (const mote of motes) {
    const x = mote.x * width + Math.sin(time * .37 + mote.phase) * 8;
    const y = ((mote.y * height - time * mote.speed) % height + height) % height;
    const fade = Math.min(y / 78, (height - y) / 64, 1);
    ctx.globalAlpha = mote.alpha * Math.max(0, fade) * (.76 + .24 * Math.sin(time * .9 + mote.phase));
    ctx.fillStyle = "#efb66b";
    ctx.beginPath();
    ctx.arc(x, y, mote.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  frame = requestAnimationFrame(renderDust);
}

function updateDust() {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  last = 0;
  if (ctx && !state.busy && !motion.matches && !document.hidden) frame = requestAnimationFrame(renderDust);
}

new ResizeObserver(() => {
  if (!ctx) return;
  const scale = Math.min(devicePixelRatio, 2);
  width = canvas.clientWidth;
  height = canvas.clientHeight;
  canvas.width = width * scale;
  canvas.height = height * scale;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
}).observe(canvas);
motion.addEventListener("change", updateDust);
document.addEventListener("visibilitychange", updateDust);
post("ready");
