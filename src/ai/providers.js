/**
 * Multi-API BYOK Provider Registry & Capability Matrix for INFI-TAC Global Web.
 * Every preset works via direct browser fetch (zero backend relay required).
 */

export const DEFAULT_PROVIDER_ID = 'gemini';

export const PROVIDER_PRESETS = [
  {
    id: 'gemini',
    name: 'Google Gemini (AI Studio)',
    shortName: 'Gemini',
    badge: 'Free Tier',
    protocol: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    fastModel: 'gemini-2.5-flash',
    deepModel: 'gemini-2.5-pro',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.5-flash-lite'],
    requiresApiKey: true,
    supportsTools: true,
    supportsVision: true,
    supportsReasoningEffort: true,
    supportsFilesApi: false,
    maxOutputTokens: 8192,
    keyPlaceholder: 'AIza...',
    keyPortalUrl: 'https://aistudio.google.com/apikey',
    docsNote: 'Recommended starter: generous free API tier via Google AI Studio with full vision & tool calling.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (200+ Models)',
    shortName: 'OpenRouter',
    badge: 'All-in-One',
    protocol: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    fastModel: 'google/gemini-2.5-flash',
    deepModel: 'anthropic/claude-sonnet-4',
    suggestedModels: [
      'google/gemini-2.5-flash',
      'anthropic/claude-sonnet-4',
      'openai/gpt-4.1-mini',
      'deepseek/deepseek-chat-v3-0324',
      'google/gemini-2.5-pro',
    ],
    requiresApiKey: true,
    supportsTools: true,
    supportsVision: true,
    supportsReasoningEffort: false,
    supportsFilesApi: false,
    maxOutputTokens: 8192,
    keyPlaceholder: 'sk-or-v1-...',
    keyPortalUrl: 'https://openrouter.ai/keys',
    docsNote: 'One API key unlocks Claude, GPT, Gemini, DeepSeek, and free community models with full browser CORS.',
  },
  {
    id: 'openai',
    name: 'OpenAI (GPT-4.1 / o4-mini)',
    shortName: 'OpenAI',
    badge: 'Direct',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    fastModel: 'gpt-4.1-mini',
    deepModel: 'o4-mini',
    suggestedModels: ['gpt-4.1-mini', 'gpt-4.1', 'o4-mini', 'gpt-4o-mini', 'gpt-4o', 'gpt-5-mini'],
    requiresApiKey: true,
    supportsTools: true,
    supportsVision: true,
    supportsReasoningEffort: true,
    supportsFilesApi: false,
    maxOutputTokens: 16384,
    keyPlaceholder: 'sk-proj-...',
    keyPortalUrl: 'https://platform.openai.com/api-keys',
    docsNote: 'Auto-adapts max_completion_tokens & reasoning_effort for o-series / GPT-5 vs standard GPT-4.1 / 4o models.',
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    badge: 'Native CORS',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    fastModel: 'claude-3-5-haiku-latest',
    deepModel: 'claude-sonnet-4-20250514',
    suggestedModels: ['claude-3-5-haiku-latest', 'claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest'],
    requiresApiKey: true,
    supportsTools: true,
    supportsVision: true,
    supportsReasoningEffort: false,
    supportsFilesApi: false,
    maxOutputTokens: 8192,
    keyPlaceholder: 'sk-ant-...',
    keyPortalUrl: 'https://console.anthropic.com/settings/keys',
    docsNote: 'Direct browser access via official Anthropic Messages API (anthropic-dangerous-direct-browser-access header).',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek Official',
    shortName: 'DeepSeek',
    badge: 'Ultra-Low Cost',
    protocol: 'deepseek',
    baseUrl: 'https://api.deepseek.com',
    fastModel: 'deepseek-chat',
    deepModel: 'deepseek-reasoner',
    suggestedModels: ['deepseek-chat', 'deepseek-reasoner', 'deepseek-flash'],
    requiresApiKey: true,
    supportsTools: true,
    supportsVision: true,
    supportsReasoningEffort: true,
    supportsFilesApi: true,
    maxOutputTokens: 16384,
    keyPlaceholder: 'sk-...',
    keyPortalUrl: 'https://platform.deepseek.com/api_keys',
    docsNote: 'Supports DeepSeek Chat, Reasoner, and V4 Flash (with native thinking & PDF Files API).',
  },
  {
    id: 'groq',
    name: 'Groq (Ultra-Fast)',
    shortName: 'Groq',
    badge: 'Fast',
    protocol: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    fastModel: 'llama-3.3-70b-versatile',
    deepModel: 'qwen/qwen3-32b',
    suggestedModels: [
      'llama-3.3-70b-versatile',
      'meta-llama/llama-4-scout-17b-16e-instruct',
      'qwen/qwen3-32b',
    ],
    requiresApiKey: true,
    supportsTools: true,
    supportsVision: false,
    supportsReasoningEffort: false,
    supportsFilesApi: false,
    maxOutputTokens: 8192,
    keyPlaceholder: 'gsk_...',
    keyPortalUrl: 'https://console.groq.com/keys',
    docsNote: 'Sub-second token throughput for tabletop Q&A. Enable vision toggle if using Llama 4 Scout/Maverick.',
  },
  {
    id: 'ollama',
    name: 'Local Ollama / LM Studio',
    shortName: 'Local',
    badge: '100% Private',
    protocol: 'openai',
    baseUrl: 'http://localhost:11434/v1',
    fastModel: 'qwen2.5:14b',
    deepModel: 'qwen3:32b',
    suggestedModels: ['qwen2.5:14b', 'qwen3:32b', 'llama3.1:8b', 'gemma3:12b'],
    requiresApiKey: false,
    supportsTools: true,
    supportsVision: false,
    supportsReasoningEffort: false,
    supportsFilesApi: false,
    maxOutputTokens: 8192,
    keyPlaceholder: '(optional — leave blank for local)',
    keyPortalUrl: 'https://ollama.com',
    docsNote: 'Runs 100% locally on your machine. Set OLLAMA_ORIGINS=* and use Chrome/Firefox for HTTPS -> localhost access.',
  },
  {
    id: 'custom',
    name: 'Custom OpenAI-Compatible',
    shortName: 'Custom',
    badge: 'BYO Endpoint',
    protocol: 'openai',
    baseUrl: '',
    fastModel: '',
    deepModel: '',
    suggestedModels: [],
    requiresApiKey: true,
    supportsTools: true,
    supportsVision: true,
    supportsReasoningEffort: false,
    supportsFilesApi: false,
    maxOutputTokens: 8192,
    keyPlaceholder: 'sk-...',
    keyPortalUrl: '',
    docsNote: 'Connect any OpenAI-compatible proxy, Mistral, xAI, Together, or self-hosted vLLM/LiteLLM endpoint with CORS enabled.',
  },
];

export const PROVIDER_BY_ID = new Map(PROVIDER_PRESETS.map((p) => [p.id, p]));

export function getProviderPreset(providerId) {
  return PROVIDER_BY_ID.get(providerId) || PROVIDER_BY_ID.get(DEFAULT_PROVIDER_ID);
}

/**
 * Determine model-level request quirks for OpenAI / DeepSeek / Gemini models.
 */
export function detectModelCapabilities(providerId, modelId) {
  const preset = getProviderPreset(providerId);
  const m = String(modelId || '').trim().toLowerCase();

  const isOpenAiReasoning =
    (providerId === 'openai' || m.startsWith('openai/')) &&
    /^(?:openai\/)?(?:o1|o3|o4|gpt-5)(?:[-.]|$)/i.test(m);

  const isDeepSeekV4Flash =
    providerId === 'deepseek' && /^deepseek-flash/i.test(m);

  const isDeepSeekReasoner =
    providerId === 'deepseek' && /^deepseek-reasoner/i.test(m);

  const isGemini25 =
    (providerId === 'gemini' || m.startsWith('google/')) && /gemini-2\.5/i.test(m);

  return {
    protocol: preset.protocol,
    usesMaxCompletionTokens: isOpenAiReasoning,
    omitTemperature: isOpenAiReasoning || isDeepSeekReasoner,
    supportsDeepSeekThinking: isDeepSeekV4Flash,
    requiresReasoningContentEcho: isDeepSeekV4Flash || isDeepSeekReasoner,
    supportsReasoningEffort:
      isOpenAiReasoning || isDeepSeekV4Flash || (providerId === 'gemini' && isGemini25),
    supportsDeepSeekFilesApi: isDeepSeekV4Flash,
    maxOutputTokens: isDeepSeekV4Flash ? 32768 : preset.maxOutputTokens || 8192,
  };
}
