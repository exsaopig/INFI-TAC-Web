import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  normalizeAiSettings,
  switchProviderProfile,
  getActiveProviderConfig,
  isAiConfigured,
  detectModelCapabilities,
  isLikelyChatModel,
  classifyProviderError,
  consumeOpenAiSseStream,
  callAiChat,
  fetchAvailableModels,
  probeModelThinking,
  probeProviderModelsAndThinking,
  parseTabletopCount,
} from '../src/ai/provider-client.js';
import {
  buildAnthropicPayload,
  consumeAnthropicSseStream,
  parseAnthropicJsonResponse,
} from '../src/ai/anthropic-adapter.js';
import { inferLocalIntent, formatLocalDeterministicAnswer, buildMatchContextPayload } from '../src/harness/orchestrator.js';
import { auditDraftDeterministically } from '../src/harness/red-team-auditor.js';
import { getFactionData, getMeta, getRules, getIts18 } from '../src/data/db.js';
import { getLocale, setLocale, L, t } from '../src/i18n/index.js';
import { parseArmyListInput } from '../src/parsers/list-parser.js';
import { decodeArmyCode } from '../src/parsers/army-code.js';
import { analyzeLieutenants } from '../src/engine/lt-analyzer.js';
import { solveMarkerQuery } from '../src/engine/marker-solver.js';
import { DEMO_COURTESY_O12, DEMO_COURTESY_HASSASSIN } from '../src/ui/render-import.js';
import { APP_AUTHOR, APP_CONTACT_EMAIL } from '../src/version.js';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const CJK_RE = /[\u4e00-\u9fff]/;

function makeReadableStream(chunks) {
  const enc = new TextEncoder();
  let i = 0;
  return new ReadableStream({
    pull(controller) {
      if (i < chunks.length) {
        controller.enqueue(enc.encode(chunks[i++]));
      } else {
        controller.close();
      }
    },
  });
}

test('Brand & attribution metadata matches Valentine + preserved contact email', () => {
  assert.equal(APP_AUTHOR, 'Valentine');
  assert.equal(APP_CONTACT_EMAIL, '1531349142@qq.com');
});

test('Multi-API settings normalization, profile switching & Ollama keyless mode', () => {
  let s = normalizeAiSettings({ provider: 'gemini', apiKey: 'AIzaTest123' });
  assert.equal(s.provider, 'gemini');
  assert.equal(isAiConfigured(s), true);

  s = switchProviderProfile(s, 'anthropic');
  assert.equal(s.provider, 'anthropic');
  assert.equal(isAiConfigured(s), false);
  s.profiles.anthropic.apiKey = 'sk-ant-test';
  s = normalizeAiSettings(s);
  assert.equal(isAiConfigured(s), true);

  // Switch back to Gemini -> original key preserved!
  s = switchProviderProfile(s, 'gemini');
  assert.equal(getActiveProviderConfig(s).apiKey, 'AIzaTest123');

  // Local Ollama works without API key
  s = switchProviderProfile(s, 'ollama');
  assert.equal(isAiConfigured(s), true);
});

test('Per-model capability matrix prevents OpenAI / DeepSeek / Gemini parameter clashes', () => {
  const o4 = detectModelCapabilities('openai', 'o4-mini');
  assert.equal(o4.usesMaxCompletionTokens, true);
  assert.equal(o4.omitTemperature, true);
  assert.equal(o4.supportsDeepSeekThinking, false);

  const gpt41 = detectModelCapabilities('openai', 'gpt-4.1-mini');
  assert.equal(gpt41.usesMaxCompletionTokens, false);
  assert.equal(gpt41.omitTemperature, false);
  assert.equal(gpt41.supportsReasoningEffort, false);

  const dsFlash = detectModelCapabilities('deepseek', 'deepseek-flash');
  assert.equal(dsFlash.supportsDeepSeekThinking, true);
  assert.equal(dsFlash.requiresReasoningContentEcho, true);
  assert.equal(dsFlash.supportsDeepSeekFilesApi, true);
  assert.deepEqual(dsFlash.supportedEfforts, ['none', 'low', 'high', 'max']);

  // DeepSeek Official preset defaults to V4.1 Flash (deepseek-flash) & auto-migrates untouched legacy chat/reasoner pair
  const dsDef = getActiveProviderConfig(normalizeAiSettings({ provider: 'deepseek', apiKey: 'sk-test' }));
  assert.equal(dsDef.fastModel, 'deepseek-flash');
  assert.equal(dsDef.deepModel, 'deepseek-flash');
  const dsMigrated = getActiveProviderConfig(
    normalizeAiSettings({
      provider: 'deepseek',
      apiKey: 'sk-test',
      profiles: { deepseek: { apiKey: 'sk-test', fastModel: 'deepseek-chat', deepModel: 'deepseek-reasoner' } },
    })
  );
  assert.equal(dsMigrated.fastModel, 'deepseek-flash');
  assert.equal(dsMigrated.deepModel, 'deepseek-flash');

  const claude = detectModelCapabilities('anthropic', 'claude-sonnet-4-20250514');
  assert.equal(claude.protocol, 'anthropic');
});

test('Anthropic adapter builds native Messages payload & parses SSE text + tool_use', async () => {
  const payload = buildAnthropicPayload({
    model: 'claude-sonnet-4-20250514',
    messages: [
      { role: 'system', content: 'You are an N5 judge.' },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Read this list' },
          { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } },
        ],
      },
      {
        role: 'assistant',
        content: '',
        tool_calls: [{ id: 'toolu_1', type: 'function', function: { name: 'solve_marker_or_zone', arguments: '{"zone":"fd8"}' } }],
      },
      { role: 'tool', tool_call_id: 'toolu_1', content: '{"ok":true}' },
    ],
    tools: [{ type: 'function', function: { name: 'solve_marker_or_zone', description: 'Solve', parameters: { type: 'object', properties: {} } } }],
  });

  assert.equal(payload.system, 'You are an N5 judge.');
  assert.equal(payload.messages[0].content[1].type, 'image');
  assert.equal(payload.messages[1].content[0].type, 'tool_use');
  assert.equal(payload.messages[2].content[0].type, 'tool_result');
  assert.equal(payload.tools[0].input_schema.type, 'object');

  const sse = makeReadableStream([
    'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Top Call: "}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Moonraker"}}\n\n',
    'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_9","name":"analyze_enemy_lieutenants"}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"target\\":\\"enemy\\"}"}}\n\n',
    'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"tool_use"}}\n\n',
  ]);
  const parsed = await consumeAnthropicSseStream(sse);
  assert.equal(parsed.message.content, 'Top Call: Moonraker');
  assert.equal(parsed.message.tool_calls[0].function.name, 'analyze_enemy_lieutenants');
  assert.equal(parsed.message.tool_calls[0].function.arguments, '{"target":"enemy"}');

  const nonStream = parseAnthropicJsonResponse({
    content: [{ type: 'text', text: 'OK' }],
    stop_reason: 'end_turn',
  });
  assert.equal(nonStream.message.content, 'OK');

  // Anthropic extended thinking budget omits temperature & guarantees max_tokens > budget_tokens
  const thinkPayload = buildAnthropicPayload({
    model: 'claude-sonnet-4-20250514',
    messages: [{ role: 'user', content: 'analyze' }],
    temperature: 0.2,
    maxTokens: 2048,
    thinkingBudget: 3072,
  });
  assert.deepEqual(thinkPayload.thinking, { type: 'enabled', budget_tokens: 3072 });
  assert.equal('temperature' in thinkPayload, false);
  assert.ok(thinkPayload.max_tokens >= 4096);
});

test('1-Click Model & Thinking Prober filters non-chat models, auto-adapts wire params, and detects thinking tiers', async () => {
  assert.equal(isLikelyChatModel('gemini-2.5-flash'), true);
  assert.equal(isLikelyChatModel('text-embedding-3-large'), false);
  assert.equal(isLikelyChatModel('whisper-1'), false);
  assert.equal(isLikelyChatModel('imagen-3.0-generate'), false);

  const origFetch = globalThis.fetch;
  try {
    // 1. Gemini `/models` strips `models/` prefix & filters embeddings/imagen
    globalThis.fetch = async (url) => {
      if (url.endsWith('/models')) {
        return new Response(
          JSON.stringify({
            data: [
              { id: 'models/gemini-2.5-flash' },
              { id: 'models/text-embedding-004' },
              { id: 'models/imagen-3.0' },
              { id: 'models/gemini-2.5-pro' },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'OK', reasoning_content: 'brief' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    };
    const gemSettings = normalizeAiSettings({ provider: 'gemini', apiKey: 'AIzaTest' });
    const probedGem = await probeProviderModelsAndThinking(gemSettings);
    assert.deepEqual(
      probedGem.models.map((m) => m.id),
      ['gemini-2.5-flash', 'gemini-2.5-pro']
    );
    assert.equal(probedGem.probedCaps['gemini-2.5-flash'].thinkingProtocol, 'reasoning_effort');
    assert.ok(probedGem.probedCaps['gemini-2.5-flash'].supportedEfforts.includes('none'));

    // 2. Custom relay: rejects reasoning_effort (400), succeeds on plain call -> probed as 'none' & callAiChat omits reasoning_effort!
    const customCaptured = [];
    globalThis.fetch = async (_url, init) => {
      const body = JSON.parse(init.body);
      customCaptured.push(body);
      if (body.reasoning_effort) {
        return new Response(JSON.stringify({ error: { message: 'Unsupported parameter: reasoning_effort' } }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'OK' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    };
    const customSettings = normalizeAiSettings({
      provider: 'custom',
      apiKey: 'sk-custom',
      baseUrl: 'https://relay.example.com/v1',
      fastModel: 'my-chat-model',
      deepModel: 'my-chat-model',
      reasoningEffort: 'high',
    });
    const probePlain = await probeModelThinking(customSettings, 'my-chat-model');
    assert.equal(probePlain.thinkingProtocol, 'none');
    assert.deepEqual(probePlain.supportedEfforts, []);

    // Persist probedCaps and verify callAiChat omits reasoning_effort cleanly!
    customSettings.profiles.custom.probedCaps = { 'my-chat-model': probePlain };
    customCaptured.length = 0;
    await callAiChat({ settings: customSettings, messages: [{ role: 'user', content: 'hi' }] });
    assert.equal('reasoning_effort' in customCaptured[0], false, 'Probed standard chat model must NOT receive reasoning_effort');

    // 3. Custom relay with fixed built-in reasoning (emits reasoning_content on plain call after rejecting reasoning_effort)
    globalThis.fetch = async (_url, init) => {
      const body = JSON.parse(init.body);
      if (body.reasoning_effort || body.thinking) {
        return new Response(JSON.stringify({ error: { message: 'Unknown parameter' } }), { status: 400 });
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'OK', reasoning_content: 'step 1' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    };
    const probeFixed = await probeModelThinking(customSettings, 'custom-r1');
    assert.equal(probeFixed.thinkingProtocol, 'fixed_reasoning');
    assert.deepEqual(probeFixed.supportedEfforts, []);

    // 4. Anthropic extended thinking probe -> detects 'anthropic_thinking' on Sonnet 4 and 'none' on Haiku 3.5
    globalThis.fetch = async (_url, init) => {
      const body = JSON.parse(init.body);
      if (body.model.includes('haiku') && body.thinking) {
        return new Response(JSON.stringify({ error: { message: 'thinking not supported for haiku' } }), { status: 400 });
      }
      return new Response(
        JSON.stringify({
          content: body.thinking
            ? [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: 'OK' }]
            : [{ type: 'text', text: 'OK' }],
          stop_reason: 'end_turn',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    };
    const antSet = normalizeAiSettings({ provider: 'anthropic', apiKey: 'sk-ant-test' });
    const pSonnet = await probeModelThinking(antSet, 'claude-sonnet-4-20250514');
    assert.equal(pSonnet.thinkingProtocol, 'anthropic_thinking');
    assert.deepEqual(pSonnet.supportedEfforts, ['none', 'low', 'medium', 'high']);
    const pHaiku = await probeModelThinking(antSet, 'claude-3-5-haiku-latest');
    assert.equal(pHaiku.thinkingProtocol, 'none');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('OpenAI SSE parser & callAiChat send exact protocol headers for Anthropic and OpenRouter', async () => {
  const sse = makeReadableStream([
    'data: {"choices":[{"delta":{"reasoning_content":"think","content":"Hello "}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"World"},"finish_reason":"stop"}]}\n\n',
    'data: [DONE]\n\n',
  ]);
  const res = await consumeOpenAiSseStream(sse);
  assert.equal(res.message.content, 'Hello World');
  assert.equal(res.message.reasoning_content, 'think');

  const captured = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    captured.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const isAnthropic = url.includes('anthropic');
    return new Response(
      JSON.stringify(
        isAnthropic
          ? { content: [{ type: 'text', text: 'OK' }], stop_reason: 'end_turn' }
          : { choices: [{ message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }] }
      ),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  };
  try {
    await callAiChat({
      settings: normalizeAiSettings({ provider: 'anthropic', apiKey: 'sk-ant-1' }),
      messages: [{ role: 'user', content: 'ping' }],
    });
    await callAiChat({
      settings: normalizeAiSettings({ provider: 'openrouter', apiKey: 'sk-or-1' }),
      messages: [{ role: 'user', content: 'ping' }],
    });
    await callAiChat({
      settings: normalizeAiSettings({ provider: 'openai', apiKey: 'sk-1', fastModel: 'o4-mini', deepModel: 'o4-mini' }),
      messages: [{ role: 'user', content: 'ping' }],
    });
  } finally {
    globalThis.fetch = origFetch;
  }

  assert.equal(captured[0].headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(captured[0].headers['x-api-key'], 'sk-ant-1');
  assert.equal(captured[1].headers['X-Title'], 'INFI-TAC N5.3');
  assert.equal('thinking' in captured[1].body, false);
  assert.equal('max_completion_tokens' in captured[2].body, true);
  assert.equal('temperature' in captured[2].body, false);

  assert.match(classifyProviderError({ status: 401, providerName: 'OpenAI' }), /401 Unauthorized/);
  assert.match(classifyProviderError({ isNetworkError: true, providerName: 'Ollama' }), /CORS/i);
});

test('English tabletop colloquial NLU & marker count parser work cleanly offline', () => {
  assert.equal(parseTabletopCount('4 camo markers at 12-16 inches mim -3 S2'), 4);
  assert.equal(parseTabletopCount('a pair of camo markers in FD+8'), 2);
  assert.equal(parseTabletopCount('cluster of 3 markers'), 3);

  const q1 = inferLocalIntent('4 camo markers at 12-16 inches mim -3');
  assert.equal(q1.tool, 'solve_marker_or_zone');
  assert.equal(q1.args.zone, 'fd4');
  assert.equal(q1.args.mimetism, -3);
  assert.equal(q1.args.clusterCount, 4);

  const q2 = inferLocalIntent('Who is the enemy Lieutenant?');
  assert.equal(q2.tool, 'analyze_enemy_lieutenants');
  assert.equal(q2.args.target, 'enemy');

  const q3 = inferLocalIntent('Self audit my list for Lt tells');
  assert.equal(q3.tool, 'analyze_enemy_lieutenants');
  assert.equal(q3.args.target, 'my_self_audit');

  const q4 = inferLocalIntent('Revealed a Fiday');
  assert.equal(q4.tool, 'record_enemy_reveal');
  assert.match(q4.args.unitQuery, /fiday/i);

  const q5 = inferLocalIntent('He has 13 main orders and 2 Lt orders');
  assert.equal(q5.tool, 'set_enemy_table_orders');
  assert.equal(q5.args.ltOrders, 2);

  const q6 = inferLocalIntent('N5.3 Discover range band rules');
  assert.equal(q6.tool, 'search_n5_rules_and_its18');
});

test('English Red-Team Layer-1 deterministic audit catches N5.3 traps & jargon leaks', async () => {
  const oss = await getFactionData(703); // Operations Subsection
  const badDraft =
    'This S1 Shock Mine marker is in <ENEMY_COURTESY_LIST> fd8. ' +
    'Seeing 0 Lt orders means the Lt is in Camo. Also consider 2x Dart and Proxy Mk.2.';
  const audit = auditDraftDeterministically({
    draftText: badDraft,
    userText: 'Going first, 2 camo markers',
    enemyFactionData: oss,
    matchState: { enemyList: { entries: [] }, enemyRevealed: [] },
    budget: { turnObservationMode: 'going_first_blind' },
  });
  assert.ok(audit.hardErrors.some((e) => /S2/i.test(e)), 'Must catch S1 mine marker myth');
  assert.ok(audit.hardErrors.some((e) => /Strategos/i.test(e)), 'Must catch 0 Lt order = Camo Lt myth');
  assert.ok(audit.hardErrors.some((e) => /AVA 1/i.test(e)), 'Must catch AVA 1 duplicate');
  assert.ok(audit.hardErrors.some((e) => /Proxy Mk\.2/i.test(e)), 'Must catch lone G:Jumper');
  assert.ok(audit.hardErrors.some((e) => /jargon/i.test(e)), 'Must catch internal XML/enum leak');
});

test('Bilingual switcher defaults to English (en), switches cleanly to Simplified Chinese (zh), and restores pure English', async () => {
  assert.equal(getLocale(), 'en', 'Default locale must be English');
  assert.equal(t('nav.settings'), 'Settings');
  assert.equal(L('Import', '导入'), 'Import');

  setLocale('zh');
  assert.equal(getLocale(), 'zh');
  assert.equal(t('nav.settings'), '设置');
  assert.equal(L('Import', '导入'), '导入');

  const rulesZh = await getRules('zh');
  const itsZh = await getIts18('zh');
  assert.ok(rulesZh.entries.length >= 19, 'Chinese rules dataset must load cleanly');
  assert.equal(itsZh.missions.length, 20, 'Chinese ITS18 dataset must have 20 missions');
  assert.equal(CJK_RE.test(JSON.stringify(rulesZh)), true);

  const zhCtx = await buildMatchContextPayload({ enemyList: null, myList: null, enemyRevealed: [] });
  assert.ok(zhCtx.systemContent.includes('Simplified Chinese'), 'zh locale must instruct AI to reply in Chinese');

  // Restore default English locale for subsequent tests
  setLocale('en');
  assert.equal(getLocale(), 'en');
  const enCtx = await buildMatchContextPayload({ enemyList: null, myList: null, enemyRevealed: [] });
  assert.equal(CJK_RE.test(enCtx.systemContent), false, 'English mode system prompt must have zero CJK characters');
});

test('Zero-CJK leak in English defaults & zero Android/China-mirror coupling across Global Web assets and engine outputs', async () => {
  setLocale('en');
  const rules = await getRules('en');
  const its18 = await getIts18('en');
  assert.equal(CJK_RE.test(JSON.stringify(rules)), false, 'rules_n5.en.json must be 100% English');
  assert.equal(CJK_RE.test(JSON.stringify(its18)), false, 'its18_missions.en.json must be 100% English');
  assert.equal(its18.missions.length, 20);

  const strictEnglishFiles = [
    'index.html',
    'manifest.webmanifest',
    'sw.js',
    'README.md',
    'src/version.js',
    'src/ai/providers.js',
    'src/ai/anthropic-adapter.js',
    'src/ai/provider-client.js',
    'src/i18n/en.js',
    'src/engine/match-state.js',
    'src/engine/lt-analyzer.js',
    'src/harness/red-team-auditor.js',
    'src/ui/markdown.js',
  ];

  const allGlobalFiles = [
    ...strictEnglishFiles,
    'src/main.js',
    'src/i18n/index.js',
    'src/i18n/zh.js',
    'src/harness/orchestrator.js',
    'src/ui/onboarding.js',
    'src/ui/render-import.js',
    'src/ui/render-intel.js',
    'src/ui/render-query.js',
    'src/ui/render-rules.js',
    'src/ui/render-settings.js',
  ];

  for (const rel of strictEnglishFiles) {
    const content = await readFile(join(ROOT, rel), 'utf-8');
    assert.equal(CJK_RE.test(content), false, `Stray Chinese character found in ${rel}`);
  }
  for (const rel of allGlobalFiles) {
    const content = await readFile(join(ROOT, rel), 'utf-8');
    assert.equal(/AndroidOcr|AndroidUpdater|gh-proxy\.com|ghfast\.top|appassets\.androidplatform\.net/.test(content), false, `Domestic/Android coupling leaked in ${rel}`);
  }

  // Verify live deterministic outputs contain 0 CJK characters
  const parsed = await parseArmyListInput(
    'O-12\n300 PTS\nGROUP 1\nEPSILON UNIT / MI\nMOV CC BS PH WIP ARM BTS VITA S\n4-4 16 13 11 13 3 3 1 2\nBS Weapons: MULTI Sniper Rifle, Nanopulser',
    { sourceType: 'test' }
  );
  const o12 = await getFactionData(1001);
  const ltRes = analyzeLieutenants(parsed, o12, [], { simulateCourtesy: true });
  const markerRes = solveMarkerQuery({
    enemyFactionData: o12,
    enemyList: parsed,
    zone: 'fd8',
    markerType: 'camo',
    silhouette: 2,
    clusterCount: 3,
  });
  assert.equal(CJK_RE.test(JSON.stringify(ltRes)), false, 'Lieutenant analysis output must be 100% English');
  assert.equal(CJK_RE.test(JSON.stringify(markerRes)), false, 'Marker solver output must be 100% English');
  assert.equal(CJK_RE.test(formatLocalDeterministicAnswer('solve_marker_or_zone', markerRes)), false);
  assert.equal(CJK_RE.test(formatLocalDeterministicAnswer('analyze_enemy_lieutenants', ltRes)), false);
});

test('P0/P1 launch hygiene: authentic N5.3 demos, true Self-Audit Courtesy stripping, 45 playable armies (no 901 ghost), PNG OG card & Morita LICENSE', async () => {
  // 1. Both built-in demos must match 100% via exact stat_fingerprint (zero stat_near, zero illegal units)
  for (const [label, txt, expectedFaction, expectedVisCount] of [
    ['O-12', DEMO_COURTESY_O12, 1001, 12],
    ['Hassassin', DEMO_COURTESY_HASSASSIN, 402, 10],
  ]) {
    const parsed = await parseArmyListInput(txt, { sourceType: 'pdf_demo' });
    assert.equal(parsed.factionId, expectedFaction, `${label} demo must detect faction ${expectedFaction}`);
    const nonComp = parsed.entries.filter((e) => !e.isPeripheralCompanion);
    assert.equal(nonComp.length, expectedVisCount, `${label} demo visible trooper count`);
    assert.ok(
      nonComp.every((e) => e.matched && e.matchMethod === 'stat_fingerprint'),
      `${label} demo must match every trooper via exact stat_fingerprint`
    );
    const fdata = await getFactionData(expectedFaction);
    const lt = analyzeLieutenants(parsed, fdata, [], { simulateCourtesy: true });
    assert.equal(lt.budget.turnObservationMode, 'going_first_blind', `${label} demo must start T1 blind`);
    assert.equal(lt.budget.orderGapSource, 'none', `${label} demo must not leak hidden orders in header`);
  }
  assert.equal(/NAFFAT/i.test(DEMO_COURTESY_HASSASSIN), false, 'Hassassin demo must never include illegal NAFFATUN');

  // 2. Self-Audit strips Camo / HD / Combat Jump / Deployment-Phase Combat Jump & masks exact PTS/SWC
  const yjFull = await parseArmyListInput(
    [
      'Yu Jing',
      '300 PTS',
      'GROUP 1',
      'DAOYING Hacking Device, Lieutenant (29 PT / 0.5 SWC)',
      'HAC TAO Heavy Machine Gun (67 PT / 1.5 SWC)',
      'TIGER SOLDIERS Spitfire (33 PT / 1.5 SWC)',
      'ZHANSI Combi Rifle (11 PT / 0 SWC)',
      'ZHANSI Combi Rifle (11 PT / 0 SWC)',
      'ZHANSI Combi Rifle, Paramedic (13 PT / 0 SWC)',
    ].join('\n'),
    { sourceType: 'text' }
  );
  const f201 = await getFactionData(201);
  const yjAudit = analyzeLieutenants(yjFull, f201, [], { simulateCourtesy: true, stripPrivateUnits: true });
  assert.equal(yjAudit.simulatedCourtesyMeta.strippedCount, 3, 'Must strip Camo Daoying, HD Hac Tao, and Combat Jump Tiger');
  assert.equal(yjAudit.budget.visibleCount, 3, 'Only 3 Zhansi remain visible on simulated Courtesy List');
  assert.equal(yjAudit.budget.orderGapTotal, 1, 'Only on-table Camo Daoying adds T1 order gap (HD Hac Tao & AD Tiger are off-table)');
  assert.ok(!yjAudit.visibleCandidates.some((c) => /DĀOYĪNG|DAOYING/i.test(c.unitName)), 'Camo Daoying must not appear as visible Lt');
  assert.ok(yjAudit.hiddenCandidates.some((c) => /DĀOYĪNG|DAOYING/i.test(c.unitName)), 'Camo Daoying must appear in hidden Lt candidates');

  const alephCode =
    'gr0FYWxlcGgXQUxFUEgtLUFsbCBHaGlsbGllZCBVUCGBLAIBAQAJAIJLAQMAAACCSwEDAAAAh5YBAgAAADsBBgAAAIJaAQMAAACHcgECAAAAg7YBAgAAAISWAQQAAACCUQEBAAACAQAGAIJjAYhhAAAAh0ABBAAAAIJRAQEAAACCUwEBAAAAglMBAQAAAIJTAQEAAA%3D%3D';
  const alephFull = await decodeArmyCode(alephCode);
  assert.equal(alephFull.listType, 'full', 'Decoded Army Code must always be treated as a full roster');
  const f701 = await getFactionData(701);
  const alephAudit = analyzeLieutenants(alephFull, f701, [], { simulateCourtesy: true, stripPrivateUnits: true });
  assert.equal(alephAudit.simulatedCourtesyMeta.strippedCount, 10, 'ALEPH Self-Audit must strip all 10 Camo/HD/AD/Netrod units');
  assert.equal(alephAudit.budget.visibleCount, 5);
  assert.equal(alephAudit.budget.orderGapTotal, 6, '3 Netrods + Nagas + Agema + Yaksha generate T1 orders; 2 HD Dasyus + Shadowcrow + K2 start off-table');

  // 3. No ghost faction 901 in meta.json or fp_index.json
  const meta = await getMeta();
  assert.equal(meta.factions.length, 45, 'Must list exactly 45 playable armies (excluding empty 901 Non-Aligned Armies)');
  assert.ok(!meta.factions.some((f) => f.id === 901), 'Ghost faction 901 must be excluded from meta.json');
  const fpRaw = JSON.parse(await readFile(join(ROOT, 'data/fp_index.json'), 'utf-8'));
  assert.ok(!Object.values(fpRaw).some((arr) => arr.includes(901)), 'Ghost faction 901 must be excluded from fp_index.json');

  // 4. LICENSE, PNG OG card, and default Marker Solver tab
  const licenseTxt = await readFile(join(ROOT, 'LICENSE'), 'utf-8');
  assert.equal(CJK_RE.test(licenseTxt), false, 'LICENSE must have zero CJK characters');
  assert.match(licenseTxt, /Morita/);
  const ogPng = await readFile(join(ROOT, 'icons/og-card.png'));
  assert.equal(ogPng.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(ogPng.readUInt32BE(16), 1200);
  assert.equal(ogPng.readUInt32BE(20), 630);
  const indexHtml = await readFile(join(ROOT, 'index.html'), 'utf-8');
  assert.match(indexHtml, /og:image" content="https:\/\/infitac\.pages\.dev\/icons\/og-card\.png"/);
  assert.match(indexHtml, /twitter:image" content="https:\/\/infitac\.pages\.dev\/icons\/og-card\.png"/);
  const mainJs = await readFile(join(ROOT, 'src/main.js'), 'utf-8');
  assert.match(mainJs, /querySubTab:\s*'filter'/);
});
