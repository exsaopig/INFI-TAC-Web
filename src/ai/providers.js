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
    name: 'DeepSeek Official (V4.1 Flash)',
    shortName: 'DeepSeek',
    badge: 'V4.1 Flash',
    protocol: 'deepseek',
    baseUrl: 'https://api.deepseek.com',
    fastModel: 'deepseek-flash',
    deepModel: 'deepseek-flash',
    suggestedModels: ['deepseek-flash', 'deepseek-chat', 'deepseek-reasoner'],
    requiresApiKey: true,
    supportsTools: true,
    supportsVision: true,
    supportsReasoningEffort: true,
    supportsFilesApi: true,
    maxOutputTokens: 32768,
    keyPlaceholder: 'sk-...',
    keyPortalUrl: 'https://platform.deepseek.com/api_keys',
    docsNote: 'Official DeepSeek V4.1 Flash (deepseek-flash) with native thinking (none/low/high/max), vision, and PDF /files API.',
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
 * Filter out non-chat models returned by `/models` endpoints (embeddings, TTS, audio, image/video gen, moderation).
 */
export function isLikelyChatModel(modelId) {
  const m = String(modelId || '').trim().toLowerCase();
  if (!m) return false;
  if (
    /(?:^|[\/_-])(?:embedding|embed|whisper|tts|dall-e|imagen|veo|moderation|babbage|davinci|aqa|rerank|transcribe|speech|audio-preview|realtime|sora|flux|stable-diffusion|midjourney|guard|shieldgemma)/i.test(
      m
    )
  ) {
    return false;
  }
  return true;
}

/**
 * Determine model-level request quirks & thinking protocols for all supported providers.
 * When `probedOverride` (from live 1-click probe) is supplied, verified runtime behavior takes precedence!
 */
export function detectModelCapabilities(providerId, modelId, probedOverride = null) {
  const preset = getProviderPreset(providerId);
  const m = String(modelId || '').trim().toLowerCase();

  const isOpenAiReasoning =
    (providerId === 'openai' || m.startsWith('openai/') || /^(?:o1|o3|o4|gpt-5)(?:[-.]|$)/i.test(m)) &&
    /^(?:openai\/)?(?:o1|o3|o4|gpt-5)(?:[-.]|$)/i.test(m);

  const isDeepSeekV4Flash =
    (providerId === 'deepseek' || providerId === 'custom') && /^deepseek-flash/i.test(m);

  const isDeepSeekReasoner =
    /(?:^|\/)deepseek-(?:reasoner|r1)/i.test(m);

  const isGemini25 =
    (providerId === 'gemini' || m.startsWith('google/') || /^gemini-2\.5/i.test(m)) && /gemini-2\.5/i.test(m);

  const isGemini25Pro = isGemini25 && /pro/i.test(m);

  const isAnthropicThinking =
    (preset.protocol === 'anthropic' || m.startsWith('anthropic/')) &&
    /(?:claude-3[.-]7|claude-(?:sonnet|opus|haiku)-4|claude-4)/i.test(m);

  const isQwenOrGrokReasoning =
    /(?:qwq|qwen3|grok-3-mini|kimi-k2-thinking|glm-4\.5|glm-z1)/i.test(m);

  const visionHeuristic =
    /(?:gemini|gpt-4o|gpt-4\.1|gpt-5|o3|o4|claude-3|claude-sonnet-4|claude-opus-4|claude-4|vision|vl|pixtral|llama-4|qwen2\.5-vl|qwen-vl)/i.test(
      m
    );

  let thinkingProtocol = 'none';
  let supportedEfforts = [];

  if (isDeepSeekV4Flash) {
    thinkingProtocol = 'deepseek_thinking';
    supportedEfforts = ['none', 'low', 'high', 'max'];
  } else if (isDeepSeekReasoner) {
    thinkingProtocol = 'fixed_reasoning';
    supportedEfforts = [];
  } else if (isAnthropicThinking && preset.protocol === 'anthropic') {
    thinkingProtocol = 'anthropic_thinking';
    supportedEfforts = ['none', 'low', 'medium', 'high'];
  } else if (isOpenAiReasoning) {
    thinkingProtocol = 'reasoning_effort';
    supportedEfforts = ['low', 'medium', 'high'];
  } else if (providerId === 'gemini' && isGemini25) {
    thinkingProtocol = 'reasoning_effort';
    supportedEfforts = isGemini25Pro ? ['low', 'medium', 'high'] : ['none', 'low', 'medium', 'high'];
  } else if (isQwenOrGrokReasoning) {
    thinkingProtocol = 'reasoning_effort';
    supportedEfforts = ['low', 'medium', 'high'];
  }

  const base = {
    protocol: preset.protocol,
    thinkingProtocol,
    supportedEfforts,
    usesMaxCompletionTokens: isOpenAiReasoning,
    omitTemperature: isOpenAiReasoning || isDeepSeekReasoner,
    supportsDeepSeekThinking: isDeepSeekV4Flash,
    requiresReasoningContentEcho: isDeepSeekV4Flash || isDeepSeekReasoner,
    supportsReasoningEffort:
      thinkingProtocol === 'reasoning_effort' || thinkingProtocol === 'deepseek_thinking',
    supportsAnthropicThinking: thinkingProtocol === 'anthropic_thinking',
    supportsDeepSeekFilesApi: providerId === 'deepseek' && isDeepSeekV4Flash,
    supportsVision: visionHeuristic || Boolean(preset.supportsVision),
    maxOutputTokens: isDeepSeekV4Flash ? 32768 : preset.maxOutputTokens || 8192,
    probed: false,
  };

  if (probedOverride && typeof probedOverride === 'object') {
    const tp = probedOverride.thinkingProtocol || base.thinkingProtocol;
    const se = Array.isArray(probedOverride.supportedEfforts)
      ? probedOverride.supportedEfforts
      : base.supportedEfforts;
    return {
      ...base,
      thinkingProtocol: tp,
      supportedEfforts: se,
      usesMaxCompletionTokens:
        probedOverride.usesMaxCompletionTokens !== undefined
          ? Boolean(probedOverride.usesMaxCompletionTokens)
          : base.usesMaxCompletionTokens,
      omitTemperature:
        probedOverride.omitTemperature !== undefined
          ? Boolean(probedOverride.omitTemperature)
          : base.omitTemperature,
      supportsDeepSeekThinking: tp === 'deepseek_thinking',
      requiresReasoningContentEcho:
        tp === 'deepseek_thinking' ||
        tp === 'fixed_reasoning' ||
        Boolean(probedOverride.sawReasoning) ||
        base.requiresReasoningContentEcho,
      supportsReasoningEffort: tp === 'reasoning_effort' || tp === 'deepseek_thinking',
      supportsAnthropicThinking: tp === 'anthropic_thinking',
      supportsVision:
        probedOverride.supportsVision !== undefined ? Boolean(probedOverride.supportsVision) : base.supportsVision,
      probed: true,
    };
  }

  return base;
}
