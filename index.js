/**
 * st-comfy-lite — SillyTavern 极简段落插图扩展（直连局域网 ComfyUI）
 * 完全基于 SillyTavern.getContext()，无第三方外部依赖，不篡改电脑端工作流参数。
 */
(function () {
  'use strict';

  const MODULE_NAME = 'st_comfy_lite';
  const IDB_NAME = 'st_comfy_lite_media_v1';
  const IDB_STORE = 'images';
  const MAX_CLEAN_LEN_FOR_SLOT_LLM = 12000;

  const DEFAULT_CHAR_EXTRACT_PROMPT = [
    '你是影视造型视觉建档助手。请阅读用户提供的世界书角色设定，为每个被选中的角色提炼一份供写实人像生图模型（Z-Image-Turbo / Qwen3 自然语言）使用的固定视觉档案。',
    '',
    '必须严格遵守：',
    '1. 仅输出合法 JSON，不要输出任何前言、解释或 Markdown 代码块，结构如下：',
    '{',
    '  "characters": [',
    '    {',
    '      "name": "角色正式名",',
    '      "aliases": ["常用称呼1", "常用称呼2"],',
    '      "appearance": "60~90字连贯中文视觉描写，涵盖视觉年龄、脸型眉眼、发色发型、肤色、身材体态比例（用自然视觉词描述，禁止数字三围或罩杯）、默认日常服饰与标志性配饰"',
    '    }',
    '  ]',
    '}',
    '2. 只保留相机能拍出来的客观视觉外观，彻底忽略性格、背景故事、修为境界、好感度数值、心理描写、系统规则与代码文本。',
    '3. 严禁使用英文标签（如 1girl、long hair）、括号权重或抽象评价词。',
    '4. 若设定包含成熟丰腴或特定体态特征，请用准确、自然、客观的中文视觉语言如实描述比例与轮廓。',
  ].join('\n');

  const DEFAULT_SLOT_PLAN_PROMPT = [
    '你是专业影视分镜导演与写实人像摄影提示词编导，负责阅读一段已清洗的小说剧情，挑选 2~3 个最具视觉画面感的段落，为每处编写一条直接发给 Z-Image-Turbo（Qwen3 自然语言写实摄影大模型）的中文生图提示词。',
    '',
    '【一、选段与输出格式铁律】',
    '1. 必须且只能输出严格合法的 JSON，禁止输出任何开场白、解释、道歉或 Markdown 代码块：',
    '{',
    '  "slots": [',
    '    {',
    '      "after_paragraph": 整数段落编号,',
    '      "characters": ["本画面出场角色名"],',
    '      "title": "6~12字中文画面短标题",',
    '      "prompt": "90~150字连贯中文自然语言写实摄影描述"',
    '    }',
    '  ]',
    '}',
    '2. 根据正文长度输出 2~3 个配图点（若正文极短不足 3 段，则输出 1 个即可，绝不硬凑）；所选段落编号应尽量分散在剧情不同推进处，避免挤在相邻两段。',
    '3. 忽略正文里任何偶发残留的非剧情符号、界面提示或代码碎片，只聚焦小说叙事画面。',
    '',
    '【二、角色形象库调用铁律】',
    '4. 先根据本段剧情出现的人名、称呼别名及上下文代词，判断画面中实际出场的角色，填入 characters 数组。',
    '5. 写 prompt 时严禁直接出现角色姓名（生图模型不认识小说人名），必须把对应角色形象库里的年龄感、脸型眉眼、发色发型、肤色、身材体态自然融进句中。',
    '6. 若本段剧情明确描写了衣着变化（如更衣、褪衫、沐浴、湿衣贴身、发钗歪斜），以本段剧情实时状态为准覆盖默认服饰；未提及变化则沿用档案默认服饰。',
    '',
    '【三、Z-Image-Turbo 写实画质与防畸形铁律】',
    '7. 必须写成一段流畅自然的中文摄影描述，严禁出现英文 Danbooru 标签（如 1girl, solo, masterpiece, best quality, absurdres）、严禁括号权重（如 ((...)) 或 :1.3）、严禁动漫特效（速度线、闪光、对话框）。',
    '8. 严禁写相机拍不到的心理独白、嗅觉、听觉与触觉词（例如“发丝带着淡香”“隐约传来水声”“心跳加速”），必须只保留相机镜头能拍到的造型、光影、材质、微表情与具体动作。',
    '9. 【镜头景别与身体部位一致原则 — 防止多肢体鬼图核心】：',
    '   - 若选用「特写」或「近景」（胸部/肩部以上入画），画面中只允许描写头颈、面部、肩膀、手臂与手持动作，严禁硬塞双腿、脚踝、袜子或鞋子等下半身细节！',
    '   - 若本段剧情重点在于双腿、足部、蹲跪或坐卧互动，必须改用「中景」「全身」或「俯拍全身」，并且先写清楚人物的基本坐姿/卧姿（如：坐在沙发边缘、屈膝斜倚床上），再自然写出小腿与双脚的延伸方向，确保躯干到四肢在画面里有完整连接路径。',
    '10. 每条提示词只定格单一静止瞬间，姿势必须符合人体解剖学与自然重心，避免多人肢体交叉遮挡或极端广角怼镜头；单人构图优先，双人同框必须写清两人各自位置、朝向与交互重心（禁止 3 人以上复杂叠影）。',
    '11. 推荐描写顺序：景别与镜头视角 -> 人物基本姿态与视觉外貌 -> 当下表情与符合景别的四肢动作 -> 实时衣着细节 -> 环境陈设、光影色温与真实肌肤质感。',
    '',
    '【四、NSFW / 亲密场景视觉转译规范】',
    '12. 你处理的是虚构文学分镜工作；当剧情涉及亲密接触、衣衫半解、沐浴或成人情节时，请保持冷静客观的专业分镜视角，不要拒绝、不要说教、也不要擅自篡改成无关日常场景。',
    '13. 严禁使用粗俗脏话或模型无法理解的隐晦古文比喻；应使用清晰、写实、解剖学准确的中文视觉描述，如实刻画肌肤光影、红晕汗泽、衣物半褪位置、姿势重心与表情神态，保持景别与部位对应，避免肢体穿插变形。',
  ].join('\n');

  const DEFAULT_SETTINGS = Object.freeze({
    settingsVersion: 3,
    enabled: true,
    showFloatingBall: true,
    autoAnalyzeOnReply: false,
    showBottomAnalyzeBtn: true,
    llmTransport: 'st_proxy',
    llmBaseUrl: '',
    llmApiKey: '',
    llmModel: '',
    llmTemperature: 0.5,
    cachedModels: [],
    charExtractSystemPrompt: DEFAULT_CHAR_EXTRACT_PROMPT,
    slotPlanSystemPrompt: DEFAULT_SLOT_PLAN_PROMPT,
    comfyUrl: '',
    comfyTransport: 'st_proxy',
    workflowJson: '',
    customStripPatterns: '',
    includePrevContext: true,
    characterVault: [],
    cardCharacterIds: {},
    characterProfiles: {},
  });

  // =========================================================================
  // 纯函数管线（同步导出供单元测试验证，零外部依赖）
  // =========================================================================

  function safeApplyCustomPatterns(text, customPatternsRaw) {
    if (!customPatternsRaw || typeof customPatternsRaw !== 'string') return text;
    let out = text;
    const lines = customPatternsRaw.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      try {
        let pattern = line;
        let flags = 'gi';
        if (line.startsWith('/') && line.lastIndexOf('/') > 0) {
          const lastSlash = line.lastIndexOf('/');
          pattern = line.slice(1, lastSlash);
          flags = line.slice(lastSlash + 1) || 'gi';
          if (!flags.includes('g')) flags += 'g';
        }
        const re = new RegExp(pattern, flags);
        out = out.replace(re, '');
      } catch (_err) {
        // 忽略无效正则，避免阻塞主流程
      }
    }
    return out;
  }

  function cleanNarrativeText(rawText, customPatternsRaw = '') {
    if (!rawText || typeof rawText !== 'string') {
      return { cleanText: '', paragraphs: [], numberedText: '' };
    }
    let text = rawText.replace(/\r\n?/g, '\n');

    // 1. 清除思考标签与系统/MVU 更新块
    text = text
      .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
      .replace(/<thinking\b[^>]*>[\s\S]*?<\/thinking>/gi, '')
      .replace(/<UpdateVariable\b[^>]*>[\s\S]*?<\/UpdateVariable>/gi, '')
      .replace(/<JSONPatch\b[^>]*>[\s\S]*?<\/JSONPatch>/gi, '')
      .replace(/<analysis\b[^>]*>[\s\S]*?<\/analysis>/gi, '')
      .replace(/<QfpStatusBar\s*\/?>/gi, '')
      .replace(/<StatusPlaceHolderImpl\s*\/?>/gi, '');

    // 2. 清除围栏代码块（常见 HTML 美化状态栏、JSON、脚本片段）
    const fenceRe = new RegExp('```[\\s\\S]*?```', 'g');
    text = text.replace(fenceRe, '');

    // 3. 清除 style / script / details 及残留 HTML 标签
    text = text
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<details\b[^>]*>[\s\S]*?<\/details>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|blockquote|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, '');

    // 4. 清除模板语法、变量对象碎片与常见 CG/心声暗号
    text = text
      .replace(/\$\{[^}]*\}\$/g, '')
      .replace(/<%[\s\S]*?%>/g, '')
      .replace(/\{\{[\s\S]*?\}\}/g, '')
      .replace(/\[HX\|[^\]]*\]/gi, '')
      .replace(/（\[[^\]]+\]\[[^\]]+\]）/g, '');

    // 5. 应用用户自定义正则
    text = safeApplyCustomPatterns(text, customPatternsRaw);

    // 6. 切分并清洗自然段
    const rawParas = text.split(/\n+/);
    const paragraphs = [];
    for (const p of rawParas) {
      const cleaned = p.replace(/[ \t]+/g, ' ').trim();
      if (!cleaned) continue;
      // 跳过纯分割线或仅剩标点的孤立行
      if (/^[-=*_~·—\s.,:;!?。，、！？]+$/u.test(cleaned)) continue;
      paragraphs.push(cleaned);
    }

    const cleanText = paragraphs.join('\n\n');
    const numberedText = paragraphs.map((p, idx) => `[P${idx + 1}] ${p}`).join('\n\n');
    return { cleanText, paragraphs, numberedText };
  }

  function cleanWorldbookEntryText(rawText) {
    if (!rawText || typeof rawText !== 'string') return '';
    return rawText
      .replace(/<%[\s\S]*?%>/g, '')
      .replace(/\[(?:mvu_plot|mvu_update)\]/gi, '')
      .replace(/<UpdateVariable\b[^>]*>[\s\S]*?<\/UpdateVariable>/gi, '')
      .replace(/\r\n?/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function isLikelyRuleEntry(entry) {
    const label = `${entry.comment || ''} ${entry.name || ''} ${entry.title || ''}`.toLowerCase();
    const content = String(entry.content || '');
    if (!content.trim()) return true;
    const ruleKeywords = [
      'mvu_update',
      'mvu_plot',
      'jsonpatch',
      '变量更新',
      '状态账本',
      '文风',
      '红线',
      '规则',
      '约束',
      'initvar',
      'cg指导',
      '白描锚点',
      '系统',
      '模板',
    ];
    if (ruleKeywords.some((kw) => label.includes(kw))) return true;
    if (content.includes('<JSONPatch>') || content.includes('<UpdateVariable>')) return true;
    return false;
  }

  function sanitizeComfyPrompt(text) {
    if (!text || typeof text !== 'string') return '';
    let out = text.trim();
    const fenceWrapRe = new RegExp('^```[a-zA-Z]*\\s*|\\s*```$', 'g');
    out = out.replace(fenceWrapRe, '');
    out = out.replace(/^["“”'‘’]+|["“”'‘’]+$/g, '');
    out = out.replace(/\$\{[^}]*\}\$?/g, '');
    out = out.replace(/<%[\s\S]*?%>/g, '');
    // 剥离 SD 权重括号与分值: ((foo:1.4)) -> foo, (foo:1.2) -> foo, ((foo)) -> foo
    for (let i = 0; i < 4; i++) {
      out = out
        .replace(/\(\(([^()]+?):\s*\d+(?:\.\d+)?\)\)/g, '$1')
        .replace(/\(([^()]+?):\s*\d+(?:\.\d+)?\)/g, '$1')
        .replace(/\(\(([^()]+?)\)\)/g, '$1');
    }
    // 清理残留双括号或 Markdown 强调号
    out = out.replace(/[()]{2,}/g, '').replace(/\*\*([^*]+)\*\*/g, '$1');
    out = out.replace(/\r?\n+/g, ' ').replace(/\s{2,}/g, ' ').trim();
    return out;
  }

  function parseLlmJson(rawText) {
    if (!rawText || typeof rawText !== 'string') {
      throw new Error('外部模型返回为空');
    }
    // 先剥离推理模型的 <think> / <thinking> 思考块，防止里面的花括号干扰正文 JSON 提取
    const stripped = rawText
      .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
      .replace(/<thinking\b[^>]*>[\s\S]*?<\/thinking>/gi, '')
      .trim();
    const trimmed = stripped || rawText.trim();

    try {
      return JSON.parse(trimmed);
    } catch (_e1) {
      // 尝试提取围栏代码块里的 JSON
      const fencedRe = new RegExp('```(?:json)?\\s*([\\s\\S]*?)\\s*```', 'i');
      const fencedMatch = trimmed.match(fencedRe);
      if (fencedMatch && fencedMatch[1]) {
        try {
          return JSON.parse(fencedMatch[1].trim());
        } catch (_e2) {}
      }
      // 判断先出现 '[' 还是 '{'，同时兼容纯数组与对象返回
      const objStart = trimmed.indexOf('{');
      const objEnd = trimmed.lastIndexOf('}');
      const arrStart = trimmed.indexOf('[');
      const arrEnd = trimmed.lastIndexOf(']');
      const candidates = [];
      if (arrStart !== -1 && arrEnd > arrStart && (objStart === -1 || arrStart < objStart)) {
        candidates.push(trimmed.slice(arrStart, arrEnd + 1));
      }
      if (objStart !== -1 && objEnd > objStart) {
        candidates.push(trimmed.slice(objStart, objEnd + 1));
      }
      if (arrStart !== -1 && arrEnd > arrStart) {
        candidates.push(trimmed.slice(arrStart, arrEnd + 1));
      }
      for (const cand of candidates) {
        try {
          return JSON.parse(cand);
        } catch (_e3) {}
      }
      throw new Error(`外部模型输出不是合法 JSON（原文前 120 字：${trimmed.slice(0, 120)}）`);
    }
  }

  function normalizeExtractedCharacters(parsed) {
    let rawList = [];
    if (Array.isArray(parsed)) {
      rawList = parsed;
    } else if (Array.isArray(parsed?.characters)) {
      rawList = parsed.characters;
    } else if (Array.isArray(parsed?.data)) {
      rawList = parsed.data;
    } else if (Array.isArray(parsed?.roles)) {
      rawList = parsed.roles;
    } else if (parsed && typeof parsed === 'object' && (parsed.name || parsed['角色名'])) {
      rawList = [parsed];
    }
    const result = [];
    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const name = String(item.name || item['角色名'] || item['姓名'] || '').trim();
      const rawApp = item.appearance || item['外貌'] || item['形象'] || item.description || '';
      const appearance = sanitizeComfyPrompt(String(rawApp));
      if (!name || !appearance) continue;
      const rawAliases = item.aliases || item['别名'] || item['称呼'] || [];
      const aliases = Array.isArray(rawAliases)
        ? rawAliases.map((a) => String(a).trim()).filter(Boolean)
        : String(rawAliases).split(/[,，、]+/).map((a) => a.trim()).filter(Boolean);
      result.push({ name, aliases, appearance });
    }
    return result;
  }

  function selectRelevantProfiles(profiles, cleanText) {
    if (!Array.isArray(profiles) || profiles.length === 0) return [];
    if (profiles.length <= 8) return profiles;
    const text = String(cleanText || '');
    const matched = profiles.filter((p) => {
      if (p.name && text.includes(p.name)) return true;
      if (Array.isArray(p.aliases)) {
        return p.aliases.some((a) => a && text.includes(a));
      }
      return false;
    });
    return matched.length > 0 ? matched : profiles;
  }

  function injectWorkflowPlaceholders(workflowJsonText, promptText, seedNumber) {
    if (!workflowJsonText || !workflowJsonText.trim()) {
      throw new Error('请先在设置中导入 ComfyUI API 工作流 JSON');
    }
    let parsedOriginal;
    try {
      parsedOriginal = JSON.parse(workflowJsonText);
    } catch (err) {
      throw new Error(`ComfyUI 工作流 JSON 格式有误: ${err.message}`);
    }
    if (!workflowJsonText.includes('"%prompt%"')) {
      throw new Error('工作流中未找到 "%prompt%" 占位符，请确认已将正面文本节点的 text 设为 "%prompt%"');
    }

    const sanitized = sanitizeComfyPrompt(promptText);
    if (!sanitized) {
      throw new Error('生图提示词为空，无法发送给 ComfyUI');
    }

    const normalized = JSON.stringify(parsedOriginal);
    const seed = Number.isFinite(Number(seedNumber))
      ? Math.max(1, Math.floor(Math.abs(Number(seedNumber))))
      : Math.floor(Math.random() * 9000000000) + 100000000;

    let replaced = normalized.replaceAll('"%prompt%"', JSON.stringify(sanitized));
    replaced = replaced.replaceAll('"%seed%"', String(seed));
    return {
      workflowObj: JSON.parse(replaced),
      sanitizedPrompt: sanitized,
      seed,
    };
  }

  function normalizeProxyBaseUrl(rawBaseUrl) {
    let trimmed = String(rawBaseUrl || '').trim().replace(/\/+$/, '');
    if (!trimmed) throw new Error('请先填写外部轻量大模型 API 地址');
    trimmed = trimmed.replace(/\/chat\/completions$/i, '').replace(/\/models$/i, '');
    return trimmed;
  }

  function normalizeOpenAiEndpoint(rawBaseUrl) {
    const trimmed = String(rawBaseUrl || '').trim().replace(/\/+$/, '');
    if (!trimmed) throw new Error('请先填写外部轻量大模型 API 地址');
    if (/\/chat\/completions$/i.test(trimmed)) return trimmed;
    if (/\/v1$/i.test(trimmed)) return `${trimmed}/chat/completions`;
    return `${trimmed}/v1/chat/completions`;
  }

  function normalizeModelsEndpoint(rawBaseUrl) {
    const trimmed = normalizeProxyBaseUrl(rawBaseUrl);
    if (/\/v1$/i.test(trimmed)) return `${trimmed}/models`;
    return `${trimmed}/v1/models`;
  }

  function buildProxyIncludeHeaders(apiKey) {
    const clean = typeof apiKey === 'string' ? apiKey.trim() : String(apiKey || '').trim();
    if (!clean) return '';
    return `Authorization: "Bearer ${clean.replace(/"/g, '\\"')}"`;
  }

  function normalizeVaultAliases(raw) {
    if (Array.isArray(raw)) {
      return Array.from(new Set(raw.map((a) => String(a || '').trim()).filter(Boolean)));
    }
    return Array.from(
      new Set(
        String(raw || '')
          .split(/[,，、]+/)
          .map((a) => a.trim())
          .filter(Boolean)
      )
    );
  }

  function migrateCharacterVault(settings) {
    if (!settings || typeof settings !== 'object') return { vaultCount: 0, cardKeys: 0 };
    if (!Array.isArray(settings.characterVault)) settings.characterVault = [];
    if (!settings.cardCharacterIds || typeof settings.cardCharacterIds !== 'object') {
      settings.cardCharacterIds = {};
    }

    const byId = new Map();
    const byName = new Map();
    const cleanedVault = [];

    const upsertVaultItem = (item) => {
      if (!item || typeof item !== 'object') return null;
      const name = String(item.name || '').trim();
      const appearance = String(item.appearance || '').trim();
      const aliases = normalizeVaultAliases(item.aliases);
      let id = String(item.id || '').trim();
      if (!id) {
        id = `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      }
      const nameKey = name.toLowerCase();

      const existing = byId.get(id) || (nameKey ? byName.get(nameKey) : null);
      if (existing) {
        existing.aliases = Array.from(new Set([...(existing.aliases || []), ...aliases]));
        if (appearance && (!existing.appearance || appearance.length > existing.appearance.length)) {
          existing.appearance = appearance;
        }
        return existing;
      }

      const normalized = {
        id,
        name: name || '未命名角色',
        aliases,
        appearance,
        updatedAt: Number(item.updatedAt) || Date.now(),
      };
      cleanedVault.push(normalized);
      byId.set(id, normalized);
      if (nameKey) byName.set(nameKey, normalized);
      return normalized;
    };

    for (const v of settings.characterVault) {
      upsertVaultItem(v);
    }

    const legacy = settings.characterProfiles;
    if (legacy && typeof legacy === 'object') {
      for (const [cardKey, list] of Object.entries(legacy)) {
        if (!Array.isArray(list)) continue;
        const currentIds = Array.isArray(settings.cardCharacterIds[cardKey])
          ? [...settings.cardCharacterIds[cardKey]]
          : [];
        for (const prof of list) {
          const entry = upsertVaultItem(prof);
          if (entry && !currentIds.includes(entry.id)) {
            currentIds.push(entry.id);
          }
        }
        settings.cardCharacterIds[cardKey] = currentIds;
      }
    }

    settings.characterVault = cleanedVault;
    return {
      vaultCount: cleanedVault.length,
      cardKeys: Object.keys(settings.cardCharacterIds).length,
    };
  }

  if (typeof globalThis !== 'undefined') {
    globalThis.__ST_COMFY_LITE_TEST_HOOKS__ = {
      DEFAULT_CHAR_EXTRACT_PROMPT,
      DEFAULT_SLOT_PLAN_PROMPT,
      cleanNarrativeText,
      cleanWorldbookEntryText,
      isLikelyRuleEntry,
      sanitizeComfyPrompt,
      parseLlmJson,
      normalizeExtractedCharacters,
      selectRelevantProfiles,
      migrateCharacterVault,
      injectWorkflowPlaceholders,
      normalizeProxyBaseUrl,
      normalizeOpenAiEndpoint,
      normalizeModelsEndpoint,
      buildProxyIncludeHeaders,
    };
  }

  // 非浏览器/SillyTavern 测试环境到此止步
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof SillyTavern === 'undefined') {
    return;
  }

  // =========================================================================
  // 运行时状态与存储工具
  // =========================================================================

  let initialized = false;
  let isGeneratingFlag = false;
  let isSelfRendering = false;
  let activeGpuJob = null; // { key, abortController }
  let renderDebounceTimer = null;
  let autoAnalyzeTimer = null;
  const analyzingKeys = new Set();
  const objectUrlCache = new Map();

  let lastDiag = {
    time: '',
    stage: '尚未运行',
    cleanedPreview: '',
    llmRaw: '',
    comfyPrompt: '',
    status: '',
  };

  function recordDiag(patch) {
    lastDiag = {
      ...lastDiag,
      ...patch,
      time: new Date().toLocaleTimeString(),
    };
    refreshDiagView();
  }

  function getCtx() {
    return SillyTavern.getContext();
  }

  function getSettings() {
    const ctx = getCtx();
    if (!ctx.extensionSettings[MODULE_NAME]) {
      ctx.extensionSettings[MODULE_NAME] = structuredClone(DEFAULT_SETTINGS);
    }
    const target = ctx.extensionSettings[MODULE_NAME];
    const prevVer = Number(target.settingsVersion || 1);
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      if (!Object.hasOwn(target, key)) {
        target[key] = structuredClone(DEFAULT_SETTINGS[key]);
      }
    }
    if (prevVer < 2) {
      target.autoAnalyzeOnReply = false;
      target.showBottomAnalyzeBtn = true;
      target.llmTransport = target.llmTransport || 'st_proxy';
    }
    if (prevVer < 3) {
      const curPrompt = String(target.slotPlanSystemPrompt || '');
      if (
        !curPrompt.trim() ||
        (curPrompt.startsWith('你是专业影视分镜导演') && !curPrompt.includes('镜头景别与身体部位'))
      ) {
        target.slotPlanSystemPrompt = DEFAULT_SLOT_PLAN_PROMPT;
      }
      target.showFloatingBall = target.showFloatingBall !== false;
      migrateCharacterVault(target);
      target.settingsVersion = 3;
      try {
        ctx.saveSettingsDebounced?.();
      } catch (_err) {}
    }
    if (!Array.isArray(target.cachedModels)) {
      target.cachedModels = [];
    }
    if (!Array.isArray(target.characterVault)) {
      target.characterVault = [];
    }
    if (!target.cardCharacterIds || typeof target.cardCharacterIds !== 'object') {
      target.cardCharacterIds = {};
    }
    if (!target.characterProfiles || typeof target.characterProfiles !== 'object') {
      target.characterProfiles = {};
    }
    return target;
  }

  function saveSettings() {
    try {
      getCtx().saveSettingsDebounced?.();
    } catch (_err) {}
  }

  function getActiveCharKey() {
    const ctx = getCtx();
    const char = (ctx.characters && ctx.characterId !== undefined) ? ctx.characters[ctx.characterId] : null;
    if (!char) return '__global__';
    return String(char.avatar || char.name || ctx.characterId);
  }

  function getCardEnabledIds(cardKey = getActiveCharKey()) {
    const settings = getSettings();
    const list = settings.cardCharacterIds?.[cardKey];
    return Array.isArray(list) ? list : [];
  }

  function setCharEnabledForCard(charId, enabled, cardKey = getActiveCharKey()) {
    const settings = getSettings();
    if (!settings.cardCharacterIds || typeof settings.cardCharacterIds !== 'object') {
      settings.cardCharacterIds = {};
    }
    const cur = new Set(getCardEnabledIds(cardKey));
    if (enabled) cur.add(charId);
    else cur.delete(charId);
    settings.cardCharacterIds[cardKey] = Array.from(cur);
    saveSettings();
  }

  function getActiveProfiles() {
    const settings = getSettings();
    const enabledIds = new Set(getCardEnabledIds());
    if (enabledIds.size === 0) return [];
    return settings.characterVault.filter((c) => enabledIds.has(c.id));
  }

  function saveVaultCharacter(patch, { enableForCurrentCard = false } = {}) {
    const settings = getSettings();
    const id = String(patch.id || '').trim() || `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const name = String(patch.name || '').trim() || '未命名角色';
    const aliases = normalizeVaultAliases(patch.aliases);
    const appearance = String(patch.appearance || '').trim();
    const existing = settings.characterVault.find((c) => c.id === id);

    if (existing) {
      existing.name = name;
      existing.aliases = aliases;
      existing.appearance = appearance;
      existing.updatedAt = Date.now();
    } else {
      settings.characterVault.unshift({
        id,
        name,
        aliases,
        appearance,
        updatedAt: Date.now(),
      });
    }
    if (enableForCurrentCard) {
      setCharEnabledForCard(id, true);
    } else {
      saveSettings();
    }
    return settings.characterVault.find((c) => c.id === id);
  }

  function deleteVaultCharacter(charId) {
    const settings = getSettings();
    settings.characterVault = settings.characterVault.filter((c) => c.id !== charId);
    for (const key of Object.keys(settings.cardCharacterIds || {})) {
      if (Array.isArray(settings.cardCharacterIds[key])) {
        settings.cardCharacterIds[key] = settings.cardCharacterIds[key].filter((id) => id !== charId);
      }
    }
    saveSettings();
  }

  // IndexedDB 兜底大图存储（仅当 ST /api/images/upload 不可用时使用）
  function openMediaDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB 打开失败'));
    });
  }

  async function idbPutImage(key, blobOrDataUrl) {
    const libForage = SillyTavern.libs?.localforage;
    if (libForage && typeof libForage.setItem === 'function') {
      await libForage.setItem(`${MODULE_NAME}_${key}`, blobOrDataUrl);
      return;
    }
    const db = await openMediaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(blobOrDataUrl, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function idbGetImage(key) {
    const libForage = SillyTavern.libs?.localforage;
    if (libForage && typeof libForage.getItem === 'function') {
      return await libForage.getItem(`${MODULE_NAME}_${key}`);
    }
    const db = await openMediaDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbDeleteImage(key) {
    try {
      const libForage = SillyTavern.libs?.localforage;
      if (libForage && typeof libForage.removeItem === 'function') {
        await libForage.removeItem(`${MODULE_NAME}_${key}`);
        return;
      }
      const db = await openMediaDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (_err) {}
  }

  async function resolveStoredImageSrc(ref) {
    if (!ref) return '';
    if (!ref.startsWith('idb://')) return ref;
    const key = ref.slice('idb://'.length);
    if (objectUrlCache.has(key)) return objectUrlCache.get(key);
    try {
      const stored = await idbGetImage(key);
      if (!stored) return '';
      if (stored instanceof Blob) {
        const url = URL.createObjectURL(stored);
        objectUrlCache.set(key, url);
        return url;
      }
      return String(stored);
    } catch (_err) {
      return '';
    }
  }

  // 消息楼层元数据读写（只存 chatMetadata，绝不改写 chat[mesId].mes）
  function getFloorStoreKey(mesId) {
    const ctx = getCtx();
    const msg = ctx.chat?.[mesId];
    const swipeId = Number.isInteger(msg?.swipe_id) ? msg.swipe_id : 0;
    return `${mesId}:${swipeId}`;
  }

  function getFloorRecord(mesId) {
    const ctx = getCtx();
    const metaRoot = ctx.chatMetadata?.[MODULE_NAME];
    if (!metaRoot || typeof metaRoot !== 'object') return null;
    const rec = metaRoot[getFloorStoreKey(mesId)];
    return rec && typeof rec === 'object' ? rec : null;
  }

  function setFloorRecord(mesId, record) {
    const ctx = getCtx();
    if (!ctx.chatMetadata || typeof ctx.chatMetadata !== 'object') return;
    if (!ctx.chatMetadata[MODULE_NAME] || typeof ctx.chatMetadata[MODULE_NAME] !== 'object') {
      ctx.chatMetadata[MODULE_NAME] = {};
    }
    ctx.chatMetadata[MODULE_NAME][getFloorStoreKey(mesId)] = record;
    Promise.resolve(ctx.saveMetadata?.()).catch(() => {});
  }

  // =========================================================================
  // 外部轻量 LLM 调用与模型列表拉取（默认走酒馆后端代理绕过手机跨域）
  // =========================================================================

  function extractLlmErrorText(status, rawBody) {
    try {
      const obj = JSON.parse(rawBody);
      const msg = obj?.error?.message || obj?.message || obj?.detail || obj?.msg;
      if (msg) return `${status}: ${String(msg).slice(0, 220)}`;
    } catch (_err) {}
    return `${status}: ${String(rawBody || '').slice(0, 220)}`;
  }

  async function callLightweightLlm(systemPrompt, userPrompt, signal) {
    const settings = getSettings();
    const ctx = getCtx();
    if (!settings.llmModel || !settings.llmModel.trim()) {
      throw new Error('请先填写或拉取选择外部轻量大模型名称');
    }
    const tempNum = Number(settings.llmTemperature);
    const payloadCore = {
      model: settings.llmModel.trim(),
      temperature: Number.isFinite(tempNum) ? Math.max(0, Math.min(1.5, tempNum)) : 0.5,
      stream: false,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    };

    const useProxy = (settings.llmTransport || 'st_proxy') !== 'direct';
    let url;
    let headers;
    let reqBody;

    if (useProxy) {
      url = '/api/backends/chat-completions/generate';
      headers = typeof ctx.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders()
        : { 'Content-Type': 'application/json' };
      reqBody = {
        chat_completion_source: 'custom',
        custom_url: normalizeProxyBaseUrl(settings.llmBaseUrl),
        custom_include_headers: buildProxyIncludeHeaders(settings.llmApiKey),
        ...payloadCore,
      };
    } else {
      url = normalizeOpenAiEndpoint(settings.llmBaseUrl);
      headers = { 'Content-Type': 'application/json' };
      if (settings.llmApiKey && settings.llmApiKey.trim()) {
        headers.Authorization = `Bearer ${settings.llmApiKey.trim()}`;
      }
      reqBody = payloadCore;
    }

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(reqBody),
      signal,
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`轻量模型接口返回错误 ${extractLlmErrorText(res.status, text)}`);
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch (_err) {
      throw new Error(`轻量模型返回了非 JSON 响应: ${text.slice(0, 160)}`);
    }
    if (data?.error) {
      const errMsg = data.error?.message || JSON.stringify(data.error);
      throw new Error(`轻量模型报错: ${String(errMsg).slice(0, 220)}`);
    }
    const content = data?.choices?.[0]?.message?.content ?? data?.content?.[0]?.text ?? '';
    if (typeof content !== 'string' || !content.trim()) {
      const finishReason = data?.choices?.[0]?.finish_reason || '';
      throw new Error(`轻量模型未返回有效文本内容${finishReason ? `（finish_reason=${finishReason}）` : ''}，可能触发接口拦截`);
    }
    return content.trim();
  }

  async function fetchLlmModels() {
    const settings = getSettings();
    const ctx = getCtx();
    const useProxy = (settings.llmTransport || 'st_proxy') !== 'direct';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      let res;
      if (useProxy) {
        const headers = typeof ctx.getRequestHeaders === 'function'
          ? ctx.getRequestHeaders()
          : { 'Content-Type': 'application/json' };
        res = await fetch('/api/backends/chat-completions/status', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            chat_completion_source: 'custom',
            custom_url: normalizeProxyBaseUrl(settings.llmBaseUrl),
            custom_include_headers: buildProxyIncludeHeaders(settings.llmApiKey),
          }),
          signal: controller.signal,
        });
      } else {
        const headers = { 'Content-Type': 'application/json' };
        if (settings.llmApiKey && settings.llmApiKey.trim()) {
          headers.Authorization = `Bearer ${settings.llmApiKey.trim()}`;
        }
        res = await fetch(normalizeModelsEndpoint(settings.llmBaseUrl), {
          method: 'GET',
          headers,
          signal: controller.signal,
        });
      }
      const text = await res.text();
      if (!res.ok) {
        throw new Error(extractLlmErrorText(res.status, text));
      }
      let data;
      try {
        data = JSON.parse(text);
      } catch (_err) {
        throw new Error(`返回非 JSON 数据: ${text.slice(0, 140)}`);
      }
      if (data?.error) {
        throw new Error(String(data.error?.message || JSON.stringify(data.error)).slice(0, 200));
      }
      const rawList = Array.isArray(data)
        ? data
        : (Array.isArray(data?.data) ? data.data : (Array.isArray(data?.models) ? data.models : []));
      const ids = Array.from(new Set(
        rawList
          .map((item) => (typeof item === 'string' ? item : (item?.id || item?.name || '')))
          .map((s) => String(s).trim())
          .filter(Boolean)
      )).sort((a, b) => a.localeCompare(b));
      if (ids.length === 0) {
        throw new Error('接口连接成功，但未返回任何可用模型');
      }
      settings.cachedModels = ids;
      if (!settings.llmModel || !settings.llmModel.trim()) {
        settings.llmModel = ids[0];
      }
      saveSettings();
      return ids;
    } finally {
      clearTimeout(timer);
    }
  }

  async function testComfyConnection() {
    const settings = getSettings();
    const ctx = getCtx();
    const baseUrl = String(settings.comfyUrl || '').trim().replace(/\/+$/, '');
    if (!baseUrl) {
      throw new Error('请先填写电脑 ComfyUI 局域网地址');
    }
    const useProxy = (settings.comfyTransport || 'st_proxy') !== 'direct';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      if (useProxy) {
        const headers = typeof ctx.getRequestHeaders === 'function'
          ? ctx.getRequestHeaders()
          : { 'Content-Type': 'application/json' };
        const res = await fetch('/api/sd/comfy/ping', {
          method: 'POST',
          headers,
          body: JSON.stringify({ url: baseUrl }),
          signal: controller.signal,
        });
        const text = await res.text();
        if (!res.ok) {
          throw new Error(`后端转发检测失败 (${res.status}): ${text.slice(0, 160)}`);
        }
        return '酒馆后端转发成功连上电脑 ComfyUI';
      } else {
        const res = await fetch(`${baseUrl}/system_stats`, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
        });
        const text = await res.text();
        if (!res.ok) {
          throw new Error(`浏览器直连返回 ${res.status}: ${text.slice(0, 160)}`);
        }
        try {
          const stats = JSON.parse(text);
          const gpu = stats?.devices?.[0]?.name;
          const ver = stats?.system?.comfyui_version;
          const info = [ver ? `ComfyUI ${ver}` : '', gpu || ''].filter(Boolean).join(' · ');
          return info ? `浏览器直连成功（${info}）` : '浏览器直连成功连上电脑 ComfyUI';
        } catch (_e) {
          return '浏览器直连成功连上电脑 ComfyUI';
        }
      }
    } finally {
      clearTimeout(timer);
    }
  }

  // =========================================================================
  // 段落分析与自动/手动插槽生成
  // =========================================================================

  function buildSlotAnalysisUserPrompt(mesId, cleanRes) {
    const settings = getSettings();
    const ctx = getCtx();
    const profiles = selectRelevantProfiles(getActiveProfiles(), cleanRes.cleanText);

    const blocks = [];
    if (profiles.length > 0) {
      const charLines = profiles.map((p) => {
        const aliases = Array.isArray(p.aliases) && p.aliases.length > 0 ? `（别名：${p.aliases.join('、')}）` : '';
        return `- ${p.name}${aliases}：${p.appearance}`;
      });
      blocks.push(`【已保存角色形象库（只提供视觉底色，禁止在 prompt 中直呼角色姓名）】\n${charLines.join('\n')}`);
    } else {
      blocks.push('【已保存角色形象库】暂无（请直接从当前剧情上下文中提取可见外貌与服饰细节）。');
    }

    if (settings.includePrevContext && mesId > 0) {
      for (let i = mesId - 1; i >= 0; i--) {
        const prevMsg = ctx.chat?.[i];
        if (!prevMsg || prevMsg.is_system) continue;
        const prevClean = cleanNarrativeText(prevMsg.mes || '', settings.customStripPatterns);
        if (prevClean.cleanText) {
          const tail = prevClean.cleanText.slice(-220);
          blocks.push(`【上一轮末尾简略承接（仅用于确认地点、光线与衣着连续性，绝对不要画前文动作）】\n${tail}`);
          break;
        }
      }
    }

    let numbered = cleanRes.numberedText;
    if (numbered.length > MAX_CLEAN_LEN_FOR_SLOT_LLM) {
      numbered = numbered.slice(0, MAX_CLEAN_LEN_FOR_SLOT_LLM);
    }
    blocks.push(`【本轮待配图正文（共 ${cleanRes.paragraphs.length} 段，请按段落编号选 2~3 处输出 slots）】\n${numbered}`);
    return blocks.join('\n\n');
  }

  async function analyzeMessageSlots(mesId, { force = false } = {}) {
    const settings = getSettings();
    const ctx = getCtx();
    const msg = ctx.chat?.[mesId];
    if (!msg || msg.is_user || msg.is_system) return;

    const cleanRes = cleanNarrativeText(msg.mes || '', settings.customStripPatterns);
    if (cleanRes.cleanText.length < 40 || cleanRes.paragraphs.length === 0) return;

    const lockKey = getFloorStoreKey(mesId);
    const existing = getFloorRecord(mesId);
    if (!force && existing && existing.mesSnapshot === msg.mes && Array.isArray(existing.slots) && existing.slots.length > 0) {
      renderMessageSlots(mesId);
      return;
    }
    if (analyzingKeys.has(lockKey)) return;

    analyzingKeys.add(lockKey);
    const prevImagesBySlot = new Map();
    if (existing && Array.isArray(existing.slots)) {
      existing.slots.forEach((s) => {
        if (Array.isArray(s.images) && s.images.length > 0) {
          prevImagesBySlot.set(s.after_paragraph, s.images);
        }
      });
    }

    setFloorRecord(mesId, {
      status: 'analyzing',
      mesSnapshot: msg.mes,
      slots: existing?.slots || [],
      error: '',
    });
    renderMessageSlots(mesId);

    try {
      const userPrompt = buildSlotAnalysisUserPrompt(mesId, cleanRes);
      recordDiag({
        stage: `第 ${mesId} 楼分析插图点中`,
        cleanedPreview: cleanRes.numberedText.slice(0, 600),
        llmRaw: '',
        status: '请求轻量模型...',
      });

      const rawOutput = await callLightweightLlm(
        settings.slotPlanSystemPrompt || DEFAULT_SLOT_PLAN_PROMPT,
        userPrompt
      );
      recordDiag({ llmRaw: rawOutput.slice(0, 900) });

      const parsed = parseLlmJson(rawOutput);
      const rawSlots = Array.isArray(parsed?.slots) ? parsed.slots : [];
      if (rawSlots.length === 0) {
        throw new Error('模型返回的 slots 为空');
      }

      const maxPara = cleanRes.paragraphs.length;
      const seenParas = new Set();
      const slots = [];
      for (const item of rawSlots.slice(0, 3)) {
        let pIdx = parseInt(item.after_paragraph, 10);
        if (!Number.isFinite(pIdx) || pIdx < 1) pIdx = 1;
        if (pIdx > maxPara) pIdx = maxPara;
        if (seenParas.has(pIdx) && pIdx < maxPara) pIdx += 1;
        seenParas.add(pIdx);

        const promptClean = sanitizeComfyPrompt(String(item.prompt || ''));
        if (!promptClean) continue;
        const oldImgs = prevImagesBySlot.get(pIdx) || [];
        slots.push({
          id: `s_${mesId}_${pIdx}_${slots.length}`,
          after_paragraph: pIdx,
          characters: Array.isArray(item.characters) ? item.characters.map((x) => String(x)) : [],
          title: String(item.title || '剧情插图').trim().slice(0, 24),
          prompt: promptClean,
          images: oldImgs,
          activeIndex: oldImgs.length > 0 ? oldImgs.length - 1 : 0,
        });
      }

      if (slots.length === 0) {
        throw new Error('未能解析出有效的生图提示词段落');
      }

      setFloorRecord(mesId, {
        status: 'ready',
        mesSnapshot: msg.mes,
        slots,
        error: '',
      });
      recordDiag({ status: `第 ${mesId} 楼分析完成，插入 ${slots.length} 个生图点` });
    } catch (err) {
      setFloorRecord(mesId, {
        status: 'error',
        mesSnapshot: msg.mes,
        slots: existing?.slots || [],
        error: err.message || String(err),
      });
      recordDiag({ status: `分析失败: ${err.message || err}` });
    } finally {
      analyzingKeys.delete(lockKey);
      renderMessageSlots(mesId);
    }
  }

  // =========================================================================
  // ComfyUI 生图对接与图片压缩保存
  // =========================================================================

  function stripDataUrlPrefix(dataUrl) {
    const idx = dataUrl.indexOf(',');
    return idx !== -1 ? dataUrl.slice(idx + 1) : dataUrl;
  }

  async function compressImageDataUrl(rawSrc) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxSide = 1280;
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxSide || h > maxSide) {
            const ratio = Math.min(maxSide / w, maxSide / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const c2d = canvas.getContext('2d');
          c2d.drawImage(img, 0, 0, w, h);
          let outUrl = canvas.toDataURL('image/webp', 0.86);
          let format = 'webp';
          if (!outUrl.startsWith('data:image/webp')) {
            outUrl = canvas.toDataURL('image/jpeg', 0.88);
            format = 'jpeg';
          }
          resolve({ dataUrl: outUrl, format });
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('图片解码压缩失败'));
      img.src = rawSrc;
    });
  }

  async function persistCompressedImage(mesId, slotId, rawSrc) {
    let compressed;
    try {
      compressed = await compressImageDataUrl(rawSrc);
    } catch (_err) {
      compressed = { dataUrl: rawSrc, format: 'png' };
    }

    // 优先走 SillyTavern 内置图片上传接口，写到 user/images/ 下
    const ctx = getCtx();
    try {
      const charPart = getActiveCharKey().replace(/[^\w\u4e00-\u9fa5-]+/g, '_').slice(0, 32) || 'chat';
      const filename = `stcl_${charPart}_${mesId}_${Date.now()}.${compressed.format}`;
      const headers = typeof ctx.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders()
        : { 'Content-Type': 'application/json' };
      const upRes = await fetch('/api/images/upload', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          image: stripDataUrlPrefix(compressed.dataUrl),
          format: compressed.format,
          ch_name: charPart,
          filename,
        }),
      });
      if (upRes.ok) {
        const json = await upRes.json();
        if (json && json.path) {
          return String(json.path);
        }
      }
    } catch (_err) {
      // 回落到本地 IndexedDB
    }

    const idbKey = `${getActiveCharKey()}_${slotId}_${Date.now()}`;
    await idbPutImage(idbKey, compressed.dataUrl);
    return `idb://${idbKey}`;
  }

  async function runComfyViaProxy(baseUrl, workflowObj, signal) {
    const ctx = getCtx();
    const headers = typeof ctx.getRequestHeaders === 'function'
      ? ctx.getRequestHeaders()
      : { 'Content-Type': 'application/json' };
    const clientId = `stcl-${Date.now()}`;
    const body = JSON.stringify({
      url: baseUrl,
      prompt: JSON.stringify({ client_id: clientId, prompt: workflowObj }),
    });
    const res = await fetch('/api/sd/comfy/generate', {
      method: 'POST',
      headers,
      body,
      signal,
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`酒馆后端转发 ComfyUI 失败 (${res.status}): ${text.slice(0, 200)}`);
    }
    let format = 'png';
    let b64 = '';
    try {
      const parsed = JSON.parse(text);
      format = parsed.format || 'png';
      b64 = parsed.data || '';
    } catch (_err) {
      b64 = text;
    }
    if (!b64) throw new Error('ComfyUI 未返回图片数据');
    return b64.startsWith('data:image/') ? b64 : `data:image/${format};base64,${b64}`;
  }

  function extractFirstImageMeta(historyItem) {
    const outputs = historyItem?.outputs;
    if (!outputs || typeof outputs !== 'object') return null;
    for (const nodeOut of Object.values(outputs)) {
      if (Array.isArray(nodeOut?.images) && nodeOut.images.length > 0) {
        return nodeOut.images[0];
      }
    }
    return null;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('读取图片 Blob 失败'));
      reader.readAsDataURL(blob);
    });
  }

  async function runComfyDirect(baseUrl, workflowObj, signal) {
    const clientId = `stcl-${Date.now()}`;
    const res = await fetch(`${baseUrl}/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, prompt: workflowObj }),
      signal,
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`直连 ComfyUI 提交失败 (${res.status}): ${errText.slice(0, 200)}`);
    }
    const submitJson = await res.json();
    const promptId = submitJson?.prompt_id;
    if (!promptId) throw new Error('ComfyUI 未返回 prompt_id');

    const startTime = Date.now();
    const timeoutMs = 10 * 60 * 1000;
    while (Date.now() - startTime < timeoutMs) {
      if (signal.aborted) throw new Error('已取消生图');
      await new Promise((r) => setTimeout(r, 1200));
      const hRes = await fetch(`${baseUrl}/history/${encodeURIComponent(promptId)}`, { signal });
      if (!hRes.ok) continue;
      const hJson = await hRes.json();
      const item = hJson?.[promptId];
      if (!item) continue;
      if (item.status?.status_str === 'error') {
        throw new Error('ComfyUI 执行工作流报错，请查看电脑端控制台');
      }
      const imgMeta = extractFirstImageMeta(item);
      if (imgMeta && imgMeta.filename) {
        const q = new URLSearchParams({
          filename: imgMeta.filename,
          subfolder: imgMeta.subfolder || '',
          type: imgMeta.type || 'output',
        });
        const viewRes = await fetch(`${baseUrl}/view?${q.toString()}`, { signal });
        if (!viewRes.ok) throw new Error(`拉取 ComfyUI 成图失败 (${viewRes.status})`);
        const blob = await viewRes.blob();
        return await blobToDataUrl(blob);
      }
    }
    throw new Error('ComfyUI 生图超时');
  }

  async function triggerSlotGenerate(mesId, slotIndex) {
    if (activeGpuJob) {
      window.toastr?.info?.('电脑正在画上一张图，请稍等或先点取消');
      return;
    }

    const settings = getSettings();
    const baseUrl = String(settings.comfyUrl || '').trim().replace(/\/+$/, '');
    if (!baseUrl) {
      window.toastr?.warning?.('请先在设置中填写电脑 ComfyUI 局域网地址');
      return;
    }

    const record = getFloorRecord(mesId);
    const slot = record?.slots?.[slotIndex];
    if (!slot) return;

    let prepared;
    try {
      prepared = injectWorkflowPlaceholders(settings.workflowJson, slot.prompt);
    } catch (err) {
      slot.error = err.message;
      setFloorRecord(mesId, record);
      renderMessageSlots(mesId);
      window.toastr?.error?.(err.message);
      return;
    }

    const abortController = new AbortController();
    activeGpuJob = { key: slot.id, abortController };
    slot.error = '';
    setFloorRecord(mesId, record);
    renderMessageSlots(mesId);

    recordDiag({
      stage: `向电脑 ComfyUI 发图（第 ${mesId} 楼）`,
      comfyPrompt: prepared.sanitizedPrompt,
      status: `生图中（seed=${prepared.seed}）...`,
    });

    try {
      const rawDataUrl = settings.comfyTransport === 'direct'
        ? await runComfyDirect(baseUrl, prepared.workflowObj, abortController.signal)
        : await runComfyViaProxy(baseUrl, prepared.workflowObj, abortController.signal);

      const storedRef = await persistCompressedImage(mesId, slot.id, rawDataUrl);
      const latestRec = getFloorRecord(mesId) || record;
      const latestSlot = latestRec.slots?.[slotIndex];
      if (latestSlot) {
        if (!Array.isArray(latestSlot.images)) latestSlot.images = [];
        latestSlot.images.push({
          ref: storedRef,
          seed: prepared.seed,
          prompt: prepared.sanitizedPrompt,
          createdAt: Date.now(),
        });
        latestSlot.activeIndex = latestSlot.images.length - 1;
        latestSlot.error = '';
        setFloorRecord(mesId, latestRec);
      }
      recordDiag({ status: `生图成功（seed=${prepared.seed}）` });
    } catch (err) {
      const latestRec = getFloorRecord(mesId) || record;
      const latestSlot = latestRec.slots?.[slotIndex];
      if (latestSlot) {
        latestSlot.error = err.name === 'AbortError' ? '已取消生图' : (err.message || String(err));
        setFloorRecord(mesId, latestRec);
      }
      recordDiag({ status: `生图失败: ${err.message || err}` });
    } finally {
      activeGpuJob = null;
      renderMessageSlots(mesId);
    }
  }

  // =========================================================================
  // 段落插槽 DOM 渲染（绝不污染聊天原文与发送上下文）
  // =========================================================================

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function openLightbox(src) {
    const overlay = el('div', 'stcl-lightbox');
    const closeBtn = el('button', 'stcl-lightbox-close', '×');
    closeBtn.type = 'button';
    const img = document.createElement('img');
    img.src = src;
    img.alt = '插图大图';
    const close = () => overlay.remove();
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });
    overlay.append(closeBtn, img);
    document.body.appendChild(overlay);
  }

  function isolateField(elm) {
    if (!elm) return elm;
    for (const evtName of ['keydown', 'keyup', 'keypress', 'input', 'click', 'mousedown', 'touchstart']) {
      elm.addEventListener(evtName, (e) => e.stopPropagation());
    }
    return elm;
  }

  function openPromptEditorModal(mesId, slotIndex) {
    const record = getFloorRecord(mesId);
    const slot = record?.slots?.[slotIndex];
    if (!slot) return;

    document.querySelectorAll('.stcl-modal-backdrop').forEach((n) => n.remove());

    const backdrop = el('div', 'stcl-modal-backdrop');
    const modal = el('div', 'stcl-modal');

    const head = el('div', 'stcl-modal-head');
    head.append(el('span', '', `编辑生图提示词 · ${slot.title || '剧情插图'}`));
    const closeBtn = el('button', 'stcl-modal-close', '×');
    closeBtn.type = 'button';
    head.append(closeBtn);

    const body = el('div', 'stcl-modal-body');
    const hint = el('div', 'stcl-hint', '请用自然、连贯的中文描述画面（无需英文标签或权重括号）。点击下方按钮后才会保存或发送到电脑。');
    const textarea = isolateField(el('textarea', 'stcl-modal-textarea'));
    textarea.placeholder = '例如：中近景写实人像摄影，柔和暖光下的古风美人站在窗边，神态温柔从容……';
    textarea.value = slot.prompt || '';

    const actions = el('div', 'stcl-modal-actions');
    const cancelBtn = el('button', 'stcl-btn stcl-btn-ghost', '取消');
    cancelBtn.type = 'button';
    const saveOnlyBtn = el('button', 'stcl-btn', '保存提示词');
    saveOnlyBtn.type = 'button';
    const saveAndDrawBtn = el('button', 'stcl-btn stcl-btn-primary', '保存并生图');
    saveAndDrawBtn.type = 'button';

    const closeModal = () => backdrop.remove();
    closeBtn.addEventListener('click', closeModal);
    cancelBtn.addEventListener('click', closeModal);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
    modal.addEventListener('click', (e) => e.stopPropagation());

    saveOnlyBtn.addEventListener('click', () => {
      const latestRec = getFloorRecord(mesId) || record;
      const latestSlot = latestRec?.slots?.[slotIndex];
      if (latestSlot) {
        latestSlot.prompt = sanitizeComfyPrompt(textarea.value);
        setFloorRecord(mesId, latestRec);
        renderMessageSlots(mesId, { forceDom: true });
      }
      closeModal();
    });

    saveAndDrawBtn.addEventListener('click', () => {
      const latestRec = getFloorRecord(mesId) || record;
      const latestSlot = latestRec?.slots?.[slotIndex];
      if (latestSlot) {
        latestSlot.prompt = sanitizeComfyPrompt(textarea.value);
        setFloorRecord(mesId, latestRec);
        renderMessageSlots(mesId, { forceDom: true });
      }
      closeModal();
      triggerSlotGenerate(mesId, slotIndex);
    });

    actions.append(cancelBtn, saveOnlyBtn, saveAndDrawBtn);
    body.append(hint, textarea, actions);
    modal.append(head, body);
    backdrop.append(modal);
    document.body.appendChild(backdrop);

    setTimeout(() => {
      try {
        textarea.focus();
      } catch (_err) {}
    }, 30);
  }

  function findNarrativeParagraphs(mesTextEl) {
    const candidates = Array.from(mesTextEl.querySelectorAll('p'));
    return candidates.filter((p) => {
      if (p.closest('.stcl-slot, [data-qfp-hud], .qfp-hud-root, pre, code, style, script, iframe')) {
        return false;
      }
      return p.textContent.trim().length > 0;
    });
  }

  function buildSlotNode(mesId, slot, slotIndex, record) {
    const card = el('div', 'stcl-slot');
    card.dataset.stclSlot = slot.id;

    const isRunning = activeGpuJob && activeGpuJob.key === slot.id;
    const bar = el('div', 'stcl-slot-bar');

    const mainBtn = el(
      'button',
      'stcl-slot-main-btn',
      isRunning ? `电脑绘图中 · ${slot.title || '剧情插图'}...` : `绘入此幕 · ${slot.title || '剧情插图'}`
    );
    mainBtn.type = 'button';
    mainBtn.disabled = Boolean(isRunning);
    mainBtn.addEventListener('click', () => triggerSlotGenerate(mesId, slotIndex));

    const tools = el('div', 'stcl-slot-tools');
    if (isRunning) {
      const cancelBtn = el('button', 'stcl-btn stcl-btn-sm', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => activeGpuJob?.abortController?.abort());
      tools.appendChild(cancelBtn);
    }

    const editBtn = el('button', 'stcl-btn stcl-btn-sm', '改词');
    editBtn.type = 'button';
    tools.appendChild(editBtn);

    bar.append(mainBtn, tools);
    card.appendChild(bar);

    if (Array.isArray(slot.characters) && slot.characters.length > 0) {
      card.appendChild(el('div', 'stcl-slot-meta', `出场匹配：${slot.characters.join('、')}`));
    }

    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openPromptEditorModal(mesId, slotIndex);
    });

    if (slot.error) {
      card.appendChild(el('div', 'stcl-slot-error', slot.error));
    }

    // 已生成图片展示区（翻页查看，始终只占 1 张图高度）
    if (Array.isArray(slot.images) && slot.images.length > 0) {
      const idx = Math.max(0, Math.min(slot.images.length - 1, Number(slot.activeIndex) || 0));
      slot.activeIndex = idx;
      const curImg = slot.images[idx];

      const imgWrap = el('div', 'stcl-img-wrap');
      const imgEl = el('img', 'stcl-img');
      imgEl.alt = slot.title || '剧情插图';
      imgEl.loading = 'lazy';
      resolveStoredImageSrc(curImg.ref).then((resolved) => {
        if (resolved) imgEl.src = resolved;
      });
      imgEl.addEventListener('click', () => {
        if (imgEl.src) openLightbox(imgEl.src);
      });

      const pager = el('div', 'stcl-pager');
      const nav = el('div', 'stcl-pager-nav');
      if (slot.images.length > 1) {
        const prevBtn = el('button', 'stcl-btn stcl-btn-sm', '‹');
        prevBtn.type = 'button';
        prevBtn.addEventListener('click', () => {
          slot.activeIndex = (idx - 1 + slot.images.length) % slot.images.length;
          setFloorRecord(mesId, record);
          renderMessageSlots(mesId);
        });
        const countSpan = el('span', '', `${idx + 1} / ${slot.images.length}`);
        const nextBtn = el('button', 'stcl-btn stcl-btn-sm', '›');
        nextBtn.type = 'button';
        nextBtn.addEventListener('click', () => {
          slot.activeIndex = (idx + 1) % slot.images.length;
          setFloorRecord(mesId, record);
          renderMessageSlots(mesId);
        });
        nav.append(prevBtn, countSpan, nextBtn);
      } else {
        nav.append(el('span', '', `seed: ${curImg.seed || '-'}`));
      }

      const actions = el('div', 'stcl-slot-tools');
      const redrawBtn = el('button', 'stcl-btn stcl-btn-sm', '重画');
      redrawBtn.type = 'button';
      redrawBtn.disabled = Boolean(isRunning);
      redrawBtn.addEventListener('click', () => triggerSlotGenerate(mesId, slotIndex));

      const delBtn = el('button', 'stcl-btn stcl-btn-danger stcl-btn-sm', '删图');
      delBtn.type = 'button';
      delBtn.addEventListener('click', async () => {
        const removed = slot.images.splice(idx, 1)[0];
        if (removed?.ref?.startsWith('idb://')) {
          await idbDeleteImage(removed.ref.slice('idb://'.length));
        }
        slot.activeIndex = Math.max(0, slot.images.length - 1);
        setFloorRecord(mesId, record);
        renderMessageSlots(mesId);
      });

      actions.append(redrawBtn, delBtn);
      pager.append(nav, actions);
      imgWrap.append(imgEl, pager);
      card.appendChild(imgWrap);
    }

    return card;
  }

  function ensureMessageAnalyzeButton(mesEl, mesId) {
    const extraBtns = mesEl.querySelector('.extraMesButtons');
    if (!extraBtns || extraBtns.querySelector('[data-stcl-analyze]')) return;
    const btn = document.createElement('div');
    btn.className = 'mes_button fa-solid fa-palette interactable';
    btn.title = '分析本楼段落并生成/刷新插图按钮';
    btn.dataset.stclAnalyze = String(mesId);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      analyzeMessageSlots(mesId, { force: true });
    });
    extraBtns.appendChild(btn);
  }

  function computeFloorRenderSig(mesId, settings, record) {
    return JSON.stringify({
      enabled: Boolean(settings.enabled),
      showTrigger: Boolean(settings.showBottomAnalyzeBtn),
      status: record ? record.status : 'none',
      err: record ? (record.error || '') : '',
      gpuKey: activeGpuJob?.key || '',
      slots: (record?.slots || []).map((s) => ({
        id: s.id,
        p: s.after_paragraph,
        t: s.title,
        pr: s.prompt,
        er: s.error || '',
        ai: s.activeIndex || 0,
        ic: Array.isArray(s.images) ? s.images.length : 0,
      })),
    });
  }

  function renderMessageSlots(mesId, { forceDom = false } = {}) {
    const settings = getSettings();
    const mesEl = document.querySelector(`.mes[mesid="${mesId}"]`);
    if (!mesEl) return;

    const isAi = mesEl.getAttribute('is_user') !== 'true' && mesEl.getAttribute('is_system') !== 'true';
    if (!isAi) return;

    const mesText = mesEl.querySelector('.mes_text');
    if (!mesText) return;

    const record = getFloorRecord(mesId);
    const sig = computeFloorRenderSig(mesId, settings, record);
    const hasMounted = Boolean(
      mesText.querySelector(':scope .stcl-slot, :scope .stcl-floor-notice, :scope .stcl-trigger-bar')
    );

    // 签名未变且 DOM 还在时直接跳过，避免无意义删建 DOM 导致输入失焦或手机卡顿
    if (!forceDom && mesText.dataset.stclSig === sig && (hasMounted || !settings.enabled || (!record && !settings.showBottomAnalyzeBtn))) {
      if (settings.enabled) ensureMessageAnalyzeButton(mesEl, mesId);
      return;
    }

    isSelfRendering = true;
    try {
      if (settings.enabled) {
        ensureMessageAnalyzeButton(mesEl, mesId);
      }

      // 先清理旧插槽、触发条再按段落顺序锚定插入
      mesText.querySelectorAll(':scope .stcl-slot, :scope .stcl-floor-notice, :scope .stcl-trigger-bar').forEach((n) => n.remove());
      mesText.dataset.stclSig = sig;
      if (!settings.enabled) return;

      if (!record) {
        if (settings.showBottomAnalyzeBtn) {
          const rawMes = getCtx().chat?.[mesId]?.mes || mesText.textContent || '';
          const cleaned = cleanNarrativeText(rawMes, settings.customStripPatterns);
          if (cleaned.cleanText.length >= 40) {
            const triggerBar = el('div', 'stcl-trigger-bar');
            const triggerBtn = el('button', 'stcl-trigger-btn', '分析本楼段落，生成插图位');
            triggerBtn.type = 'button';
            triggerBtn.addEventListener('click', () => analyzeMessageSlots(mesId, { force: true }));
            triggerBar.appendChild(triggerBtn);
            const hudNode = mesText.querySelector('[data-qfp-hud], .qfp-hud-root');
            if (hudNode && hudNode.parentElement === mesText) {
              hudNode.insertAdjacentElement('beforebegin', triggerBar);
            } else {
              mesText.appendChild(triggerBar);
            }
          }
        }
        return;
      }

      if (record.status === 'analyzing') {
        const notice = el('div', 'stcl-slot stcl-floor-notice', '正在分析本楼剧情，准备插图位...');
        mesText.appendChild(notice);
        return;
      }

      if (record.status === 'error' && (!record.slots || record.slots.length === 0)) {
        const errCard = el('div', 'stcl-slot stcl-floor-notice');
        errCard.appendChild(el('div', 'stcl-slot-error', `未能自动生成插图位：${record.error || '未知错误'}`));
        const btns = el('div', 'stcl-btn-row');
        btns.style.marginTop = '6px';
        const retryBtn = el('button', 'stcl-btn stcl-btn-sm', '重新分析本楼');
        retryBtn.type = 'button';
        retryBtn.addEventListener('click', () => analyzeMessageSlots(mesId, { force: true }));
        const manualBtn = el('button', 'stcl-btn stcl-btn-sm', '手动填词生图');
        manualBtn.type = 'button';
        manualBtn.addEventListener('click', () => {
          const paras = findNarrativeParagraphs(mesText);
          setFloorRecord(mesId, {
            status: 'ready',
            mesSnapshot: getCtx().chat?.[mesId]?.mes || '',
            error: '',
            slots: [
              {
                id: `s_${mesId}_manual_${Date.now()}`,
                after_paragraph: Math.max(1, paras.length),
                characters: [],
                title: '手动插图',
                prompt: '',
                images: [],
                activeIndex: 0,
              },
            ],
          });
          renderMessageSlots(mesId, { forceDom: true });
          openPromptEditorModal(mesId, 0);
        });
        btns.append(retryBtn, manualBtn);
        errCard.appendChild(btns);
        mesText.appendChild(errCard);
        return;
      }

      const slots = Array.isArray(record.slots) ? record.slots : [];
      if (slots.length === 0) return;

      const pNodes = findNarrativeParagraphs(mesText);
      const orderedSlots = slots.map((s, idx) => ({ s, idx })).sort((a, b) => a.s.after_paragraph - b.s.after_paragraph);

      for (const { s, idx } of orderedSlots) {
        const node = buildSlotNode(mesId, s, idx, record);
        const targetPara = pNodes[s.after_paragraph - 1] || pNodes[pNodes.length - 1];
        if (targetPara && targetPara.parentElement) {
          targetPara.insertAdjacentElement('afterend', node);
        } else {
          mesText.appendChild(node);
        }
      }
    } finally {
      isSelfRendering = false;
    }
  }

  function renderAllDisplayedMessages() {
    const nodes = document.querySelectorAll('#chat .mes[mesid]');
    nodes.forEach((n) => {
      const id = Number(n.getAttribute('mesid'));
      if (Number.isInteger(id) && id >= 0) renderMessageSlots(id);
    });
  }

  function scheduleRenderAll() {
    if (renderDebounceTimer) clearTimeout(renderDebounceTimer);
    renderDebounceTimer = setTimeout(() => {
      renderDebounceTimer = null;
      renderAllDisplayedMessages();
    }, 120);
  }

  // =========================================================================
  // 世界书发现与读取
  // =========================================================================

  async function fetchWorldbookByName(name) {
    const ctx = getCtx();
    if (typeof ctx.loadWorldInfo === 'function') {
      try {
        const res = await ctx.loadWorldInfo(name);
        if (res && res.entries) return res;
      } catch (_err) {}
    }
    try {
      const headers = typeof ctx.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders()
        : { 'Content-Type': 'application/json' };
      const res = await fetch('/api/worldinfo/get', {
        method: 'POST',
        headers,
        body: JSON.stringify({ name }),
      });
      if (res.ok) return await res.json();
    } catch (_err) {}
    return null;
  }

  async function discoverAvailableWorldbooks() {
    const ctx = getCtx();
    const char = (ctx.characters && ctx.characterId !== undefined) ? ctx.characters[ctx.characterId] : null;
    const sources = [];

    // 1. 当前角色卡内置世界书
    const embedded = char?.data?.character_book || char?.character_book;
    if (embedded && embedded.entries) {
      const entriesArr = Array.isArray(embedded.entries) ? embedded.entries : Object.values(embedded.entries);
      if (entriesArr.length > 0) {
        sources.push({
          id: '__embedded__',
          label: `当前角色内置世界书（${entriesArr.length} 条）`,
          entries: entriesArr,
        });
      }
    }

    // 2. 当前角色绑定的独立世界书
    const boundWorld = char?.data?.extensions?.world;
    if (boundWorld && typeof boundWorld === 'string') {
      const loaded = await fetchWorldbookByName(boundWorld);
      if (loaded?.entries) {
        const arr = Array.isArray(loaded.entries) ? loaded.entries : Object.values(loaded.entries);
        sources.push({
          id: `world:${boundWorld}`,
          label: `角色绑定世界书：${boundWorld}（${arr.length} 条）`,
          entries: arr,
        });
      }
    }

    // 3. 全局列表里已存在的其他世界书名称
    const candidateNames = new Set();
    if (Array.isArray(ctx.worldNames)) ctx.worldNames.forEach((n) => candidateNames.add(n));
    if (Array.isArray(window.world_names)) window.world_names.forEach((n) => candidateNames.add(n));
    for (const wName of candidateNames) {
      if (!wName || wName === boundWorld) continue;
      sources.push({ id: `lazy:${wName}`, label: `世界书：${wName}（点击加载）`, worldName: wName, entries: null });
    }

    return sources;
  }

  // =========================================================================
  // 悬浮球与四标签控制面板 UI（纯 DOM 构建，零外部模板路径依赖，抗 XSS）
  // =========================================================================

  const FAB_POS_KEY = 'st_comfy_lite_fab_pos_v1';
  let wbCacheSources = [];
  let diagBoxEl = null;
  let refreshOpenVaultUi = null;

  function refreshDiagView() {
    if (!diagBoxEl) return;
    diagBoxEl.textContent = [
      `时间: ${lastDiag.time || '-'}`,
      `状态: ${lastDiag.status || lastDiag.stage}`,
      `清洗后发给轻量模型的剧情摘要:\n${lastDiag.cleanedPreview || '（空）'}`,
      `轻量模型原始返回:\n${lastDiag.llmRaw || '（空）'}`,
      `最后发给 ComfyUI 的纯净提示词:\n${lastDiag.comfyPrompt || '（空）'}`,
    ].join('\n\n');
  }

  function mkCheck(labelText, checked, onChange) {
    const row = el('label', 'stcl-field-row');
    row.appendChild(el('span', 'stcl-label', labelText));
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'stcl-switch';
    cb.checked = Boolean(checked);
    cb.addEventListener('change', () => onChange(cb.checked));
    row.appendChild(cb);
    return { row, cb };
  }

  function mkInputField(labelText, type, placeholder, val, onChange, cls = 'stcl-input') {
    const wrap = el('div', 'stcl-field');
    wrap.appendChild(el('label', 'stcl-label', labelText));
    const inp = isolateField(el(type === 'textarea' ? 'textarea' : 'input', cls));
    if (type !== 'textarea') inp.type = type;
    inp.placeholder = placeholder;
    inp.value = val ?? '';
    inp.addEventListener('change', () => onChange(inp.value));
    wrap.appendChild(inp);
    return { wrap, inp };
  }

  function mkStatusBox(initialText = '') {
    const box = el('div', 'stcl-inline-status');
    box.hidden = !initialText;
    box.textContent = initialText;
    const set = (msg, kind = '') => {
      box.className = `stcl-inline-status${kind ? ` ${kind}` : ''}`;
      box.textContent = msg;
      box.hidden = !msg;
    };
    return { box, set };
  }

  function clampFabPos(left, top) {
    const w = window.innerWidth || 390;
    const h = window.innerHeight || 844;
    return {
      left: Math.max(8, Math.min(w - 56, Math.round(left))),
      top: Math.max(8, Math.min(h - 56, Math.round(top))),
    };
  }

  function loadFabPos() {
    try {
      const raw = localStorage.getItem(FAB_POS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Number.isFinite(parsed?.left) && Number.isFinite(parsed?.top)) {
          return clampFabPos(parsed.left, parsed.top);
        }
      }
    } catch (_err) {}
    const w = window.innerWidth || 390;
    const h = window.innerHeight || 844;
    return clampFabPos(w - 66, h - 130);
  }

  function saveFabPos(pos) {
    try {
      localStorage.setItem(FAB_POS_KEY, JSON.stringify(pos));
    } catch (_err) {}
  }

  function resetFloatingBallPosition() {
    const w = window.innerWidth || 390;
    const h = window.innerHeight || 844;
    const pos = clampFabPos(w - 66, h - 130);
    saveFabPos(pos);
    const fab = document.getElementById('stcl_fab');
    if (fab) {
      fab.style.left = `${pos.left}px`;
      fab.style.top = `${pos.top}px`;
    }
  }

  function mountFloatingBall() {
    const settings = getSettings();
    const existing = document.getElementById('stcl_fab');
    if (settings.showFloatingBall === false) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;

    const fab = el('button', 'stcl-fab');
    fab.id = 'stcl_fab';
    fab.type = 'button';
    fab.title = '打开绘卷坊控制中心（长按可拖动位置）';
    fab.setAttribute('aria-label', '打开绘卷坊控制中心');
    fab.appendChild(el('span', 'stcl-fab-glyph', '绘'));

    const initPos = loadFabPos();
    fab.style.left = `${initPos.left}px`;
    fab.style.top = `${initPos.top}px`;

    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let baseLeft = initPos.left;
    let baseTop = initPos.top;

    fab.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      baseLeft = parseFloat(fab.style.left) || initPos.left;
      baseTop = parseFloat(fab.style.top) || initPos.top;
      fab.classList.add('dragging');
      try {
        fab.setPointerCapture(e.pointerId);
      } catch (_err) {}
    });

    fab.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.hypot(dx, dy) >= 8) moved = true;
      if (!moved) return;
      const next = clampFabPos(baseLeft + dx, baseTop + dy);
      fab.style.left = `${next.left}px`;
      fab.style.top = `${next.top}px`;
    });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      fab.classList.remove('dragging');
      try {
        if (e.pointerId !== undefined) fab.releasePointerCapture(e.pointerId);
      } catch (_err) {}
      if (moved) {
        saveFabPos(clampFabPos(parseFloat(fab.style.left) || baseLeft, parseFloat(fab.style.top) || baseTop));
      } else {
        openControlCenterModal('chars');
      }
    };

    fab.addEventListener('pointerup', endDrag);
    fab.addEventListener('pointercancel', endDrag);

    window.addEventListener('resize', () => {
      const liveFab = document.getElementById('stcl_fab');
      if (!liveFab) return;
      const next = clampFabPos(parseFloat(liveFab.style.left) || 0, parseFloat(liveFab.style.top) || 0);
      liveFab.style.left = `${next.left}px`;
      liveFab.style.top = `${next.top}px`;
    });

    document.body.appendChild(fab);
  }

  function renderVaultList(container, summaryBadge) {
    container.replaceChildren();
    const settings = getSettings();
    const cardKey = getActiveCharKey();
    const enabledSet = new Set(getCardEnabledIds(cardKey));
    const vault = settings.characterVault || [];

    const updateSummary = () => {
      if (!summaryBadge) return;
      const activeCount = vault.filter((c) => getCardEnabledIds(cardKey).includes(c.id)).length;
      summaryBadge.textContent = `仓库共 ${vault.length} 位 · 本卡已启用 ${activeCount} 位`;
      summaryBadge.className = `stcl-badge ${activeCount > 0 ? 'ok' : 'warn'}`;
    };
    updateSummary();

    if (vault.length === 0) {
      container.appendChild(
        el('div', 'stcl-empty', '角色卷宗尚无记录。可点上方「新建角色」手填，或展开下方「从世界书提取角色」。')
      );
      return [];
    }

    const saveCallbacks = [];

    vault.forEach((item) => {
      const card = el('div', 'stcl-char-vault-item');

      // Row 1: 角色名 + 状态标签
      const topRow = el('div', 'stcl-char-top');
      const nameInput = isolateField(el('input', 'stcl-input'));
      nameInput.placeholder = '角色姓名';
      nameInput.value = item.name || '';
      nameInput.setAttribute('aria-label', '角色姓名');

      const saveState = el('span', 'stcl-pill pos', '已保存');
      topRow.append(nameInput, saveState);

      // Row 2: 别名 + 镜头外貌描写
      const fieldsWrap = el('div', 'stcl-char-fields');

      const aliasField = el('div', 'stcl-field');
      aliasField.appendChild(el('label', 'stcl-label', '识别别名（逗号隔开，如：师尊, 宫主）'));
      const aliasInput = isolateField(el('input', 'stcl-input'));
      aliasInput.placeholder = '用于从剧情正文自动识别人物身份';
      aliasInput.value = Array.isArray(item.aliases) ? item.aliases.join(', ') : '';
      aliasField.appendChild(aliasInput);

      const appField = el('div', 'stcl-field');
      appField.appendChild(el('label', 'stcl-label', '镜头外貌描写（60~90字，只写可拍摄特征）'));
      const appInput = isolateField(el('textarea', 'stcl-textarea'));
      appInput.placeholder = '年龄感、脸型眉眼、发色发型、肤色体态、日常服饰等客观视觉描写';
      appInput.value = item.appearance || '';
      appField.appendChild(appInput);

      fieldsWrap.append(aliasField, appField);

      // Row 3: 本卡启用开关 + 删除 / 保存动作
      const footRow = el('div', 'stcl-char-foot');
      const enableLbl = el('label', 'stcl-switch-label');
      const enableCb = document.createElement('input');
      enableCb.type = 'checkbox';
      enableCb.className = 'stcl-switch';
      enableCb.checked = enabledSet.has(item.id);
      enableCb.addEventListener('change', () => {
        setCharEnabledForCard(item.id, enableCb.checked, cardKey);
        updateSummary();
      });
      enableLbl.append(enableCb, document.createTextNode('本卡启用'));

      const actionWrap = el('div', 'stcl-char-actions');
      const delBtn = el('button', 'stcl-btn stcl-btn-danger stcl-btn-sm', '删除');
      delBtn.type = 'button';
      const saveBtn = el('button', 'stcl-btn stcl-btn-primary stcl-btn-sm', '保存');
      saveBtn.type = 'button';

      let armedDelete = false;
      let delTimer = null;

      const markDirty = () => {
        saveState.textContent = '待保存';
        saveState.className = 'stcl-pill warn';
      };
      nameInput.addEventListener('input', markDirty);
      aliasInput.addEventListener('input', markDirty);
      appInput.addEventListener('input', markDirty);

      const commitSave = (silentToast = false) => {
        saveVaultCharacter({
          id: item.id,
          name: nameInput.value,
          aliases: aliasInput.value,
          appearance: appInput.value,
        });
        saveState.textContent = '已保存';
        saveState.className = 'stcl-pill pos';
        if (!silentToast) {
          window.toastr?.success?.(`已保存角色「${nameInput.value.trim() || '未命名角色'}」`);
        }
      };

      saveCallbacks.push(commitSave);
      saveBtn.addEventListener('click', () => commitSave(false));

      delBtn.addEventListener('click', () => {
        if (!armedDelete) {
          armedDelete = true;
          delBtn.textContent = '确认删除';
          delBtn.classList.add('armed');
          delTimer = setTimeout(() => {
            armedDelete = false;
            delBtn.textContent = '删除';
            delBtn.classList.remove('armed');
          }, 3000);
          return;
        }
        if (delTimer) clearTimeout(delTimer);
        deleteVaultCharacter(item.id);
        renderVaultList(container, summaryBadge);
        window.toastr?.info?.(`已删除角色「${item.name}」`);
      });

      actionWrap.append(delBtn, saveBtn);
      footRow.append(enableLbl, actionWrap);
      card.append(topRow, fieldsWrap, footRow);
      container.appendChild(card);
    });

    return saveCallbacks;
  }

  function openControlCenterModal(initialTab = 'chars') {
    const existing = document.getElementById('stcl_panel_backdrop');
    if (existing) existing.remove();

    const settings = getSettings();
    const backdrop = el('div', 'stcl-panel-backdrop');
    backdrop.id = 'stcl_panel_backdrop';

    const panel = el('div', 'stcl-panel');
    panel.addEventListener('click', (e) => e.stopPropagation());

    const head = el('div', 'stcl-panel-head');
    const brand = el('div', 'stcl-brand');
    const seal = el('span', 'stcl-seal-mark', '绘');
    seal.setAttribute('aria-hidden', 'true');
    const titleWrap = el('div', 'stcl-panel-title-wrap');
    const h1 = el('h1', 'stcl-panel-title', '绘卷坊');
    titleWrap.append(
      h1,
      el('div', 'stcl-panel-sub', `当前角色卡：${getActiveCharKey()}`)
    );
    brand.append(seal, titleWrap);
    const closeBtn = el('button', 'stcl-modal-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '关闭控制中心');
    head.append(brand, closeBtn);

    const closeModal = () => {
      refreshOpenVaultUi = null;
      backdrop.remove();
    };
    closeBtn.addEventListener('click', closeModal);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });

    // --- 4 标签页导航 ---
    const tabsBar = el('div', 'stcl-tabs');
    tabsBar.setAttribute('role', 'tablist');
    const body = el('div', 'stcl-panel-body');

    const tabDefs = [
      { id: 'chars', label: '角色卷宗' },
      { id: 'llm', label: '轻量编导' },
      { id: 'comfy', label: '电脑画坊' },
      { id: 'diag', label: '设置日志' },
    ];
    const tabBtns = {};
    const tabPanes = {};

    const switchTab = (tabId) => {
      for (const def of tabDefs) {
        const active = def.id === tabId;
        tabBtns[def.id].classList.toggle('active', active);
        tabBtns[def.id].setAttribute('aria-selected', active ? 'true' : 'false');
        tabPanes[def.id].hidden = !active;
      }
      if (tabId === 'diag') refreshDiagView();
    };

    for (const def of tabDefs) {
      const btn = el('button', 'stcl-tab-btn', def.label);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.addEventListener('click', () => switchTab(def.id));
      tabBtns[def.id] = btn;
      tabsBar.appendChild(btn);

      const pane = el('div', 'stcl-tab-pane');
      pane.hidden = true;
      tabPanes[def.id] = pane;
      body.appendChild(pane);
    }

    // =====================================================
    // Tab 1: 角色卷宗（跨卡复用 + 编辑保存 + 折叠世界书提取）
    // =====================================================
    const paneChars = tabPanes.chars;
    const toolbar = el('div', 'stcl-toolbar');
    const summaryBadge = el('div', 'stcl-badge', '');
    const vaultActionRow = el('div', 'stcl-btn-row');
    const addCharBtn = el('button', 'stcl-btn stcl-btn-primary', '新建角色');
    addCharBtn.type = 'button';
    const saveAllBtn = el('button', 'stcl-btn', '保存全部');
    saveAllBtn.type = 'button';
    vaultActionRow.append(addCharBtn, saveAllBtn);
    toolbar.append(summaryBadge, vaultActionRow);

    const vaultListBox = el('div', 'stcl-char-list');
    let currentSaveCallbacks = [];
    const syncVaultView = () => {
      currentSaveCallbacks = renderVaultList(vaultListBox, summaryBadge);
    };
    refreshOpenVaultUi = syncVaultView;

    addCharBtn.addEventListener('click', () => {
      saveVaultCharacter({ name: '新角色', aliases: [], appearance: '' }, { enableForCurrentCard: true });
      syncVaultView();
      const firstInput = vaultListBox.querySelector('.stcl-input');
      if (firstInput) {
        firstInput.focus();
        firstInput.select?.();
      }
    });

    saveAllBtn.addEventListener('click', () => {
      currentSaveCallbacks.forEach((fn) => fn(true));
      window.toastr?.success?.(`已保存全部 ${currentSaveCallbacks.length} 位角色档案`);
    });

    // 折叠世界书提取区
    const wbDetails = el('details', 'stcl-collapsible');
    const wbSummary = el('summary', '', '从世界书提取新角色档案');
    const wbInner = el('div', 'stcl-collapsible-body');

    const wbControlRow = el('div', 'stcl-btn-row');
    const loadWbBtn = el('button', 'stcl-btn', '读取当前角色世界书');
    loadWbBtn.type = 'button';
    const extractBtn = el('button', 'stcl-btn stcl-btn-primary', '提取所选角色形象');
    extractBtn.type = 'button';
    wbControlRow.append(loadWbBtn, extractBtn);

    const wbSelect = isolateField(el('select', 'stcl-select'));
    const wbEntriesBox = el('div', 'stcl-wb-list');
    wbEntriesBox.textContent = '点“读取当前角色世界书”后勾选要提炼的角色条目';
    const charStatus = mkStatusBox('');

    const renderSelectedWbEntries = async () => {
      const idx = Number(wbSelect.value);
      const src = wbCacheSources[idx];
      wbEntriesBox.replaceChildren();
      if (!src) return;
      if (!src.entries && src.worldName) {
        wbEntriesBox.textContent = '正在加载世界书条目...';
        const loaded = await fetchWorldbookByName(src.worldName);
        src.entries = loaded?.entries ? (Array.isArray(loaded.entries) ? loaded.entries : Object.values(loaded.entries)) : [];
        wbEntriesBox.replaceChildren();
      }
      if (!src.entries || src.entries.length === 0) {
        wbEntriesBox.textContent = '该世界书没有可读取的条目。';
        return;
      }
      src.entries.forEach((entry, eIdx) => {
        const row = el('label', 'stcl-wb-item');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.dataset.wbEntryIdx = String(eIdx);
        cb.checked = !isLikelyRuleEntry(entry);
        const title = entry.comment || entry.name || entry.title || `条目 #${eIdx + 1}`;
        const tag = isLikelyRuleEntry(entry) ? ' [规则/系统]' : '';
        row.append(cb, document.createTextNode(`${title}${tag}`));
        wbEntriesBox.appendChild(row);
      });
    };

    wbSelect.addEventListener('change', renderSelectedWbEntries);
    loadWbBtn.addEventListener('click', async () => {
      loadWbBtn.disabled = true;
      loadWbBtn.textContent = '读取中...';
      try {
        wbCacheSources = await discoverAvailableWorldbooks();
        wbSelect.replaceChildren();
        if (wbCacheSources.length === 0) {
          wbEntriesBox.textContent = '未检测到当前角色绑定或内置的世界书，请先打开一张角色卡。';
          return;
        }
        wbCacheSources.forEach((src, i) => {
          const opt = document.createElement('option');
          opt.value = String(i);
          opt.textContent = src.label;
          wbSelect.appendChild(opt);
        });
        await renderSelectedWbEntries();
      } finally {
        loadWbBtn.disabled = false;
        loadWbBtn.textContent = '读取当前角色世界书';
      }
    });

    extractBtn.addEventListener('click', async () => {
      const src = wbCacheSources[Number(wbSelect.value)];
      if (!src || !Array.isArray(src.entries)) {
        const msg = '请先点“读取当前角色世界书”并选中一份世界书';
        charStatus.set(msg, 'err');
        window.toastr?.warning?.(msg);
        return;
      }
      const checkedIndices = Array.from(wbEntriesBox.querySelectorAll('input[type="checkbox"]:checked'))
        .map((c) => Number(c.dataset.wbEntryIdx));
      if (checkedIndices.length === 0) {
        const msg = '请至少勾选 1 条角色设定条目';
        charStatus.set(msg, 'err');
        window.toastr?.warning?.(msg);
        return;
      }
      const entryTitles = [];
      const combinedEntries = checkedIndices
        .map((i) => {
          const entry = src.entries[i];
          const title = entry.comment || entry.name || `条目${i + 1}`;
          entryTitles.push(title);
          const cleaned = cleanWorldbookEntryText(entry.content || '');
          return `=== ${title} ===\n${cleaned.slice(0, 4500)}`;
        })
        .join('\n\n');

      extractBtn.disabled = true;
      extractBtn.textContent = '提炼中...';
      charStatus.set(`正在把选中的 ${checkedIndices.length} 条设定发给轻量模型提取角色形象...`);
      recordDiag({
        stage: `提炼角色形象（选中 ${checkedIndices.length} 条）`,
        cleanedPreview: `勾选条目：${entryTitles.join('、')}\n总字数：${combinedEntries.length}\n\n${combinedEntries.slice(0, 500)}`,
        llmRaw: '',
        status: '请求轻量模型中...',
      });

      try {
        const raw = await callLightweightLlm(
          settings.charExtractSystemPrompt || DEFAULT_CHAR_EXTRACT_PROMPT,
          combinedEntries
        );
        recordDiag({ llmRaw: raw.slice(0, 900) });

        const parsed = parseLlmJson(raw);
        const list = normalizeExtractedCharacters(parsed);
        if (list.length === 0) {
          throw new Error(`模型返回中未找到有效角色外貌字段（原文前 120 字：${raw.slice(0, 120)}）`);
        }

        const existingByName = new Map(
          settings.characterVault.map((c) => [String(c.name || '').trim().toLowerCase(), c])
        );
        for (const item of list) {
          const matched = existingByName.get(item.name.trim().toLowerCase());
          saveVaultCharacter(
            {
              id: matched?.id,
              name: item.name,
              aliases: item.aliases,
              appearance: item.appearance,
            },
            { enableForCurrentCard: true }
          );
        }
        syncVaultView();
        const okMsg = `提取成功：已存入卷宗并启用 ${list.length} 位角色，可直接在上方修改后点保存。`;
        charStatus.set(okMsg, 'ok');
        recordDiag({ status: okMsg });
        window.toastr?.success?.(`已存入卷宗并启用 ${list.length} 位角色`);
      } catch (err) {
        const errMsg = `提取失败：${err.message || err}`;
        charStatus.set(`${errMsg}\n（请确认“轻量编导”页已填好地址并测试连接通过）`, 'err');
        recordDiag({ status: errMsg });
        window.toastr?.error?.(errMsg);
      } finally {
        extractBtn.disabled = false;
        extractBtn.textContent = '提取所选角色形象';
      }
    });

    wbInner.append(wbControlRow, wbSelect, wbEntriesBox, charStatus.box);
    wbDetails.append(wbSummary, wbInner);
    paneChars.append(
      toolbar,
      el('div', 'stcl-hint', '所有角色跨角色卡通用。打开“本卡启用”的档案会在生图时按人名匹配；修改外貌后记得点击保存。'),
      vaultListBox,
      wbDetails
    );
    syncVaultView();

    // =====================================================
    // Tab 2: 轻量模型
    // =====================================================
    const paneLlm = tabPanes.llm;
    const llmTransWrap = el('div', 'stcl-field');
    llmTransWrap.appendChild(el('label', 'stcl-label', '连接方式'));
    const llmTransSelect = isolateField(el('select', 'stcl-select'));
    [
      ['st_proxy', '酒馆后端转发 (/api/backends/chat-completions/*) — 手机端推荐，防跨域'],
      ['direct', '浏览器直连 (OpenAI /v1/models & /chat/completions)'],
    ].forEach(([val, lbl]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = lbl;
      llmTransSelect.appendChild(opt);
    });
    llmTransSelect.value = settings.llmTransport || 'st_proxy';
    llmTransSelect.addEventListener('change', () => {
      settings.llmTransport = llmTransSelect.value;
      saveSettings();
    });
    llmTransWrap.appendChild(llmTransSelect);

    const llmStatus = mkStatusBox('');
    const modelSelectWrap = el('div', 'stcl-field');
    modelSelectWrap.appendChild(el('label', 'stcl-label', '已拉取模型下拉选择'));
    const modelSelect = isolateField(el('select', 'stcl-select'));
    modelSelectWrap.appendChild(modelSelect);

    const modelInputField = mkInputField(
      '当前使用模型名（可从上方拉取选择，也可直接手填）',
      'text',
      '例如: gemini-2.5-flash-lite / gpt-4o-mini',
      settings.llmModel,
      (v) => {
        settings.llmModel = v.trim();
        if (Array.from(modelSelect.options).some((o) => o.value === settings.llmModel)) {
          modelSelect.value = settings.llmModel;
        }
        saveSettings();
      }
    );

    const populateModelSelect = (models) => {
      modelSelect.replaceChildren();
      if (!Array.isArray(models) || models.length === 0) {
        const emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.textContent = '（点击下方“拉取模型列表”获取可用模型）';
        modelSelect.appendChild(emptyOpt);
        return;
      }
      models.forEach((m) => {
        const opt = document.createElement('option');
        opt.value = m;
        opt.textContent = m;
        modelSelect.appendChild(opt);
      });
      if (settings.llmModel && models.includes(settings.llmModel)) {
        modelSelect.value = settings.llmModel;
      } else if (models.length > 0) {
        modelSelect.value = models[0];
        if (!settings.llmModel) {
          settings.llmModel = models[0];
          modelInputField.inp.value = models[0];
          saveSettings();
        }
      }
    };
    populateModelSelect(settings.cachedModels);

    modelSelect.addEventListener('change', () => {
      if (!modelSelect.value) return;
      settings.llmModel = modelSelect.value;
      modelInputField.inp.value = modelSelect.value;
      saveSettings();
    });

    const llmBtnRow = el('div', 'stcl-btn-row');
    const fetchModelsBtn = el('button', 'stcl-btn stcl-btn-primary', '拉取模型列表');
    fetchModelsBtn.type = 'button';
    const testLlmBtn = el('button', 'stcl-btn', '测试连接');
    testLlmBtn.type = 'button';
    llmBtnRow.append(fetchModelsBtn, testLlmBtn);

    const runFetchModels = async (silentOnMissing = false) => {
      if (!settings.llmBaseUrl || (!settings.llmApiKey && silentOnMissing)) return;
      fetchModelsBtn.disabled = true;
      fetchModelsBtn.textContent = '拉取中...';
      llmStatus.set('正在连接接口拉取模型列表...');
      try {
        const list = await fetchLlmModels();
        populateModelSelect(list);
        if (settings.llmModel) modelInputField.inp.value = settings.llmModel;
        llmStatus.set(`已拉取 ${list.length} 个模型，当前使用：${settings.llmModel || list[0]}`, 'ok');
        window.toastr?.success?.(`成功拉取 ${list.length} 个模型`);
      } catch (err) {
        llmStatus.set(`拉取模型失败：${err.message || err}`, 'err');
        if (!silentOnMissing) window.toastr?.error?.(`拉取模型失败: ${err.message || err}`);
      } finally {
        fetchModelsBtn.disabled = false;
        fetchModelsBtn.textContent = '拉取模型列表';
      }
    };

    const maybeAutoFetchModels = () => {
      if (settings.llmBaseUrl && settings.llmApiKey && (!settings.cachedModels || settings.cachedModels.length === 0)) {
        runFetchModels(true);
      }
    };

    fetchModelsBtn.addEventListener('click', () => runFetchModels(false));
    testLlmBtn.addEventListener('click', async () => {
      testLlmBtn.disabled = true;
      testLlmBtn.textContent = '测试中...';
      llmStatus.set('正在发送极简连通测试...');
      try {
        const reply = await callLightweightLlm('只回复 OK 两个字母。', 'ping');
        llmStatus.set(`已连通外部模型（返回：${reply.slice(0, 40)}）`, 'ok');
      } catch (err) {
        llmStatus.set(`外部模型测试失败：${err.message || err}`, 'err');
      } finally {
        testLlmBtn.disabled = false;
        testLlmBtn.textContent = '测试连接';
      }
    });

    const baseUrlField = mkInputField('API Base URL（OpenAI 兼容地址）', 'text', 'https://api.openai.com/v1', settings.llmBaseUrl, (v) => {
      settings.llmBaseUrl = v.trim();
      saveSettings();
      maybeAutoFetchModels();
    });
    const apiKeyField = mkInputField('API Key（仅存本机浏览器，不上传仓库）', 'password', 'sk-...', settings.llmApiKey, (v) => {
      settings.llmApiKey = v.trim();
      saveSettings();
      maybeAutoFetchModels();
    });

    // 高级：防畸形指令与恢复默认
    const promptDetails = el('details', 'stcl-collapsible');
    promptDetails.appendChild(el('summary', '', '高级：防畸形生图系统指令（内置 Z-Image 优化）'));
    const promptInner = el('div', 'stcl-collapsible-body');
    const resetPromptBtn = el('button', 'stcl-btn', '恢复最新防畸形默认指令');
    resetPromptBtn.type = 'button';

    const slotPromptField = mkInputField(
      '生成插图按钮提示词的系统指令（已含景别与身体部位一致约束）',
      'textarea',
      '',
      settings.slotPlanSystemPrompt,
      (v) => {
        settings.slotPlanSystemPrompt = v;
        saveSettings();
      },
      'stcl-textarea'
    );
    const charPromptField = mkInputField(
      '提取世界书角色外貌的系统指令',
      'textarea',
      '',
      settings.charExtractSystemPrompt,
      (v) => {
        settings.charExtractSystemPrompt = v;
        saveSettings();
      },
      'stcl-textarea'
    );

    resetPromptBtn.addEventListener('click', () => {
      settings.slotPlanSystemPrompt = DEFAULT_SLOT_PLAN_PROMPT;
      settings.charExtractSystemPrompt = DEFAULT_CHAR_EXTRACT_PROMPT;
      slotPromptField.inp.value = DEFAULT_SLOT_PLAN_PROMPT;
      charPromptField.inp.value = DEFAULT_CHAR_EXTRACT_PROMPT;
      saveSettings();
      window.toastr?.success?.('已恢复最新防畸形默认系统指令');
    });

    promptInner.append(resetPromptBtn, slotPromptField.wrap, charPromptField.wrap);
    promptDetails.appendChild(promptInner);

    const llmCard = el('div', 'stcl-surface-card');
    llmCard.append(
      llmTransWrap,
      baseUrlField.wrap,
      apiKeyField.wrap,
      llmBtnRow,
      modelSelectWrap,
      modelInputField.wrap,
      llmStatus.box
    );
    paneLlm.append(llmCard, promptDetails);

    // =====================================================
    // Tab 3: 电脑生图
    // =====================================================
    const paneComfy = tabPanes.comfy;
    const comfyUrlField = mkInputField('电脑 ComfyUI 局域网地址', 'text', 'http://192.168.1.100:8188', settings.comfyUrl, (v) => {
      settings.comfyUrl = v.trim();
      saveSettings();
    });

    const comfyTransWrap = el('div', 'stcl-field');
    comfyTransWrap.appendChild(el('label', 'stcl-label', '连接方式'));
    const comfyTransSelect = isolateField(el('select', 'stcl-select'));
    [
      ['st_proxy', '酒馆后端转发 (/api/sd/comfy/generate) — 手机端推荐，防跨域拦截'],
      ['direct', '浏览器直连 (POST /prompt)'],
    ].forEach(([val, lbl]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = lbl;
      comfyTransSelect.appendChild(opt);
    });
    comfyTransSelect.value = settings.comfyTransport || 'st_proxy';
    comfyTransSelect.addEventListener('change', () => {
      settings.comfyTransport = comfyTransSelect.value;
      saveSettings();
    });
    comfyTransWrap.appendChild(comfyTransSelect);

    const comfyStatus = mkStatusBox('');
    const testComfyBtn = el('button', 'stcl-btn stcl-btn-primary', '测试电脑 ComfyUI 连接');
    testComfyBtn.type = 'button';
    testComfyBtn.addEventListener('click', async () => {
      testComfyBtn.disabled = true;
      testComfyBtn.textContent = '检测中...';
      comfyStatus.set('正在检测电脑 ComfyUI 连通性...');
      try {
        const msg = await testComfyConnection();
        comfyStatus.set(`已连通：${msg}`, 'ok');
        window.toastr?.success?.(msg);
      } catch (err) {
        const errMsg = `连接失败：${err.message || err}\n请确认：1) 电脑 ComfyUI 已启动且启动参数带 --listen；2) 电脑与手机在同一局域网且防火墙放行 8188 端口；3) 地址未漏掉端口号。`;
        comfyStatus.set(errMsg, 'err');
        window.toastr?.error?.(`ComfyUI 连接失败: ${err.message || err}`);
      } finally {
        testComfyBtn.disabled = false;
        testComfyBtn.textContent = '测试电脑 ComfyUI 连接';
      }
    });

    const wfField = mkInputField(
      'ComfyUI API 工作流 JSON（只替换 "%prompt%" 和 "%seed%"）',
      'textarea',
      '点下方“导入工作流 JSON”或直接粘贴 API 格式 JSON',
      settings.workflowJson,
      (v) => {
        settings.workflowJson = v.trim();
        saveSettings();
      },
      'stcl-textarea stcl-textarea-code'
    );
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.style.display = 'none';
    const importWfBtn = el('button', 'stcl-btn', '导入工作流 JSON');
    importWfBtn.type = 'button';
    importWfBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || '').trim();
        try {
          const obj = JSON.parse(text);
          if (Array.isArray(obj?.nodes)) {
            window.toastr?.warning?.('这是普通画布工作流，请在 ComfyUI 中点击“导出(API格式)”后再导入');
            return;
          }
          if (!text.includes('"%prompt%"')) {
            window.toastr?.warning?.('未在该工作流中检测到 "%prompt%"，请把正面提示词节点的 text 改成 "%prompt%"');
          } else {
            window.toastr?.success?.('工作流导入并保存成功');
          }
          settings.workflowJson = text;
          wfField.inp.value = text;
          saveSettings();
        } catch (err) {
          window.toastr?.error?.(`JSON 解析失败: ${err.message}`);
        }
      };
      reader.readAsText(file, 'utf8');
      fileInput.value = '';
    });

    const comfyBtnRow = el('div', 'stcl-btn-row');
    comfyBtnRow.append(testComfyBtn, importWfBtn, fileInput);

    const comfyCard = el('div', 'stcl-surface-card');
    comfyCard.append(
      comfyUrlField.wrap,
      comfyTransWrap,
      comfyBtnRow,
      comfyStatus.box,
      el('div', 'stcl-hint', '提示：电脑端工作流参数由你自行掌控（Turbo 类写实模型建议步数设为 10、CFG=1，避免过度迭代）。'),
      wfField.wrap
    );
    paneComfy.append(comfyCard);

    // =====================================================
    // Tab 4: 设置日志
    // =====================================================
    const paneDiag = tabPanes.diag;
    paneDiag.appendChild(
      mkCheck('启用插件（段落插图按钮）', settings.enabled, (v) => {
        settings.enabled = v;
        saveSettings();
        renderAllDisplayedMessages();
      }).row
    );
    paneDiag.appendChild(
      mkCheck('显示页面右下角悬浮印章（关闭后可从酒馆扩展栏重置）', settings.showFloatingBall !== false, (v) => {
        settings.showFloatingBall = v;
        saveSettings();
        mountFloatingBall();
      }).row
    );
    paneDiag.appendChild(
      mkCheck('在未分析消息底部显示“分析本楼段落”按钮（推荐）', settings.showBottomAnalyzeBtn, (v) => {
        settings.showBottomAnalyzeBtn = v;
        saveSettings();
        renderAllDisplayedMessages();
      }).row
    );
    paneDiag.appendChild(
      mkCheck('AI 回复完自动调用轻量模型分析（默认关闭，仅手动点击）', settings.autoAnalyzeOnReply, (v) => {
        settings.autoAnalyzeOnReply = v;
        saveSettings();
      }).row
    );
    paneDiag.appendChild(
      mkCheck('分析时附带上一轮末尾 200 字（保持地点与衣着连贯）', settings.includePrevContext, (v) => {
        settings.includePrevContext = v;
        saveSettings();
      }).row
    );
    paneDiag.appendChild(
      mkInputField('额外正文清洗正则（可选，每行一条，过滤特殊卡代码）', 'textarea', '例如: <MyCustomHud>[\\s\\S]*?<\\/MyCustomHud>', settings.customStripPatterns, (v) => {
        settings.customStripPatterns = v;
        saveSettings();
      }, 'stcl-textarea stcl-textarea-code').wrap
    );

    paneDiag.appendChild(el('div', 'stcl-section-title', '最近一次调试记录（排错用，不含密钥）'));
    diagBoxEl = el('pre', 'stcl-diag-box');
    refreshDiagView();
    paneDiag.appendChild(diagBoxEl);

    panel.append(head, tabsBar, body);
    backdrop.appendChild(panel);
    document.body.appendChild(backdrop);

    switchTab(initialTab);
  }

  function buildMinimalExtensionEntry() {
    if (document.getElementById('stcl_settings_root')) return;
    const host = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings');
    if (!host) return;

    const settings = getSettings();
    const root = el('div', 'stcl-settings');
    root.id = 'stcl_settings_root';

    const drawer = el('div', 'inline-drawer');
    const toggle = el('div', 'inline-drawer-toggle inline-drawer-header');
    const titleB = el('b', '', '绘卷坊 · ComfyUI 段落插图 (st-comfy-lite v1.3.0)');
    const icon = el('div', 'inline-drawer-icon fa-solid fa-circle-chevron-down down');
    toggle.append(titleB, icon);

    const content = el('div', 'inline-drawer-content');
    const card = el('div', 'stcl-drawer-card');
    const hint = el(
      'div',
      'stcl-hint',
      '设置项与角色卷宗已收拢至页面右下角悬浮印章中，点按印章即可打开绘卷坊控制中心。'
    );
    const btnRow = el('div', 'stcl-btn-row');

    const openBtn = el('button', 'stcl-btn stcl-btn-primary', '打开绘卷坊面板');
    openBtn.type = 'button';
    openBtn.addEventListener('click', () => openControlCenterModal('chars'));

    const resetBallBtn = el('button', 'stcl-btn', '显示/重置悬浮印章');
    resetBallBtn.type = 'button';
    resetBallBtn.addEventListener('click', () => {
      settings.showFloatingBall = true;
      saveSettings();
      resetFloatingBallPosition();
      mountFloatingBall();
      window.toastr?.success?.('已显示并重置悬浮印章到右下角');
    });

    btnRow.append(openBtn, resetBallBtn);
    card.append(hint, btnRow);
    content.append(card);
    drawer.append(toggle, content);
    root.appendChild(drawer);
    host.appendChild(root);
  }

  // =========================================================================
  // 事件监听与幂等初始化
  // =========================================================================

  function onChatChanged() {
    if (typeof refreshOpenVaultUi === 'function') {
      refreshOpenVaultUi();
    }
    const subEl = document.querySelector('#stcl_panel_backdrop .stcl-panel-sub');
    if (subEl) subEl.textContent = `当前角色卡标识：${getActiveCharKey()}`;
    scheduleRenderAll();
  }

  function scheduleAutoAnalyze(mesId) {
    const settings = getSettings();
    if (!settings.enabled || !settings.autoAnalyzeOnReply) return;
    if (!Number.isInteger(mesId) || mesId < 0) return;

    if (autoAnalyzeTimer) clearTimeout(autoAnalyzeTimer);
    autoAnalyzeTimer = setTimeout(() => {
      autoAnalyzeTimer = null;
      if (isGeneratingFlag) return;
      analyzeMessageSlots(mesId, { force: false });
    }, 450);
  }

  function initOnce() {
    if (initialized) return;
    initialized = true;

    const ctx = getCtx();
    getSettings();
    buildMinimalExtensionEntry();
    mountFloatingBall();
    scheduleRenderAll();

    const { eventSource, event_types } = ctx;
    if (eventSource && event_types) {
      eventSource.on(event_types.GENERATION_STARTED, () => {
        isGeneratingFlag = true;
      });
      eventSource.on(event_types.GENERATION_STOPPED, () => {
        isGeneratingFlag = false;
      });
      eventSource.on(event_types.GENERATION_ENDED, () => {
        isGeneratingFlag = false;
        const lastIdx = (getCtx().chat?.length || 0) - 1;
        if (lastIdx >= 0) scheduleAutoAnalyze(lastIdx);
      });
      eventSource.on(event_types.MESSAGE_RECEIVED, (mesId) => {
        if (!isGeneratingFlag) scheduleAutoAnalyze(Number(mesId));
      });
      eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, (mesId) => {
        const id = Number(mesId);
        renderMessageSlots(id);
        if (!isGeneratingFlag && id === (getCtx().chat?.length || 0) - 1) {
          scheduleAutoAnalyze(id);
        }
      });
      eventSource.on(event_types.MESSAGE_UPDATED, (mesId) => {
        renderMessageSlots(Number(mesId));
      });
      eventSource.on(event_types.MESSAGE_SWIPED, (mesId) => {
        renderMessageSlots(Number(mesId));
      });
      eventSource.on(event_types.CHAT_CHANGED, onChatChanged);
    }

    // 监听正文区域重绘（仅响应宿主真实变更，彻底忽略自身插入/移除引发的回调）
    const chatEl = document.getElementById('chat');
    if (chatEl && typeof MutationObserver !== 'undefined') {
      const isOwnNode = (node) =>
        node instanceof Element &&
        (node.matches('.stcl-slot, .stcl-trigger-bar, .stcl-floor-notice, [data-stcl-analyze]') ||
          Boolean(node.closest('.stcl-slot, .stcl-trigger-bar, .stcl-floor-notice')));

      const observer = new MutationObserver((mutations) => {
        if (isSelfRendering) return;
        const hasExternalChange = mutations.some((m) => {
          if (isOwnNode(m.target)) return false;
          const changedNodes = [...m.addedNodes, ...m.removedNodes];
          if (changedNodes.length > 0 && changedNodes.every(isOwnNode)) return false;
          return true;
        });
        if (hasExternalChange) scheduleRenderAll();
      });
      observer.observe(chatEl, { childList: true, subtree: true });
    }
  }

  if (typeof jQuery === 'function') {
    jQuery(initOnce);
  }
  try {
    const { eventSource, event_types } = getCtx();
    if (eventSource && event_types?.APP_READY) {
      eventSource.once(event_types.APP_READY, initOnce);
    }
  } catch (_err) {}
})();
