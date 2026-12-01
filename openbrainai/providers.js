/* ==========================================================================
   OpenBrainAI — providers.js
   Shared provider registry. Loaded by background.js (importScripts) and by
   popup.html (<script>). To add a provider that speaks the OpenAI chat
   format, just add an entry with format: "openai".
   ========================================================================== */

const OBAI_PROVIDERS = {
  anthropic: {
    name: "Anthropic (Claude)",
    format: "anthropic",
    url: "https://api.anthropic.com/v1/messages",
    defaultModel: "claude-sonnet-4-6",
    models: ["claude-sonnet-4-6", "claude-haiku-4-5", "claude-opus-4-5"],
    keyHint: "sk-ant-...",
    keyUrl: "https://console.anthropic.com",
    needsKey: true,
    free: false,
  },
  openai: {
    name: "OpenAI",
    format: "openai",
    url: "https://api.openai.com/v1/chat/completions",
    defaultModel: "gpt-4o-mini",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1"],
    keyHint: "sk-...",
    keyUrl: "https://platform.openai.com/api-keys",
    needsKey: true,
    tokenParam: "max_completion_tokens",
    free: false,
  },
  gemini: {
    name: "Google Gemini (free tier)",
    format: "gemini",
    url: "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
    defaultModel: "gemini-3.5-flash-lite",
    models: ["gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-flash-lite"],
    keyHint: "AIza...",
    keyUrl: "https://aistudio.google.com/apikey",
    needsKey: true,
    free: true,
  },
  groq: {
    name: "Groq (free tier)",
    format: "openai",
    url: "https://api.groq.com/openai/v1/chat/completions",
    defaultModel: "meta-llama/llama-4-scout-17b-16e-instruct",
    models: ["meta-llama/llama-4-scout-17b-16e-instruct", "meta-llama/llama-4-maverick-17b-128e-instruct"],
    keyHint: "gsk_...",
    keyUrl: "https://console.groq.com/keys",
    needsKey: true,
    free: true,
  },
  openrouter: {
    name: "OpenRouter (free + paid models)",
    format: "openai",
    url: "https://openrouter.ai/api/v1/chat/completions",
    defaultModel: "google/gemini-2.5-flash",
    models: ["google/gemini-2.5-flash", "openai/gpt-4o-mini", "anthropic/claude-sonnet-4.5"],
    keyHint: "sk-or-...",
    keyUrl: "https://openrouter.ai/keys",
    needsKey: true,
    free: true,
    note: "Any model with a :free suffix on openrouter.ai/models costs nothing — pick one that supports images.",
  },
  mistral: {
    name: "Mistral",
    format: "openai",
    url: "https://api.mistral.ai/v1/chat/completions",
    defaultModel: "mistral-small-latest",
    models: ["mistral-small-latest", "pixtral-large-latest"],
    keyHint: "API key",
    keyUrl: "https://console.mistral.ai/api-keys",
    needsKey: true,
    free: true,
  },
  ollama: {
    name: "Ollama (local, no key)",
    format: "openai",
    url: "http://localhost:11434/v1/chat/completions",
    defaultModel: "llama3.2-vision",
    models: ["llama3.2-vision", "llava", "qwen2.5vl"],
    keyHint: "",
    needsKey: false,
    editableUrl: true,
    free: true,
    note: "Start Ollama with OLLAMA_ORIGINS=chrome-extension://* so the extension is allowed to call it.",
  },
  custom: {
    name: "Custom (any OpenAI-compatible API)",
    format: "openai",
    url: "",
    defaultModel: "",
    models: [],
    keyHint: "API key",
    needsKey: true,
    editableUrl: true,
    free: false,
    note: "Works with Together, DeepSeek, xAI, Fireworks, LM Studio, vLLM, Azure-style gateways, etc. Use a model that accepts images.",
  },
};

const OBAI_DEFAULT_PROVIDER = "gemini";

/** Normalises a user-typed base URL into a full chat-completions endpoint. */
function obaiResolveOpenAIUrl(raw) {
  let u = (raw || "").trim().replace(/\/+$/, "");
  if (!u) return "";
  if (/\/chat\/completions$/.test(u)) return u;
  return u + "/chat/completions";
}
