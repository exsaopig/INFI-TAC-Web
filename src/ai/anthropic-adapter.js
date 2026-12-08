/**
 * Native Anthropic Claude Messages API adapter with direct browser CORS support
 * (`anthropic-dangerous-direct-browser-access: true`), SSE streaming, multimodal
 * image content blocks, and full OpenAI <-> Anthropic tool calling translation.
 */

function parseDataUrl(url) {
  const m = String(url || '').match(/^data:([^;]+);base64,(.+)$/s);
  if (!m) return null;
  return { mediaType: m[1], data: m[2] };
}

function convertContentToAnthropic(content) {
  if (typeof content === 'string') {
    return content ? [{ type: 'text', text: content }] : [];
  }
  if (!Array.isArray(content)) return [];

  const blocks = [];
  for (const part of content) {
    if (!part) continue;
    if (part.type === 'text' && part.text) {
      blocks.push({ type: 'text', text: String(part.text) });
    } else if (part.type === 'image_url' && part.image_url?.url) {
      const parsed = parseDataUrl(part.image_url.url);
      if (parsed) {
        blocks.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: parsed.mediaType,
            data: parsed.data,
          },
        });
      }
    }
  }
  return blocks;
}

/**
 * Convert OpenAI-format chat messages & tool schemas into Anthropic Messages API payload.
 */
export function buildAnthropicPayload({
  model,
  messages,
  tools = null,
  temperature = 0.2,
  maxTokens = 8192,
  stream = false,
  thinkingBudget = 0,
}) {
  const systemParts = [];
  const outMessages = [];

  const pushMerged = (role, blocks) => {
    if (!blocks.length) return;
    const prev = outMessages[outMessages.length - 1];
    if (prev && prev.role === role) {
      prev.content.push(...blocks);
    } else {
      outMessages.push({ role, content: blocks });
    }
  };

  for (const msg of messages || []) {
    if (!msg) continue;
    if (msg.role === 'system') {
      const txt = typeof msg.content === 'string' ? msg.content : '';
      if (txt.trim()) systemParts.push(txt.trim());
      continue;
    }

    if (msg.role === 'user') {
      const blocks = convertContentToAnthropic(msg.content);
      if (!blocks.length) blocks.push({ type: 'text', text: ' ' });
      pushMerged('user', blocks);
      continue;
    }

    if (msg.role === 'assistant') {
      const blocks = convertContentToAnthropic(msg.content);
      if (Array.isArray(msg.tool_calls)) {
        for (const tc of msg.tool_calls) {
          let inputObj = {};
          try {
            inputObj = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
          } catch {
            inputObj = {};
          }
          blocks.push({
            type: 'tool_use',
            id: tc.id || `toolu_${Math.random().toString(36).slice(2, 10)}`,
            name: tc.function?.name || 'unknown_tool',
            input: inputObj && typeof inputObj === 'object' ? inputObj : {},
          });
        }
      }
      pushMerged('assistant', blocks);
      continue;
    }

    if (msg.role === 'tool') {
      const toolBlock = {
        type: 'tool_result',
        tool_use_id: msg.tool_call_id || 'unknown_call',
        content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content ?? ''),
      };
      pushMerged('user', [toolBlock]);
    }
  }

  const budget = Number(thinkingBudget) || 0;
  const effectiveMaxTokens = budget > 0 ? Math.max(maxTokens, budget + 1024) : maxTokens;

  const body = {
    model,
    max_tokens: effectiveMaxTokens,
    messages: outMessages,
    stream: Boolean(stream),
  };

  if (budget > 0) {
    body.thinking = { type: 'enabled', budget_tokens: budget };
  }
  if (systemParts.length) {
    body.system = systemParts.join('\n\n');
  }
  if (budget <= 0 && temperature != null && Number.isFinite(temperature)) {
    body.temperature = temperature;
  }
  if (Array.isArray(tools) && tools.length > 0) {
    body.tools = tools.map((t) => ({
      name: t.function?.name || t.name,
      description: t.function?.description || t.description || '',
      input_schema: t.function?.parameters || t.input_schema || { type: 'object', properties: {} },
    }));
  }
  return body;
}

/**
 * Parse Anthropic Messages SSE stream into the unified OpenAI-compatible assistant message shape.
 */
export async function consumeAnthropicSseStream(
  readableStream,
  { onDelta = null, onChunkActivity = null } = {}
) {
  const reader = readableStream.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let content = '';
  let reasoning = '';
  let finishReason = null;
  let usage = null;
  const blocksByIndex = new Map();

  const emitDelta = () => {
    if (typeof onDelta !== 'function') return;
    const toolBlocks = [...blocksByIndex.values()].filter((b) => b.type === 'tool_use');
    onDelta({
      content,
      reasoning,
      hasToolCalls: toolBlocks.length > 0,
      toolNames: toolBlocks.map((b) => b.name).filter(Boolean),
    });
  };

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

    if (evt.type === 'error') {
      throw new Error(`Anthropic stream error: ${evt.error?.message || JSON.stringify(evt.error)}`);
    }

    if (evt.type === 'message_start' && evt.message?.usage) {
      usage = { ...(usage || {}), ...evt.message.usage };
      return;
    }

    if (evt.type === 'message_delta') {
      if (evt.delta?.stop_reason) {
        finishReason = evt.delta.stop_reason === 'max_tokens' ? 'length' : evt.delta.stop_reason;
      }
      if (evt.usage) {
        usage = { ...(usage || {}), ...evt.usage };
      }
      return;
    }

    if (evt.type === 'content_block_start') {
      const idx = evt.index ?? 0;
      const cb = evt.content_block || {};
      if (cb.type === 'tool_use') {
        blocksByIndex.set(idx, {
          type: 'tool_use',
          id: cb.id || `toolu_${idx}`,
          name: cb.name || '',
          inputJson: '',
        });
        emitDelta();
      } else if (cb.type === 'text') {
        blocksByIndex.set(idx, { type: 'text' });
        if (cb.text) {
          content += cb.text;
          emitDelta();
        }
      } else if (cb.type === 'thinking') {
        blocksByIndex.set(idx, { type: 'thinking' });
      }
      return;
    }

    if (evt.type === 'content_block_delta') {
      const idx = evt.index ?? 0;
      const d = evt.delta || {};
      if (d.type === 'text_delta' && typeof d.text === 'string') {
        content += d.text;
        emitDelta();
      } else if (d.type === 'thinking_delta' && typeof d.thinking === 'string') {
        reasoning += d.thinking;
        emitDelta();
      } else if (d.type === 'input_json_delta' && typeof d.partial_json === 'string') {
        const blk = blocksByIndex.get(idx);
        if (blk && blk.type === 'tool_use') {
          blk.inputJson += d.partial_json;
          emitDelta();
        }
      }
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

  const toolCalls = [...blocksByIndex.entries()]
    .filter(([, b]) => b.type === 'tool_use')
    .sort((a, b) => a[0] - b[0])
    .map(([, b]) => ({
      id: b.id,
      type: 'function',
      function: {
        name: b.name,
        arguments: b.inputJson || '{}',
      },
    }));

  const message = { role: 'assistant', content };
  if (reasoning) message.reasoning_content = reasoning;
  if (toolCalls.length > 0) message.tool_calls = toolCalls;
  return { message, usage, finishReason };
}

export function parseAnthropicJsonResponse(data) {
  const blocks = Array.isArray(data?.content) ? data.content : [];
  let content = '';
  let reasoning = '';
  const toolCalls = [];

  for (const b of blocks) {
    if (b.type === 'text' && b.text) {
      content += b.text;
    } else if (b.type === 'thinking' && b.thinking) {
      reasoning += b.thinking;
    } else if (b.type === 'tool_use') {
      toolCalls.push({
        id: b.id || `toolu_${toolCalls.length}`,
        type: 'function',
        function: {
          name: b.name || '',
          arguments: JSON.stringify(b.input ?? {}),
        },
      });
    }
  }

  const message = { role: 'assistant', content };
  if (reasoning) message.reasoning_content = reasoning;
  if (toolCalls.length > 0) message.tool_calls = toolCalls;

  const stopReason = data?.stop_reason === 'max_tokens' ? 'length' : data?.stop_reason || null;
  return { message, usage: data?.usage || null, finishReason: stopReason };
}
