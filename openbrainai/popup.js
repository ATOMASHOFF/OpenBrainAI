/* ============================================================================
   OpenBrainAI — popup.js
   Provider picker + per-provider key / model / base URL, stored in
   chrome.storage.local as { activeProvider, providers: { [id]: {...} } }.
   Provider definitions come from providers.js.
   ============================================================================ */

const providerEl = document.getElementById("provider");
const keyFieldEl = document.getElementById("keyField");
const keyEl = document.getElementById("apiKey");
const urlFieldEl = document.getElementById("urlField");
const urlEl = document.getElementById("baseUrl");
const modelEl = document.getElementById("model");
const modelListEl = document.getElementById("modelList");
const saveBtn = document.getElementById("saveBtn");
const statusEl = document.getElementById("status");
const hintEl = document.getElementById("hint");

let state = { activeProvider: OBAI_DEFAULT_PROVIDER, providers: {} };

function maskKey(key) {
  const k = (key || "").trim();
  if (!k) return "";
  return k.length <= 8 ? "••••" : `${k.slice(0, 4)}••••${k.slice(-4)}`;
}

function setStatus(msg, isError) {
  statusEl.classList.toggle("error", !!isError);
  statusEl.textContent = msg || "";
  if (msg && !isError) setTimeout(() => { statusEl.textContent = ""; }, 2000);
}

function renderProviderOptions() {
  providerEl.innerHTML = "";
  for (const [id, p] of Object.entries(OBAI_PROVIDERS)) {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = p.name;
    providerEl.appendChild(opt);
  }
}

function renderForm() {
  const id = providerEl.value;
  const p = OBAI_PROVIDERS[id];
  const saved = state.providers[id] || {};

  keyFieldEl.hidden = !p.needsKey;
  keyEl.value = "";
  keyEl.placeholder = saved.apiKey ? `Saved: ${maskKey(saved.apiKey)} (leave blank to keep)` : p.keyHint || "";

  urlFieldEl.hidden = !p.editableUrl;
  urlEl.value = saved.baseUrl || "";
  urlEl.placeholder = p.url ? p.url.replace(/\/chat\/completions$/, "") : "https://api.example.com/v1";

  modelEl.value = saved.model || "";
  modelEl.placeholder = p.defaultModel || "model name";
  modelListEl.innerHTML = "";
  p.models.forEach((m) => {
    const o = document.createElement("option");
    o.value = m;
    modelListEl.appendChild(o);
  });

  const parts = [];
  if (p.keyUrl) parts.push(`Get a key at <a href="${p.keyUrl}" target="_blank" rel="noopener noreferrer">${new URL(p.keyUrl).host}</a>.`);
  if (p.note) parts.push(p.note);
  parts.push("The model must accept images. Keys are stored only in <code>chrome.storage.local</code>.");
  hintEl.innerHTML = parts.join(" ");
  setStatus("");
}

function save() {
  const id = providerEl.value;
  const p = OBAI_PROVIDERS[id];
  const prev = state.providers[id] || {};

  const typedKey = keyEl.value.trim();
  const apiKey = typedKey || prev.apiKey || "";
  const model = modelEl.value.trim();
  const baseUrl = urlEl.value.trim();

  if (p.needsKey && !apiKey) return setStatus("Enter an API key first.", true);
  if (p.editableUrl && id === "custom" && !baseUrl) return setStatus("Enter the base URL.", true);
  if (id === "custom" && !model) return setStatus("Enter a model name.", true);
  if (baseUrl && !/^https?:\/\//i.test(baseUrl)) return setStatus("Base URL must start with http(s)://", true);

  state.providers[id] = { apiKey, model, baseUrl };
  state.activeProvider = id;

  chrome.storage.local.set({ activeProvider: id, providers: state.providers }, () => {
    if (chrome.runtime.lastError) return setStatus("Couldn't save — try again.", true);
    keyEl.value = "";
    keyEl.placeholder = apiKey ? `Saved: ${maskKey(apiKey)} (leave blank to keep)` : "";
    setStatus("Saved ✓");
  });
}

chrome.storage.local.get(["activeProvider", "providers", "anthropicApiKey"], (stored) => {
  state.providers = stored.providers || {};
  state.activeProvider = stored.activeProvider || OBAI_DEFAULT_PROVIDER;

  // migrate the old single-key layout
  if (!stored.activeProvider && stored.anthropicApiKey) {
    state.providers.anthropic = { apiKey: stored.anthropicApiKey };
    state.activeProvider = "anthropic";
  }

  renderProviderOptions();
  providerEl.value = OBAI_PROVIDERS[state.activeProvider] ? state.activeProvider : OBAI_DEFAULT_PROVIDER;
  renderForm();
});

providerEl.addEventListener("change", renderForm);
saveBtn.addEventListener("click", save);
[keyEl, urlEl, modelEl].forEach((el) =>
  el.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); })
);
