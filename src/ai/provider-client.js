/**
 * Unified Direct-Browser Multi-API BYOK Client for INFI-TAC Global Web.
 *
 * Supports:
 *  - Google Gemini (AI Studio Free Tier via OpenAI-compatible endpoint)
 *  - OpenRouter (200+ models via one key)
 *  - OpenAI (GPT-4.1 / GPT-4o / o4-mini / GPT-5 with auto max_completion_tokens)
 *  - Anthropic Claude (native Messages API + direct browser CORS header)
 *  - DeepSeek Official (Chat, Reasoner, V4 Flash + optional Files API)
 *  - Groq, Local Ollama / LM Studio, and Custom OpenAI-compatible endpoints
 *
 * All API keys remain strictly inside browser storage (localStorage or sessionStorage)
 * and are sent directly from the user's browser to their selected provider.
 */

import {
  DEFAULT_PROVIDER_ID,
  PROVIDER_PRESETS,
  getProviderPreset,
  detectModelCapabilities,
} from './providers.js';
import {
  buildAnthropicPayload,
  consumeAnthropicSseStream,
  parseAnthropicJsonResponse,
} from './anthropic-adapter.js';

export { PROVIDER_PRESETS, DEFAULT_PROVIDER_ID, getProviderPreset, detectModelCapabilities };

export const REASONING_TIERS = [
  { id: 'low', label: 'Fast Mode (Quick tabletop response)' },
  { id: 'high', label: 'Deep Analysis ✦ (Complex multi-zone deduction)' },
];

/**
 * Normalize settings (including multi-provider saved profiles & legacy DeepSeek migration).
 */
export function normalizeAiSettings(raw = {}) {
  const s = raw && typeof raw === 'object' ? { ...raw } : {};
  const profiles = s.profiles && typeof s.profiles === 'object' ? { ...s.profiles } : {};

  // Migrate legacy single-provider settings seamlessly
  let provider = s.provider;
  if (!provider) {
    if (s.baseUrl && /deepseek/i.test(s.baseUrl)) {
      provider = 'deepseek';
    } else if (s.apiKey && s.apiKey.startsWith('sk-ant-')) {
      provider = 'anthropic';
    } else if (s.apiKey && s.apiKey.startsWith('sk-or-')) {
      provider = 'openrouter';
    } else if (s.apiKey && s.apiKey.startsWith('AIza')) {
      provider = 'gemini';
    } else if (s.apiKey && s.baseUrl && !/deepseek/i.test(s.baseUrl)) {
      provider = 'custom';
    } else {
      provider = DEFAULT_PROVIDER_ID;
    }
  }
  const preset = getProviderPreset(provider);
  provider = preset.id;

  const existingProfile = profiles[provider] || {};
  const apiKey = existingProfile.apiKey ?? s.apiKey ?? '';
  const baseUrl = existingProfile.baseUrl ?? s.baseUrl ?? preset.baseUrl;
  const fastModel = existingProfile.fastModel || s.fastModel || preset.fastModel;
  const deepModel = existingProfile.deepModel || s.deepModel || preset.deepModel;
  const supportsVision =
    existingProfile.supportsVision !== undefined
      ? Boolean(existingProfile.supportsVision)
      : preset.supportsVision;

  profiles[provider] = {
    apiKey: String(apiKey || ''),
    baseUrl: String(baseUrl || preset.baseUrl || ''),
    fastModel: String(fastModel || preset.fastModel || ''),
    deepModel: String(deepModel || preset.deepModel || ''),
    supportsVision,
  };

  const effort = s.reasoningEffort === 'high' ? 'high' : 'low';
  const storageMode = s.storageMode === 'session' ? 'session' : 'local';

  return {
    provider,
    reasoningEffort: effort,
    redTeamAudit: s.redTeamAudit !== false,
    storageMode,
    profiles,
    // Convenience mirrors of active profile
    apiKey: profiles[provider].apiKey,
    baseUrl: profiles[provider].baseUrl,
    fastModel: profiles[provider].fastModel,
    deepModel: profiles[provider].deepModel,
    supportsVision: profiles[provider].supportsVision,
  };
}

/**
 * Switch active provider while preserving every provider's saved credentials/models.
 */
export function switchProviderProfile(settings, nextProviderId) {
  const norm = normalizeAiSettings(settings);
  const nextPreset = getProviderPreset(nextProviderId);
  const existing = norm.profiles[nextPreset.id] || {
    apiKey: '',
    baseUrl: nextPreset.baseUrl,
    fastModel: nextPreset.fastModel,
    deepModel: nextPreset.deepModel,
    supportsVision: nextPreset.supportsVision,
  };
  norm.profiles[nextPreset.id] = existing;
  return normalizeAiSettings({
    ...norm,
    provider: nextPreset.id,
    apiKey: existing.apiKey,
    baseUrl: existing.baseUrl,
    fastModel: existing.fastModel,
    deepModel: existing.deepModel,
    supportsVision: existing.supportsVision,
  });
}

export function getActiveProviderConfig(settings) {
  const norm = normalizeAiSettings(settings);
  const preset = getProviderPreset(norm.provider);
  const prof = norm.profiles[preset.id] || {};
  const isDeep = norm.reasoningEffort === 'high';
  const fastModel = (prof.fastModel || preset.fastModel || '').trim();
  const deepModel = (prof.deepModel || preset.deepModel || fastModel || '').trim();
  const activeModel = isDeep ? deepModel || fastModel : fastModel || deepModel;

  return {
    provider: preset.id,
    preset,
    apiKey: String(prof.apiKey || '').trim(),
    baseUrl: String(prof.baseUrl || preset.baseUrl || '').trim(),
    fastModel,
    deepModel,
    activeModel,
    reasoningEffort: norm.reasoningEffort,
    supportsVision: prof.supportsVision !== undefined ? Boolean(prof.supportsVision) : preset.supportsVision,
    supportsTools: preset.supportsTools,
    requiresApiKey: preset.requiresApiKey,
    redTeamAudit: norm.redTeamAudit,
    storageMode: norm.storageMode,
  };
}

export function isAiConfigured(settings) {
  const cfg = getActiveProviderConfig(settings);
  if (!cfg.baseUrl) return false;
  if (!cfg.activeModel) return false;
  if (!cfg.requiresApiKey) return true;
  return Boolean(cfg.apiKey);
}

function createLinkedAbortController(externalSignal, timeoutMs) {
  const ctrl = new AbortController();
  let timedOut = false;
  let timer = null;
  let activeTimeoutMs = timeoutMs;

  const resetTimer = (ms = timeoutMs) => {
    activeTimeoutMs = ms;
    if (timer) clearTimeout(timer);
    if (ms > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        ctrl.abort();
      }, ms);
    }
  };

  const onExternalAbort = () => ctrl.abort();
  if (externalSignal) {
    if (externalSignal.aborted) ctrl.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  resetTimer(timeoutMs);

  const cleanup = () => {
    if (timer) clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  };

  return {
    signal: ctrl.signal,
    resetTimer,
    cleanup,
    didTimeout: () => timedOut,
    getActiveTimeoutMs: () => activeTimeoutMs,
    wasUserAborted: () => Boolean(externalSignal?.aborted),
  };
}

/**
 * Translate raw HTTP or network errors into clear, actionable English diagnostics.
 */
export function classifyProviderError({ status = 0, detail = '', providerName = 'AI Provider', isNetworkError = false }) {
  const cleanDetail = String(detail || '').trim().slice(0, 260);
  if (isNetworkError) {
    return (
      `${providerName} network/CORS request failed. ` +
      `Check your internet connection, verify the endpoint URL, or ensure the endpoint allows browser CORS ` +
      `(for local Ollama, set OLLAMA_ORIGINS=*).`
    );
  }
  if (status === 401) {
    return `${providerName} rejected your API key (401 Unauthorized). Double-check the key in Settings.${cleanDetail ? ` Detail: ${cleanDetail}` : ''}`;
  }
  if (status === 402) {
    return `${providerName} reports insufficient balance or billing required (402).${cleanDetail ? ` Detail: ${cleanDetail}` : ''}`;
  }
  if (status === 403) {
    return `${providerName} denied access (403 Forbidden — check key permissions or regional availability).${cleanDetail ? ` Detail: ${cleanDetail}` : ''}`;
  }
  if (status === 404) {
    return `${providerName} model or endpoint not found (404). Check the Model ID and Base URL.${cleanDetail ? ` Detail: ${cleanDetail}` : ''}`;
  }
  if (status === 429) {
    return `${providerName} rate limit or quota exceeded (429). Wait a moment or switch to Fast Mode / another provider.${cleanDetail ? ` Detail: ${cleanDetail}` : ''}`;
  }
  if (status === 400) {
    return `${providerName} rejected the request (400 Bad Request): ${cleanDetail || 'Verify the selected model supports chat/tools/vision.'}`;
  }
  return `${providerName} API error (${status || 'ERR'}): ${cleanDetail || 'Unexpected error.'}`;
}

/**
 * Parse an OpenAI-compatible SSE stream into { message, usage, finishReason }.
 */
export async function consumeOpenAiSseStream(
  readableStream,
  { onDelta = null, onChunkActivity = null, preserveEmptyReasoning = false } = {}
) {
  const reader = readableStream.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let content = '';
  let reasoning = '';
  let sawReasoningField = false;
  let finishReason = null;
  let usage = null;
  const toolCallsByIndex = new Map();

  const processLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line || !line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;

    let evt;
    try {
      evt = JSON.parse(payload);
    } catch {
      return;
    }
    if (evt.error) {
      throw new Error(`Stream error: ${evt.error.message || JSON.stringify(evt.error)}`);
    }
    if (evt.usage) usage = evt.usage;
    const choice = evt.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason) finishReason = choice.finish_reason;

    const delta = choice.delta || {};
    let changed = false;

    const rChunk =
      typeof delta.reasoning_content === 'string'
        ? delta.reasoning_content
        : typeof delta.reasoning === 'string'
        ? delta.reasoning
        : null;

    if (rChunk !== null) {
      sawReasoningField = true;
      if (rChunk.length > 0) {
        reasoning += rChunk;
        changed = true;
      }
    }
    if (typeof delta.content === 'string' && delta.content.length > 0) {
      content += delta.content;
      changed = true;
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const idx = tc.index ?? 0;
        if (!toolCallsByIndex.has(idx)) {
          toolCallsByIndex.set(idx, {
            id: tc.id || `call_${idx}`,
            type: tc.type || 'function',
            function: { name: '', arguments: '' },
          });
        }
        const entry = toolCallsByIndex.get(idx);
        if (tc.id) entry.id = tc.id;
        if (tc.type) entry.type = tc.type;
        if (tc.function?.name) entry.function.name += tc.function.name;
        if (tc.function?.arguments) entry.function.arguments += tc.function.arguments;
      }
      changed = true;
    }

    if (changed && typeof onDelta === 'function') {
      onDelta({
        content,
        reasoning,
        hasToolCalls: toolCallsByIndex.size > 0,
        toolNames: [...toolCallsByIndex.values()].map((t) => t.function.name).filter(Boolean),
      });
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (typeof onChunkActivity === 'function') onChunkActivity();
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) processLine(line);
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split(/\r?\n/)) processLine(line);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }

  const toolCalls = [...toolCallsByIndex.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, v]) => v);

  const message = { role: 'assistant', content };
  if (reasoning || sawReasoningField || (preserveEmptyReasoning && toolCalls.length > 0)) {
    message.reasoning_content = reasoning;
  }
  if (toolCalls.length > 0) message.tool_calls = toolCalls;

  return { message, usage, finishReason };
}

function sanitizeMessagesForProvider(messages, requiresReasoningContentEcho) {
  return (messages || []).map((m) => {
    if (!m || typeof m !== 'object') return m;
    if (requiresReasoningContentEcho) return m;
    // Strip DeepSeek-specific `reasoning_content` for providers that strictly validate OpenAI schemas
    if ('reasoning_content' in m) {
      const copy = { ...m };
      delete copy.reasoning_content;
      return copy;
    }
    return m;
  });
}

function resolveBaseRoot(baseUrl) {
  let clean = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (clean.endsWith('/chat/completions')) {
    clean = clean.slice(0, -'/chat/completions'.length);
  } else if (clean.endsWith('/messages')) {
    clean = clean.slice(0, -'/messages'.length);
  }
  return clean;
}

async function readErrorDetail(resp) {
  const rawText = await resp.text().catch(() => '');
  if (!rawText) return '';
  try {
    const errJson = JSON.parse(rawText);
    return errJson?.error?.message || errJson?.message || JSON.stringify(errJson);
  } catch {
    return rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 260);
  }
}

/**
 * Unified chat completion call across all supported BYOK providers.
 */
export async function callAiChat({
  settings,
  messages,
  tools = null,
  temperature = 0.2,
  maxTokens = null,
  tier = 'active', // 'active' | 'fast' | 'deep' | 'none'
  signal = null,
  stream = false,
  onDelta = null,
  timeoutMs = null,
}) {
  const cfg = getActiveProviderConfig(settings);
  if (cfg.requiresApiKey && !cfg.apiKey) {
    throw new Error(`No API key configured for ${cfg.preset.name}. Open Settings to connect a provider.`);
  }
  if (!cfg.baseUrl) {
    throw new Error(`Base URL is missing for ${cfg.preset.name}. Configure it in Settings.`);
  }

  const resolvedModel =
    tier === 'fast' || tier === 'none'
      ? cfg.fastModel || cfg.activeModel
      : tier === 'deep'
      ? cfg.deepModel || cfg.activeModel
      : cfg.activeModel;

  if (!resolvedModel) {
    throw new Error(`Model ID is missing for ${cfg.preset.name}. Set a model name in Settings.`);
  }

  const caps = detectModelCapabilities(cfg.provider, resolvedModel);
  const effort =
    tier === 'none'
      ? 'none'
      : tier === 'fast'
      ? 'low'
      : tier === 'deep'
      ? 'high'
      : cfg.reasoningEffort;

  const isDeep = effort === 'high';
  const effectiveMaxTokens = Math.min(
    caps.maxOutputTokens || 8192,
    maxTokens ?? (isDeep ? 8192 : 4096)
  );
  const firstByteTimeout = timeoutMs ?? (isDeep ? 95000 : 55000);
  const idleChunkTimeout = isDeep ? 65000 : 40000;

  // --- Route 1: Anthropic Native Messages API ---
  if (caps.protocol === 'anthropic') {
    const root = resolveBaseRoot(cfg.baseUrl);
    const endpoint = `${root}/messages`;
    const body = buildAnthropicPayload({
      model: resolvedModel,
      messages,
      tools,
      temperature,
      maxTokens: effectiveMaxTokens,
      stream: Boolean(stream),
    });

    const guard = createLinkedAbortController(signal, firstByteTimeout);
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': cfg.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify(body),
        signal: guard.signal,
      });

      if (!resp.ok) {
        const detail = await readErrorDetail(resp);
        throw new Error(classifyProviderError({ status: resp.status, detail, providerName: cfg.preset.name }));
      }

      const contentType = resp.headers?.get?.('content-type') || '';
      if (stream && resp.body && contentType.includes('text/event-stream')) {
        guard.resetTimer(idleChunkTimeout);
        return await consumeAnthropicSseStream(resp.body, {
          onDelta,
          onChunkActivity: () => guard.resetTimer(idleChunkTimeout),
        });
      }

      const data = await resp.json();
      return parseAnthropicJsonResponse(data);
    } catch (err) {
      if (guard.wasUserAborted()) {
        const abortErr = new Error('Generation stopped by user.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      if (guard.didTimeout() || err?.name === 'AbortError') {
        const sec = Math.round((guard.getActiveTimeoutMs() || firstByteTimeout) / 1000);
        throw new Error(`AI request timed out after ${sec}s. Retry or switch to Fast Mode.`);
      }
      if (err instanceof TypeError) {
        throw new Error(classifyProviderError({ providerName: cfg.preset.name, isNetworkError: true }));
      }
      throw err;
    } finally {
      guard.cleanup();
    }
  }

  // --- Route 2: OpenAI-Compatible & DeepSeek APIs ---
  const root = resolveBaseRoot(cfg.baseUrl);
  const endpoint = `${root}/chat/completions`;
  const cleanMessages = sanitizeMessagesForProvider(messages, caps.requiresReasoningContentEcho);

  const body = {
    model: resolvedModel,
    messages: cleanMessages,
    stream: Boolean(stream),
  };

  if (caps.usesMaxCompletionTokens) {
    body.max_completion_tokens = effectiveMaxTokens;
  } else {
    body.max_tokens = effectiveMaxTokens;
  }

  if (caps.supportsDeepSeekThinking) {
    const thinkingEnabled = effort !== 'none';
    body.thinking = { type: thinkingEnabled ? 'enabled' : 'disabled' };
    body.reasoning_effort = effort;
    if (!thinkingEnabled && temperature != null) {
      body.temperature = temperature;
    }
  } else {
    if (caps.supportsReasoningEffort && effort !== 'none') {
      body.reasoning_effort = effort;
    }
    if (!caps.omitTemperature && temperature != null) {
      body.temperature = temperature;
    }
  }

  if (Array.isArray(tools) && tools.length > 0 && cfg.supportsTools) {
    body.tools = tools;
    body.tool_choice = 'auto';
  }

  const headers = { 'Content-Type': 'application/json' };
  if (cfg.apiKey) {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  } else if (cfg.provider === 'ollama') {
    headers.Authorization = 'Bearer ollama';
  }
  if (cfg.provider === 'openrouter') {
    headers['HTTP-Referer'] = typeof location !== 'undefined' ? location.origin : 'https://infitac.pages.dev';
    headers['X-Title'] = 'INFI-TAC N5.3';
  }

  const guard = createLinkedAbortController(signal, firstByteTimeout);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: guard.signal,
    });

    if (!resp.ok) {
      const detail = await readErrorDetail(resp);
      throw new Error(classifyProviderError({ status: resp.status, detail, providerName: cfg.preset.name }));
    }

    const contentType = resp.headers?.get?.('content-type') || '';
    if (stream && resp.body && (contentType.includes('text/event-stream') || !contentType.includes('application/json'))) {
      guard.resetTimer(idleChunkTimeout);
      return await consumeOpenAiSseStream(resp.body, {
        onDelta,
        onChunkActivity: () => guard.resetTimer(idleChunkTimeout),
        preserveEmptyReasoning: caps.requiresReasoningContentEcho && effort !== 'none',
      });
    }

    const data = await resp.json();
    const choice = data?.choices?.[0];
    if (!choice?.message) {
      throw new Error(`${cfg.preset.name} returned an empty response. Please retry.`);
    }
    return {
      message: choice.message,
      usage: data.usage || null,
      finishReason: choice.finish_reason || null,
    };
  } catch (err) {
    if (guard.wasUserAborted()) {
      const abortErr = new Error('Generation stopped by user.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    if (guard.didTimeout() || err?.name === 'AbortError') {
      const sec = Math.round((guard.getActiveTimeoutMs() || firstByteTimeout) / 1000);
      throw new Error(`AI request timed out after ${sec}s. Retry or click the top-right pill to switch to Fast Mode.`);
    }
    if (err instanceof TypeError) {
      throw new Error(classifyProviderError({ providerName: cfg.preset.name, isNetworkError: true }));
    }
    throw err;
  } finally {
    guard.cleanup();
  }
}

/**
 * Optional DeepSeek Files API upload (only called when active provider & model support it).
 */
export async function uploadProviderFile({
  settings,
  fileBlob,
  fileName = 'list.pdf',
  purpose = 'rich_layout_recognition',
  expiresSeconds = 3600,
  signal = null,
  timeoutMs = 120000,
}) {
  const cfg = getActiveProviderConfig(settings);
  const caps = detectModelCapabilities(cfg.provider, cfg.fastModel || cfg.activeModel);
  if (!caps.supportsDeepSeekFilesApi) {
    throw new Error('Provider does not use DeepSeek Files API; use page-image rendering fallback.');
  }
  const root = resolveBaseRoot(cfg.baseUrl);
  const form = new FormData();
  form.append('purpose', purpose);
  if (expiresSeconds >= 3600) {
    form.append('expires_after[anchor]', 'created_at');
    form.append('expires_after[seconds]', String(Math.round(expiresSeconds)));
  }
  form.append('file', fileBlob, fileName || 'list.pdf');

  const guard = createLinkedAbortController(signal, timeoutMs);
  try {
    const resp = await fetch(`${root}/files`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      body: form,
      signal: guard.signal,
    });
    if (!resp.ok) {
      const detail = await readErrorDetail(resp);
      throw new Error(`File upload failed (${resp.status}): ${detail || resp.statusText}`);
    }
    const data = await resp.json();
    if (!data?.id) throw new Error('File upload did not return a file_id.');
    return data;
  } finally {
    guard.cleanup();
  }
}

export async function deleteProviderFile({ settings, fileId }) {
  const cfg = getActiveProviderConfig(settings);
  if (!cfg.apiKey || !fileId) return false;
  const root = resolveBaseRoot(cfg.baseUrl);
  try {
    const resp = await fetch(`${root}/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
    });
    return resp.ok;
  } catch {
    return false;
  }
}

/**
 * Verify provider connectivity & model availability.
 */
export async function testProviderConnection(settings) {
  const cfg = getActiveProviderConfig(settings);
  const res = await callAiChat({
    settings,
    tier: 'none',
    messages: [{ role: 'user', content: 'Reply with OK only.' }],
    maxTokens: 24,
    temperature: 0,
    timeoutMs: 25000,
  });
  return {
    ok: true,
    provider: cfg.preset.name,
    reply: (res.message.content || '').trim() || 'OK',
    modelTested: cfg.fastModel || cfg.activeModel,
  };
}

/**
 * Fetch available model IDs from the provider's `/models` endpoint (best-effort).
 */
export async function fetchAvailableModels(settings) {
  const cfg = getActiveProviderConfig(settings);
  if (!cfg.baseUrl) return [];
  const root = resolveBaseRoot(cfg.baseUrl);
  const headers = {};
  if (cfg.preset.protocol === 'anthropic') {
    if (!cfg.apiKey) return cfg.preset.suggestedModels;
    headers['x-api-key'] = cfg.apiKey;
    headers['anthropic-version'] = '2023-06-01';
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
  } else if (cfg.apiKey) {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const resp = await fetch(`${root}/models`, { headers, signal: ctrl.signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const list = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
    const ids = list
      .map((item) => item?.id || item?.name || '')
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
    return ids.slice(0, 200);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parse natural English tabletop marker counts while stripping silhouettes (S0-S8),
 * inch ranges (12-16", FD+4/+8, 8" ZoC), mimetism (-3/-6/0), open perimeter counts
 * when camo markers are queried, and G1/G2 group numbers.
 */
export function parseTabletopCount(text) {
  const raw = String(text || '');
  let cleaned = raw
    .replace(/\bs\s*[0-8]\b/gi, ' ')
    .replace(/silhouette\s*[0-8]/gi, ' ')
    .replace(/[-－–]\s*[36]\b/g, ' ')
    .replace(/(?:camo|mim|mimetism)\s*0\b/gi, ' ')
    .replace(/(?:mimetism|mim)\s*[-－–]?\s*[036]/gi, ' ')
    .replace(/\d+\s*["”″]?\s*(?:-|–|~|to)\s*\d+\s*(?:["”″]|inches?|in\b)?/gi, ' ')
    .replace(/(?:fd|forward\s*deployment)\s*\+?\s*[48]\s*(?:["”″]|inches?)?/gi, ' ')
    .replace(/(?:within|over|under|beyond|outside|more\s+than)\s*8\s*(?:["”″]|inches?|in\b)?(?:\s*zoc)?/gi, ' ')
    .replace(/\b[48]\s*(?:["”″]|inches?)/gi, ' ')
    .replace(/\bg\s*[12]\b|group\s*[12]\b/gi, ' ');

  // When camo markers are mentioned alongside open perimeter deployables (e.g. "2 S1 MadTraps and 3 camo markers"),
  // strip the open perimeter count so it never hijacks the camo marker count!
  if (/\bcamo\b/i.test(cleaned)) {
    cleaned = cleaned.replace(
      /\b(?:\d+|one|two|three|four|five)\s*(?:x\s*)?(?:open\s+)?(?:madtraps?|crazykoalas?|koalas?|wildparrots?|parrots?|repeaters?|fastpandas?)(?:\s+tokens?|\s+markers?)?\b/gi,
      ' '
    );
  }

  const wordMap = {
    pair: 2,
    couple: 2,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    one: 1,
    single: 1,
  };
  const numWordPat = '(?:\\d+|pair|couple|one|single|two|three|four|five|six|seven|eight|nine|ten)';
  const toInt = (tok) => {
    const low = String(tok || '').toLowerCase();
    if (/^\d+$/.test(low)) return Number(low);
    return wordMap[low] || 0;
  };

  // Explicit total phrasing ("4 camo markers total, one is S6 and the rest S2") -> take the total directly!
  const totalM =
    cleaned.match(
      new RegExp(
        `\\b(${numWordPat})\\s*(?:x\\s*)?(?:(?:clustered|tight|bunched|dispersed|spread\\s+out|unmasked|total)\\s+)*(?:camo\\s*markers?|camos?|markers?|tokens?|decoys?|holoecho(?:es)?|holos?|mines?)\\s+(?:total|in\\s+total|altogether)\\b`,
        'i'
      )
    ) ||
    cleaned.match(
      new RegExp(
        `\\b(?:total\\s+of|altogether)\\s+(${numWordPat})\\s*(?:x\\s*)?(?:(?:clustered|tight|dispersed)\\s+)*(?:camo\\s*markers?|camos?|markers?|tokens?|decoys?|holos?|mines?)\\b`,
        'i'
      )
    );
  if (totalM) return Math.min(24, Math.max(1, toInt(totalM[1])));

  // Multi-segment flank addition ("2 tight camo markers on the left and 3 spread out on the right" -> 5)
  const segRe = new RegExp(
    `\\b(${numWordPat})\\s*(?:x\\s*)?(?:of\\s+)?(?:(?:clustered|tight|bunched|dispersed|spread\\s+out|unmasked|extra|more|additional)\\s+)*(?:camo\\s*markers?|camos?|markers?|tokens?|decoys?|holoecho(?:es)?|holos?|mines?|spread\\s+out|clustered|tight)\\b`,
    'gi'
  );
  const segMatches = [...cleaned.matchAll(segRe)].map((m) => toInt(m[1])).filter((n) => n > 0);
  if (segMatches.length >= 2 && /\b(?:left|right|flank|center|centre|plus|and\s+(?:another|\d+|two|three|four|five))\b/i.test(cleaned)) {
    const sum = segMatches.reduce((a, b) => a + b, 0);
    return Math.min(24, Math.max(1, sum));
  }
  if (segMatches.length >= 1) {
    return Math.min(24, Math.max(1, segMatches[0]));
  }

  const postMul =
    cleaned.match(/\b(?:camo\s*markers?|camos?|markers?|tokens?)\s*[×xX*]\s*(\d+)\b/i) ||
    cleaned.match(/\bcluster\s+of\s+(\d+)\b/i);
  if (postMul) return Math.min(24, Math.max(1, Number(postMul[1])));

  if (/\b(?:pair|couple|clustered together|right next to each other)\b/i.test(cleaned)) return 2;
  return 1;
}
