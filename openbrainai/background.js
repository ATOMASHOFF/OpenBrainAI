/* ==========================================================================
   OpenBrainAI — background.js (service worker)
   The only place that touches privileged extension APIs: capturing the
   visible tab and calling the AI provider. content.js talks to this file
   via chrome.runtime.sendMessage. Provider list lives in providers.js.
   ========================================================================== */

importScripts("providers.js");

const MAX_TOKENS = 1000;
const ANTHROPIC_VERSION = "2023-06-01";
const DEFAULT_PROMPT = "Describe what is shown in this image.";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return false;

  if (message.type === "OBAI_CAPTURE_SCREENSHOT") {
    captureVisibleTab().then(sendResponse).catch((error) => {
      sendResponse({ ok: false, error: (error && error.message) || "Could not capture the screen." });
    });
    return true;
  }

  // OBAI_CALL_CLAUDE kept as an alias so older content.js builds still work.
  if (message.type === "OBAI_CALL_AI" || message.type === "OBAI_CALL_CLAUDE") {
    callAI(message.dataUrl, message.prompt).then(sendResponse).catch((error) => {
      sendResponse({ ok: false, error: (error && error.message) || "The AI request failed unexpectedly." });
    });
    return true;
  }

  return false;
});

/** One-time migration from the old single-key storage layout. */
async function loadSettings() {
  const stored = await chrome.storage.local.get(["activeProvider", "providers", "anthropicApiKey"]);
  let { activeProvider, providers } = stored;
  providers = providers || {};

  if (!activeProvider && stored.anthropicApiKey) {
    activeProvider = "anthropic";
    providers.anthropic = { apiKey: stored.anthropicApiKey };
    await chrome.storage.local.set({ activeProvider, providers });
  }
  return { activeProvider: activeProvider || OBAI_DEFAULT_PROVIDER, providers };
}

function captureVisibleTab() {
  return new Promise((resolve) => {
    chrome.tabs.captureVisibleTab(null, { format: "png" }, (dataUrl) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message || "Could not capture the screen." });
        return;
      }
      resolve({ ok: true, dataUrl });
    });
  });
}

/* ---------- request builders (one per wire format) ---------- */

function buildAnthropic(cfg, model, mediaType, b64, prompt) {
  return {
    url: cfg.url,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": cfg.apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: {
      model,
      max_tokens: MAX_TOKENS,
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: b64 } },
          { type: "text", text: prompt },
        ],
      }],
    },
  };
}

function buildOpenAI(provider, cfg, model, dataUrl, prompt) {
  const headers = { "Content-Type": "application/json" };
  if (cfg.apiKey) headers["Authorization"] = `Bearer ${cfg.apiKey}`;
  return {
    url: cfg.url,
    headers,
    body: {
      model,
      [provider.tokenParam || "max_tokens"]: MAX_TOKENS,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: dataUrl } },
        ],
      }],
    },
  };
}

function buildGemini(cfg, model, mediaType, b64, prompt) {
  return {
    url: cfg.url.replace("{model}", encodeURIComponent(model)),
    headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.apiKey },
    body: {
      contents: [{
        role: "user",
        parts: [
          { inline_data: { mime_type: mediaType, data: b64 } },
          { text: prompt },
        ],
      }],
      generationConfig: { maxOutputTokens: MAX_TOKENS },
    },
  };
}

/* ---------- response parsers ---------- */

function errorMessageFrom(body) {
  if (!body) return null;
  if (Array.isArray(body)) body = body[0];
  const e = body.error;
  if (typeof e === "string") return e;
  if (e && typeof e.message === "string") return e.message;
  if (typeof body.message === "string") return body.message;
  return null;
}

function extractText(format, body) {
  if (format === "anthropic") {
    const block = Array.isArray(body.content) ? body.content.find((b) => b.type === "text") : null;
    return block && block.text;
  }
  if (format === "gemini") {
    const cand = body.candidates && body.candidates[0];
    const parts = cand && cand.content && cand.content.parts;
    if (Array.isArray(parts)) return parts.map((p) => p.text || "").join("").trim();
    if (body.promptFeedback && body.promptFeedback.blockReason) {
      return `(Blocked by Gemini: ${body.promptFeedback.blockReason})`;
    }
    return null;
  }
  // openai-compatible
  const msg = body.choices && body.choices[0] && body.choices[0].message;
  if (!msg) return null;
  if (typeof msg.content === "string") return msg.content;
  if (Array.isArray(msg.content)) return msg.content.map((c) => c.text || "").join("").trim();
  return null;
}

/* ---------- main entry ---------- */

async function callAI(dataUrl, prompt) {
  if (!dataUrl) return { ok: false, error: "No screenshot to analyze." };

  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return { ok: false, error: "Captured image was in an unexpected format." };
  const [, mediaType, b64] = match;

  const { activeProvider, providers } = await loadSettings();
  const provider = OBAI_PROVIDERS[activeProvider];
  if (!provider) return { ok: false, error: "Unknown provider — pick one in the extension settings." };

  const saved = providers[activeProvider] || {};
  const cfg = {
    apiKey: (saved.apiKey || "").trim(),
    model: (saved.model || "").trim() || provider.defaultModel,
    url: provider.format === "openai" && provider.editableUrl
      ? obaiResolveOpenAIUrl(saved.baseUrl || provider.url)
      : provider.url,
  };

  if (provider.needsKey && !cfg.apiKey) {
    return { ok: false, error: `Add your ${provider.name} API key in the extension settings.` };
  }
  if (!cfg.url) return { ok: false, error: "Add the API base URL in the extension settings." };
  if (!cfg.model) return { ok: false, error: "Add a model name in the extension settings." };

  const text = (prompt && prompt.trim()) || DEFAULT_PROMPT;
  let req;
  if (provider.format === "anthropic") req = buildAnthropic(cfg, cfg.model, mediaType, b64, text);
  else if (provider.format === "gemini") req = buildGemini(cfg, cfg.model, mediaType, b64, text);
  else req = buildOpenAI(provider, cfg, cfg.model, dataUrl, text);

  let response;
  try {
    response = await fetch(req.url, { method: "POST", headers: req.headers, body: JSON.stringify(req.body) });
  } catch (networkErr) {
    return { ok: false, error: `Network error reaching ${provider.name}. Check your connection${activeProvider === "ollama" ? " and that Ollama is running" : ""}.` };
  }

  let body;
  try {
    body = await response.json();
  } catch (parseErr) {
    return { ok: false, error: `Received an unreadable response from ${provider.name} (status ${response.status}).` };
  }

  if (!response.ok) {
    const apiMessage = errorMessageFrom(body);
    return { ok: false, error: `${provider.name}: ${apiMessage || "request failed"} (status ${response.status})` };
  }

  const out = extractText(provider.format, body);
  return { ok: true, text: out || "(The model returned no text.)" };
}
