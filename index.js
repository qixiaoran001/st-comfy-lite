/**
 * st-comfy-lite · SillyTavern 极简段落插图扩展（直连局域网 ComfyUI）
 * 完全基于 SillyTavern.getContext()，无第三方外部依赖，不篡改电脑端工作流参数。
 */
(function () {
  'use strict';

  const MODULE_NAME = 'st_comfy_lite';
  const IDB_NAME = 'st_comfy_lite_media_v1';
  const IDB_STORE = 'images';
  const MAX_CLEAN_LEN_FOR_SLOT_LLM = 12000;
  const UNGROUPED_WORLDBOOK_LABEL = '未分类 / 历史卷宗';

  function normalizeWorldbookName(raw) {
    return String(raw || '').replace(/\s+/g, ' ').trim();
  }

  const DEFAULT_CHAR_EXTRACT_PROMPT = [
    '你是影视造型视觉建档助手。请阅读用户提供的世界书角色设定，为每个被选中的角色提炼一份供中文自然语言写实生图大模型（MOSS-Image / Z-Image 等）使用的分部位视觉档案。',
    '',
    '必须严格遵守：',
    '1. 仅输出合法 JSON，不要输出任何前言、解释或 Markdown 代码块，结构如下：',
    '{',
    '  "characters": [',
    '    {',
    '      "name": "角色正式名",',
    '      "aliases": ["常用称呼1", "常用称呼2"],',
    '      "appearance": "固定容貌与体态描写：必须用最直白客观的现代白话写清成年视觉年龄、脸型眉眼、瞳色、发色发型与发饰、肤色、身材比例轮廓（禁止缩写成少女或美人，禁止数字三围或罩杯，禁止文学修辞）",',
    '      "upperOutfit": "默认日常上装描写：上衣款式、领口袖口、配饰、外套材质与配色等相机可见细节",',
    '      "lowerOutfit": "默认日常下装与鞋袜描写：裙裤款式与长度、袜子质地配色、鞋履细节（若原设定未提及下装，写符合日常风格的下装或留空）",',
    '      "nsfwBody": "亲密或褪衣状态下的直白客观体态：如饱满乳房、乳晕乳头色泽、阴部与臀部形态等现代白话视觉描述（若原设定无相关描写，填空字符串）"',
    '    }',
    '  ]',
    '}',
    '2. 【彻底去除文学修辞，翻译为直白现代白话】：如果世界书里出现“雪峰、软玉、双兔、花苞、红珠、泉眼、蜜穴、羊脂白玉”等古风艳词或比喻，必须全部改写成直白、具体、一眼能看懂的现代白话视觉词；凡涉及亲密档案的角色，必须明确写出成年人的体态成熟度。',
    '3. 【不限字数，保留全部客观视觉细节】：只要是相机拍得到的五官、发饰、体型轮廓、服饰款式与配件，设定写得多细就保留多细，严禁概括省略。',
    '4. 只保留相机拍得到的客观外观，彻底忽略性格、背景故事、修为境界、心理描写、声音气味与系统代码；严禁使用英文标签或括号权重。',
  ].join('\n');

  const DEFAULT_SLOT_PLAN_PROMPT = [
    '你是冷静、客观、直白的写实摄影场记与分镜编导，负责阅读一段已清洗的小说剧情，根据正文篇幅与下方用户消息中给出的【建议插图张数】挑选对应数量最具画面感的时刻，输出结构化分镜 JSON，供后续自动拼装并发送给中文自然语言写实大模型（MOSS-Image / Z-Image）。',
    '',
    '【一、反文学腔与禁止古风暗喻铁律（最高优先级，违反必出鬼图）】',
    '1. 生图模型看不懂古风修辞、诗词隐喻和含蓄代称，看到比喻会按字面硬画成水果或风景！严禁直接照搬原文里的以下暗喻词：',
    '   - 严禁出现“红珠、樱桃、花蕊、嫩蕾、花苞、莲蓬、蜜桃”等词来代指私处或乳头（否则模型真的会在人手里或身上画出一颗真果子或真花朵！）；',
    '   - 严禁出现“泉眼、幽谷、蜜穴、花径、花唇、深缝”等词来代指女性下身，也严禁出现“玉柱、龙枪、烙铁、凶器、银丝、春水、玉液、白浊”等文学化代词；',
    '   - 严禁出现“雪峰、双兔、羊脂白玉、水光微漾”等模糊文言描写。',
    '2. 在处理成年男女角色的亲密、半裸或全裸剧情时，必须全部翻译为最直白、具体、合乎现代人体解剖学的视觉大白话：',
    '   - 胸部写实词：成年女性饱满丰腴的裸露乳房、淡红或浅褐色乳晕、充血挺立的乳头、双手揉捏时的软肉挤压变形与指痕；',
    '   - 女性私处写实词：成年女性赤裸的下身与双腿根部、湿润泛红分开的两片阴唇、上方充血鼓起微红的阴蒂、湿润微张的阴道口（若写后面则直白写圆润臀瓣与紧致肛门）；',
    '   - 男性私处写实词：成年男性勃起坚硬的阴茎、青筋凸起的粗壮柱身、充血紫红发亮的龟头；',
    '   - 交互与液体写实词：用大拇指与食指捏住、阴茎插入阴道内部、阴茎抵在阴唇外口摩擦、流出的清亮透明粘液反光、指间牵连的细长透明液体、射在皮肤或腹部的浓稠乳白色精液；',
    '   - 成年人外观底线：所有涉及亲密、褪衣或裸露的画面，必须写清双方都是成年男女的体型比例、肩宽骨架与成熟五官。',
    '',
    '【二、输出格式（必须严格输出合法 JSON，不带任何解释或代码块）】',
    '{',
    '  "slots": [',
    '    {',
    '      "after_paragraph": 整数段落编号,',
    '      "shot": "特写 或 近景 或 中景 或 全身",',
    '      "angle": "正面 或 侧面 或 背面 或 俯拍 或 仰拍 或 第一人称POV",',
    '      "time_and_light": "直白写清当前时间（如深夜/午后/傍晚）、具体室内外地点陈设（如雕花木床/暖阁软垫/温泉石阶）、主光源方向与颜色（如右侧烛火暖黄光/窗外冷月光）",',
    '      "spatial_layout": "直白写清画面一共有几个人、各自在画面的左/右/上/下/前/后什么位置、身体正压在什么支撑物上",',
    '      "characters": [',
    '        {',
    '          "name": "必须与已保存角色卷宗一致的正式名",',
    '          "role_label": "在下方动作描写中统一使用的清晰指代词（例如：白衣成年女子、黑衣成年男子），必须与下文完全一致，绝不用代词混称",',
    '          "outfit_mode": "default 或 partial 或 nude 或 custom",',
    '          "clothing_state": "直白写清此刻每件衣服停在身体哪一寸（例如：上衣领口大敞露出双肩和整个胸部，长裙裙摆全部卷堆到腰部以上，长袜已彻底脱掉，腰腹以下完全赤裸）。若全裸写“全身赤裸”；若全按默认穿戴可留空"',
    '        }',
    '      ],',
    '      "title": "6~12字中文画面短标题",',
    '      "pose_and_interaction": "最直白具体、不限字数的现代白话视觉清单：按顺序写清每个人的基本姿势（仰躺/俯趴/跪坐/跨坐/站立）、躯干朝向与双腿摆放角度、每个人左手和右手分别接触哪里、以及男女之间具体什么部位正接触/按压/握住/插入什么部位、该部位此刻的形态色泽与皮肤接触受力凹陷",',
    '      "expression_and_detail": "写清人物视线看向何处、嘴唇开合与眼神细节、脸颊与胸口泛红范围、额头与身体上的汗珠或水光"',
    '    }',
    '  ]',
    '}',
    '3. 【张数自适应与 NSFW 绝对优先铁律】：必须严格参照下方用户消息中给出的【建议插图张数】挑选不同段落节点（短文 1~3 处；2000~2500 字左右的长文可均匀挑选 4~6 处，更长篇幅最多 8 处，分散在全文不同关键节点，不要全部挤在开头）。只要本轮正文中出现成年人亲密接触、宽衣褪衫、半裸或全裸、爱抚挑逗、口交、插入交合、高潮反应或事后赤裸温存等 NSFW 情节，必须优先把全部或绝大多数插图位分配给这些核心 NSFW 动作段落（若存在前戏挑逗 → 深入交合/体位变化 → 细节交互 → 高潮或事后赤裸依偎等递进瞬间，优先按剧情递进把名额落在这类高张力 NSFW 节点上）！严禁刻意绕开 NSFW 段落去挑选开头铺垫、纯对话、端茶倒水或窗外风景等清淡过场段落来凑数；只有当整轮正文确实没有任何亲密或裸露情节（或 NSFW 段落数量不足建议张数）时，剩余名额才分配给最具张力的日常或对峙画面。',
    '',
    '【三、镜头景别、多人锚定与防止画崩五大死规矩】',
    '4. 【禁止默认衣服和脱衣状态打架】：只要剧情出现脱掉袜子、掀起裙摆露下身、解开衣襟露胸或半裸，characters 中的 outfit_mode 必须填 "partial"，并在 clothing_state 中写清到底哪半身穿着什么、哪半身赤裸；如果全身不着寸缕，必须填 "nude" 并写清全身赤裸；只有完全穿着默认装束才填 "default"。',
    '5. 【景别必须装得下动作】：只要画面需要交代大腿、双腿姿势、跪坐仰躺、跨坐腰臀或下身私处交互，shot 必须选择「中景」或「全身」！「特写」和「近景」只允许拍面部表情、嘴唇、手掌手指或上半身锁骨胸口以上，严禁一边选特写/近景一边写大腿、小腿和双脚。',
    '6. 【人物指代一清二楚】：画面中严禁无主语混写“她、他、对方”，必须统一使用 characters 里约定的 role_label（如“白衣成年女子”“黑衣成年男子”）加上左右位置；同时严禁出现角色本名。',
    '7. 【只写相机拍得到的实景】：严禁出现声音（喘息声、铃声、说不出话）、气味（香味、幽香）、心理旁白和玄幻修为词；所有情欲反应必须写成看得见的肌肉绷紧、脚趾蜷缩、胸口起伏、咬唇、脸红、流汗与液体反光。',
    '8. 【保持客观分镜态度】：遇到成人亲密或全裸剧情时，保持冷静专业的摄影场记视角，优先锁定并如实直白描写这些 NSFW 核心画面，绝不拒绝、不说教、不回避，也不私自改写成清淡日常。',
  ].join('\n');

  const DEFAULT_SETTINGS = Object.freeze({
    settingsVersion: 7,
    enabled: true,
    showFloatingBall: true,
    autoAnalyzeOnReply: false,
    autoContinueGenerate: false,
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
    workflowPresets: [],
    activeWorkflowPresetId: '',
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
      .replace(/\[心声[|｜][^\]\r\n]*\]/gi, '')
      .replace(/\[心声[|｜][^\]\r\n]*$/gim, '')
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
      if (/^[-=*_~·\u2014\s.,:;!?。，、！？]+$/u.test(cleaned)) continue;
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
      const rawApp = item.appearance || item['容貌'] || item['外貌'] || item['形象'] || item.description || '';
      const rawUpper = item.upperOutfit || item.upper_outfit || item['上装'] || '';
      const rawLower = item.lowerOutfit || item.lower_outfit || item['下装'] || '';
      const rawNsfw = item.nsfwBody || item.nsfw_body || item['亲密'] || '';

      const appearance = sanitizeComfyPrompt(String(rawApp));
      const upperOutfit = sanitizeComfyPrompt(String(rawUpper));
      const lowerOutfit = sanitizeComfyPrompt(String(rawLower));
      const nsfwBody = sanitizeComfyPrompt(String(rawNsfw));
      if (!name || (!appearance && !upperOutfit)) continue;

      const rawAliases = item.aliases || item['别名'] || item['称呼'] || [];
      const aliases = Array.isArray(rawAliases)
        ? rawAliases.map((a) => String(a).trim()).filter(Boolean)
        : String(rawAliases).split(/[,，、]+/).map((a) => a.trim()).filter(Boolean);
      result.push({ name, aliases, appearance, upperOutfit, lowerOutfit, nsfwBody });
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

  function trimPromptSegment(str) {
    return String(str || '')
      .trim()
      .replace(/^[,，。；;\s]+/, '')
      .replace(/[,，；;\s]+$/, '');
  }

  function composeFinalComfyPrompt(slotPrompt, preset = null) {
    const parts = [
      trimPromptSegment(preset?.prefixPrompt),
      trimPromptSegment(slotPrompt),
      trimPromptSegment(preset?.suffixPrompt),
    ].filter(Boolean);
    return sanitizeComfyPrompt(parts.join('，'));
  }

  function resolveVaultProfileByName(rawName, profiles) {
    const target = String(rawName || '').trim().toLowerCase();
    if (!target || !Array.isArray(profiles) || profiles.length === 0) return null;
    for (const p of profiles) {
      if (String(p.name || '').trim().toLowerCase() === target) return p;
    }
    for (const p of profiles) {
      const aliases = Array.isArray(p.aliases) ? p.aliases : [];
      if (aliases.some((a) => String(a || '').trim().toLowerCase() === target)) return p;
    }
    for (const p of profiles) {
      const pName = String(p.name || '').trim().toLowerCase();
      if (pName && (pName.includes(target) || target.includes(pName))) return p;
      const aliases = Array.isArray(p.aliases) ? p.aliases : [];
      if (aliases.some((a) => {
        const al = String(a || '').trim().toLowerCase();
        return al && (al.includes(target) || target.includes(al));
      })) return p;
    }
    return null;
  }

  function assembleSlotPrompt(slotItem, activeProfiles) {
    const rawShot = String(slotItem?.shot || '').trim();
    let shot = '近景';
    if (/特写/.test(rawShot)) shot = '特写';
    else if (/全身/.test(rawShot)) shot = '全身';
    else if (/中景/.test(rawShot)) shot = '中景';
    else if (/近景/.test(rawShot)) shot = '近景';

    const rawAngle = String(slotItem?.angle || '').trim();
    let angle = '正面';
    if (/POV|第一人称/i.test(rawAngle)) angle = '第一人称POV';
    else if (/俯/.test(rawAngle)) angle = '俯拍';
    else if (/仰/.test(rawAngle)) angle = '仰拍';
    else if (/背/.test(rawAngle)) angle = '背面';
    else if (/侧/.test(rawAngle)) angle = '侧面';

    const timeAndLight = trimPromptSegment(slotItem?.time_and_light || '');
    const spatialLayout = trimPromptSegment(slotItem?.spatial_layout || '');
    const poseAndInteraction = trimPromptSegment(slotItem?.pose_and_interaction || '');
    const expressionAndDetail = trimPromptSegment(slotItem?.expression_and_detail || '');
    const sceneText = trimPromptSegment(slotItem?.scene || '');
    const legacyPrompt = trimPromptSegment(slotItem?.prompt || '');
    const charList = Array.isArray(slotItem?.characters) ? slotItem.characters : [];

    // 若动作或穿着中明显包含双腿、臀胯、坐卧/跪姿或下身全裸交互，自动将过窄的“特写/近景”纠偏为“中景”
    const charClothingJoined = charList
      .map((entry) => (typeof entry === 'object' ? trimPromptSegment(entry?.clothing_state || entry?.custom_outfit || '') : ''))
      .filter(Boolean)
      .join('，');
    const postureProbe = [poseAndInteraction, sceneText, charClothingJoined].filter(Boolean).join(' ');
    const hasLowerOrBodyPosture = /(双腿|大腿|小腿|膝盖|膝弯|脚踝|脚背|脚趾|臀部|丰臀|腰臀|下身|全裸|全身赤裸|跪坐|仰躺|俯趴|跨坐|阴唇|阴道|阴蒂|阴茎|肛门)/.test(postureProbe);
    const hasUpperOrHeadContext = /(脸|眉|眼|唇|颈|肩|发|胸|乳|上衣|跪坐|仰躺|俯趴|跨坐|站立|坐着|躺着)/.test(postureProbe);
    if ((shot === '特写' || shot === '近景') && hasLowerOrBodyPosture && hasUpperOrHeadContext) {
      shot = '中景';
    }

    const includeLower = shot === '中景' || shot === '全身';
    const isBack = angle === '背面';

    const matchedNames = [];
    const matchedEntries = [];
    const unmatchedRoleNotes = [];
    const seenIds = new Set();

    for (const entry of charList) {
      const refName = typeof entry === 'string' ? entry : String(entry?.name || '').trim();
      const roleLabel = typeof entry === 'object' ? trimPromptSegment(entry?.role_label || '') : '';
      const outfitModeRaw = typeof entry === 'object' ? String(entry?.outfit_mode || 'default').toLowerCase() : 'default';
      const clothingState = typeof entry === 'object'
        ? trimPromptSegment(entry?.clothing_state || entry?.custom_outfit || '')
        : '';

      if (!refName && !roleLabel && !clothingState) continue;
      const profile = refName ? resolveVaultProfileByName(refName, activeProfiles) : null;
      if (profile) {
        const key = profile.id || profile.name;
        if (seenIds.has(key)) continue;
        seenIds.add(key);
        matchedNames.push(profile.name);

        const pieces = [];
        const app = trimPromptSegment(profile.appearance);
        if (app) pieces.push(app);

        if (outfitModeRaw === 'nude' || outfitModeRaw === 'nsfw') {
          const nsfwPart = trimPromptSegment(profile.nsfwBody);
          if (nsfwPart) pieces.push(nsfwPart);
          if (clothingState) pieces.push(clothingState);
          else if (outfitModeRaw === 'nude') pieces.push('全身赤裸');
        } else if (outfitModeRaw === 'partial') {
          const nsfwPart = trimPromptSegment(profile.nsfwBody);
          if (nsfwPart) pieces.push(nsfwPart);
          if (clothingState) {
            pieces.push(clothingState);
          } else {
            const up = trimPromptSegment(profile.upperOutfit);
            if (up) pieces.push(up);
          }
        } else if (outfitModeRaw === 'custom') {
          if (clothingState) {
            pieces.push(clothingState);
          } else {
            const up = trimPromptSegment(profile.upperOutfit);
            const lo = includeLower ? trimPromptSegment(profile.lowerOutfit) : '';
            if (up) pieces.push(up);
            if (lo) pieces.push(lo);
          }
        } else {
          const up = trimPromptSegment(profile.upperOutfit);
          const lo = includeLower ? trimPromptSegment(profile.lowerOutfit) : '';
          if (up) pieces.push(up);
          if (lo) pieces.push(lo);
          if (clothingState) pieces.push(clothingState);
        }

        const rawClause = pieces.filter(Boolean).join('，');
        if (rawClause) {
          const labelPrefix = roleLabel || (charList.length > 1 ? profile.name : '');
          const anchoredClause = labelPrefix ? `${labelPrefix}（${rawClause}）` : rawClause;
          matchedEntries.push({ profile, clause: anchoredClause });
        }
      } else {
        if (refName) matchedNames.push(refName);
        if (roleLabel || clothingState) {
          const fallbackNote = [roleLabel, clothingState].filter(Boolean).join('：');
          if (fallbackNote) unmatchedRoleNotes.push(fallbackNote);
        }
      }
    }

    const structuredBody = [poseAndInteraction || sceneText, expressionAndDetail].filter(Boolean).join('；');
    const leadAngle = angle === '正面'
      ? `${shot}正面视角`
      : (angle === '第一人称POV' ? `${shot}第一人称POV视角` : `${shot}${angle}视角`);

    let combined = '';
    if (timeAndLight || spatialLayout || poseAndInteraction || sceneText) {
      const segments = [];
      const hasShotLead = /^(特写|近景|中景|全身)/.test(structuredBody);
      if (!hasShotLead) {
        segments.push(leadAngle);
      }
      if (timeAndLight) segments.push(timeAndLight);
      if (spatialLayout) segments.push(spatialLayout);
      const charDescriptors = [
        ...matchedEntries.map((m) => m.clause),
        ...unmatchedRoleNotes,
      ].filter(Boolean);
      if (charDescriptors.length > 0) {
        segments.push(`人物造型：${charDescriptors.join('；')}`);
      }
      if (structuredBody) {
        segments.push(structuredBody);
      }
      combined = segments.join('。').replace(/([。！？])+/g, '$1');
    } else {
      const missingClauses = [];
      for (const m of matchedEntries) {
        const probe = trimPromptSegment(m.profile.appearance).slice(0, 12);
        if (!probe || !legacyPrompt.includes(probe)) {
          missingClauses.push(m.clause);
        }
      }
      combined = [...missingClauses, ...unmatchedRoleNotes, legacyPrompt].filter(Boolean).join('，');
    }

    return {
      prompt: sanitizeComfyPrompt(combined),
      matchedNames,
      shot,
      angle,
    };
  }

  function injectWorkflowPlaceholders(workflowJsonText, promptText, seedNumber, presetOptions = null) {
    if (!workflowJsonText || !workflowJsonText.trim()) {
      throw new Error('请先在「电脑画坊」中导入 ComfyUI API 工作流 JSON');
    }
    let parsedOriginal;
    try {
      parsedOriginal = JSON.parse(workflowJsonText);
    } catch (err) {
      throw new Error(`ComfyUI 工作流 JSON 格式有误: ${err.message}`);
    }

    const finalPrompt = presetOptions
      ? composeFinalComfyPrompt(promptText, presetOptions)
      : sanitizeComfyPrompt(promptText);
    if (!finalPrompt) {
      throw new Error('生图提示词为空，无法发送给 ComfyUI');
    }

    const seed = Number.isFinite(Number(seedNumber))
      ? Math.max(1, Math.floor(Math.abs(Number(seedNumber))))
      : Math.floor(Math.random() * 9000000000) + 100000000;

    let foundPrompt = false;
    const walkReplace = (node) => {
      if (typeof node === 'string') {
        if (node === '%seed%') return seed;
        if (node.includes('%prompt%')) {
          foundPrompt = true;
          return node.replaceAll('%prompt%', finalPrompt);
        }
        return node;
      }
      if (Array.isArray(node)) {
        return node.map(walkReplace);
      }
      if (node && typeof node === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(node)) {
          out[k] = walkReplace(v);
        }
        return out;
      }
      return node;
    };

    const workflowObj = walkReplace(parsedOriginal);
    if (!foundPrompt) {
      throw new Error('工作流中未找到 %prompt% 占位符，请确认正面文本节点的 text 中包含 %prompt%');
    }

    return {
      workflowObj,
      sanitizedPrompt: finalPrompt,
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
    const byBookAndName = new Map();
    const cleanedVault = [];

    const upsertVaultItem = (item) => {
      if (!item || typeof item !== 'object') return null;
      const name = String(item.name || '').trim();
      const worldbook = normalizeWorldbookName(item.worldbook);
      const appearance = String(item.appearance || '').trim();
      const upperOutfit = String(item.upperOutfit || '').trim();
      const lowerOutfit = String(item.lowerOutfit || '').trim();
      const nsfwBody = String(item.nsfwBody || '').trim();
      const aliases = normalizeVaultAliases(item.aliases);
      let id = String(item.id || '').trim();
      if (!id) {
        id = `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      }
      const nameKey = name.toLowerCase();
      const compositeKey = nameKey ? `${worldbook.toLowerCase()}::${nameKey}` : '';

      const existing = byId.get(id) || (compositeKey ? byBookAndName.get(compositeKey) : null);
      if (existing) {
        if (!existing.worldbook && worldbook) {
          existing.worldbook = worldbook;
          if (nameKey) byBookAndName.set(compositeKey, existing);
        }
        existing.aliases = Array.from(new Set([...(existing.aliases || []), ...aliases]));
        if (appearance && (!existing.appearance || appearance.length > existing.appearance.length)) {
          existing.appearance = appearance;
        }
        if (upperOutfit && (!existing.upperOutfit || upperOutfit.length > existing.upperOutfit.length)) {
          existing.upperOutfit = upperOutfit;
        }
        if (lowerOutfit && (!existing.lowerOutfit || lowerOutfit.length > existing.lowerOutfit.length)) {
          existing.lowerOutfit = lowerOutfit;
        }
        if (nsfwBody && (!existing.nsfwBody || nsfwBody.length > existing.nsfwBody.length)) {
          existing.nsfwBody = nsfwBody;
        }
        return existing;
      }

      const normalized = {
        id,
        name: name || '未命名角色',
        worldbook,
        aliases,
        appearance,
        upperOutfit,
        lowerOutfit,
        nsfwBody,
        updatedAt: Number(item.updatedAt) || Date.now(),
      };
      cleanedVault.push(normalized);
      byId.set(id, normalized);
      if (compositeKey) byBookAndName.set(compositeKey, normalized);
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

  function groupVaultByWorldbook(vault, options = {}) {
    const list = Array.isArray(vault) ? vault : [];
    const enabledSet = options.enabledIds instanceof Set
      ? options.enabledIds
      : new Set(Array.isArray(options.enabledIds) ? options.enabledIds : []);
    const onlyEnabled = Boolean(options.onlyEnabled);
    const preferredOrder = [];
    const seenPref = new Set();
    if (Array.isArray(options.preferredBooks)) {
      for (const raw of options.preferredBooks) {
        const clean = normalizeWorldbookName(raw).toLowerCase();
        if (clean && !seenPref.has(clean)) {
          seenPref.add(clean);
          preferredOrder.push(clean);
        }
      }
    }

    const buckets = new Map();
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const isEnabled = enabledSet.has(item.id);
      if (onlyEnabled && !isEnabled) continue;

      const key = normalizeWorldbookName(item.worldbook);
      const bucketId = key.toLowerCase();
      if (!buckets.has(bucketId)) {
        const prefIdx = key ? preferredOrder.indexOf(bucketId) : -1;
        buckets.set(bucketId, {
          key,
          label: key || UNGROUPED_WORLDBOOK_LABEL,
          isUngrouped: !key,
          isCurrentCard: key !== '' && prefIdx !== -1,
          prefIdx,
          items: [],
          totalCount: 0,
          enabledCount: 0,
        });
      }
      const bucket = buckets.get(bucketId);
      bucket.items.push(item);
      bucket.totalCount += 1;
      if (isEnabled) bucket.enabledCount += 1;
    }

    return Array.from(buckets.values()).sort((a, b) => {
      if (a.isCurrentCard !== b.isCurrentCard) return a.isCurrentCard ? -1 : 1;
      if (a.isCurrentCard && b.isCurrentCard && a.prefIdx !== b.prefIdx) {
        return a.prefIdx - b.prefIdx;
      }
      if (a.isUngrouped !== b.isUngrouped) return a.isUngrouped ? 1 : -1;
      const aHasOn = a.enabledCount > 0;
      const bHasOn = b.enabledCount > 0;
      if (aHasOn !== bHasOn) return aHasOn ? -1 : 1;
      return a.label.localeCompare(b.label, 'zh-CN');
    });
  }

  function migrateWorkflowPresets(settings) {
    if (!settings || typeof settings !== 'object') return [];
    const list = Array.isArray(settings.workflowPresets) ? settings.workflowPresets : [];
    const cleaned = [];
    const seen = new Set();

    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      let id = String(raw.id || '').trim() || `wf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      while (seen.has(id)) id = `${id}_1`;
      seen.add(id);
      cleaned.push({
        id,
        name: String(raw.name || '未命名方案').trim() || '未命名方案',
        prefixPrompt: String(raw.prefixPrompt || '').trim(),
        suffixPrompt: String(raw.suffixPrompt || '').trim(),
        workflowJson: String(raw.workflowJson || '').trim(),
      });
    }

    if (cleaned.length === 0) {
      cleaned.push({
        id: 'wf_default',
        name: '默认工作流',
        prefixPrompt: '',
        suffixPrompt: '',
        workflowJson: String(settings.workflowJson || '').trim(),
      });
    }

    settings.workflowPresets = cleaned;
    const active = cleaned.find((p) => p.id === settings.activeWorkflowPresetId) || cleaned[0];
    settings.activeWorkflowPresetId = active.id;
    settings.workflowJson = active.workflowJson;
    return cleaned;
  }

  function formatElapsedSeconds(value, isSeconds = false) {
    if (value === null || value === undefined || value === '') return '';
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0) return '';
    const sec = isSeconds ? num : (num / 1000);
    return `${sec.toFixed(1)}s`;
  }

  function normalizeServerImagePath(ref) {
    const raw = String(ref || '').trim().replace(/\\/g, '/');
    if (!raw) return '';
    if (/^(idb:|data:|https?:|blob:)/i.test(raw)) return '';
    const cleaned = raw.replace(/^\/+/, '').replace(/^\.\//, '');
    if (!cleaned.startsWith('user/images/')) return '';
    if (cleaned.includes('..') || cleaned.includes('\0')) return '';
    const rest = cleaned.slice('user/images/'.length).replace(/\/+$/, '');
    if (!rest) return '';
    return cleaned;
  }

  function isPluginGeneratedImageName(pathOrName) {
    const raw = String(pathOrName || '').trim().replace(/\\/g, '/');
    if (!raw) return false;
    const base = raw.split('/').pop() || '';
    return /^stcl_/i.test(base);
  }

  function computeRecommendedSlotRange(charCount, paragraphCount) {
    const chars = Math.max(0, Number(charCount) || 0);
    const paras = Math.max(1, Number(paragraphCount) || 1);
    let rawMin = 1;
    let rawMax = 1;
    let rawCap = 2;
    if (chars < 300 || paras <= 2) {
      rawMin = 1;
      rawMax = 1;
      rawCap = 2;
    } else if (chars < 700) {
      rawMin = 2;
      rawMax = 2;
      rawCap = 3;
    } else if (chars < 1200) {
      rawMin = 2;
      rawMax = 3;
      rawCap = 4;
    } else if (chars < 1800) {
      rawMin = 3;
      rawMax = 4;
      rawCap = 5;
    } else if (chars < 2300) {
      rawMin = 4;
      rawMax = 5;
      rawCap = 6;
    } else if (chars < 3000) {
      rawMin = 5;
      rawMax = 6;
      rawCap = 7;
    } else {
      rawMin = 6;
      rawMax = 8;
      rawCap = 8;
    }
    const hardCap = Math.min(rawCap, paras);
    const max = Math.min(rawMax, hardCap);
    const min = Math.min(rawMin, max);
    const label = min === max ? `${min}` : `${min}~${max}`;
    return { min, max, hardCap, label };
  }

  function buildAutoContinueIndices(slots, startIndex) {
    if (!Array.isArray(slots)) return [];
    const start = Number(startIndex);
    if (!Number.isInteger(start) || start < 0) return [];
    const out = [];
    for (let i = start + 1; i < slots.length; i += 1) {
      const s = slots[i];
      if (!s) continue;
      const hasImgs = Array.isArray(s.images) && s.images.length > 0;
      if (!hasImgs) out.push(i);
    }
    return out;
  }

  function normalizeTextForSnapshotMatch(raw) {
    if (!raw || typeof raw !== 'string') return '';
    return raw
      .replace(/<UpdateVariable\b[^>]*>[\s\S]*?<\/UpdateVariable>/gi, '')
      .replace(/<QfpStatusBar\s*\/?>/gi, '')
      .replace(/<StatusPlaceHolderImpl\s*\/?>/gi, '')
      .replace(/\[心声[|｜][^\]\r\n]*\]/gi, '')
      .replace(/\s+/g, '')
      .trim();
  }

  function isSnapshotMatchingMessage(snapshot, currentMes) {
    if (typeof snapshot !== 'string' || !snapshot.trim()) return true;
    const a = normalizeTextForSnapshotMatch(snapshot);
    const b = normalizeTextForSnapshotMatch(currentMes || '');
    if (!a) return true;
    if (!b) return false;
    if (a === b) return true;
    // 较短文本直接看包含关系或高重合度
    const minLen = Math.min(a.length, b.length);
    const maxLen = Math.max(a.length, b.length);
    if (minLen < 12) {
      return a.includes(b) || b.includes(a);
    }
    if (minLen / maxLen < 0.35) return false;

    // 基于 2-gram 集合相似度（Dice 系数）：改错别字/微调句子仍 >= 0.75，重写新剧情通常 < 0.3
    const buildBigrams = (str) => {
      const set = new Set();
      const limit = Math.min(str.length - 1, 2000);
      for (let i = 0; i < limit; i += 1) {
        set.add(str.slice(i, i + 2));
      }
      return set;
    };
    const setA = buildBigrams(a);
    const setB = buildBigrams(b);
    if (setA.size === 0 || setB.size === 0) return false;
    let inter = 0;
    for (const bg of setA) {
      if (setB.has(bg)) inter += 1;
    }
    const dice = (2 * inter) / (setA.size + setB.size);
    return dice >= 0.55;
  }

  function getMessageTextForSwipe(msg, swipeIdx) {
    if (!msg || typeof msg !== 'object') return '';
    if (Array.isArray(msg.swipes) && Number.isInteger(swipeIdx) && swipeIdx >= 0 && swipeIdx < msg.swipes.length) {
      return String(msg.swipes[swipeIdx] || '');
    }
    const curSwipe = Number.isInteger(msg.swipe_id) ? msg.swipe_id : 0;
    if (swipeIdx === curSwipe) return String(msg.mes || '');
    return '';
  }

  function reconcileFloorMetadata(metaRoot, chat) {
    if (!metaRoot || typeof metaRoot !== 'object' || !Array.isArray(chat)) {
      return { changed: false, nextMeta: metaRoot || {} };
    }
    const entries = Object.entries(metaRoot);
    if (entries.length === 0) return { changed: false, nextMeta: metaRoot };

    const nextMeta = {};
    const unmatched = [];
    let changed = false;

    // 第一轮：先保留原位依然与正文快照匹配的记录
    for (const [key, rec] of entries) {
      const m = /^(\d+):(\d+)$/.exec(key);
      if (!m || !rec || typeof rec !== 'object') {
        changed = true;
        continue;
      }
      const idx = Number(m[1]);
      const swipe = Number(m[2]);
      const msg = idx < chat.length ? chat[idx] : null;
      const text = getMessageTextForSwipe(msg, swipe);
      if (msg && !msg.is_user && !msg.is_system && text && isSnapshotMatchingMessage(rec.mesSnapshot, text)) {
        nextMeta[key] = rec;
      } else {
        unmatched.push({ key, idx, swipe, rec });
      }
    }

    // 第二轮：为因删除中间楼层而位移的记录寻找新楼层位置，找不到的视为已删楼记录直接清除
    for (const item of unmatched) {
      const { rec, swipe } = item;
      const hasSnap = typeof rec.mesSnapshot === 'string' && rec.mesSnapshot.trim().length > 0;
      let relocatedKey = '';
      if (hasSnap) {
        for (let newIdx = 0; newIdx < chat.length; newIdx += 1) {
          const msg = chat[newIdx];
          if (!msg || msg.is_user || msg.is_system) continue;
          const candidateKey = `${newIdx}:${swipe}`;
          if (nextMeta[candidateKey]) continue;
          const text = getMessageTextForSwipe(msg, swipe);
          if (text && isSnapshotMatchingMessage(rec.mesSnapshot, text)) {
            relocatedKey = candidateKey;
            break;
          }
        }
      }
      if (relocatedKey) {
        nextMeta[relocatedKey] = rec;
        changed = true;
      } else {
        changed = true;
      }
    }

    return { changed, nextMeta };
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
      groupVaultByWorldbook,
      UNGROUPED_WORLDBOOK_LABEL,
      normalizeWorldbookName,
      migrateWorkflowPresets,
      composeFinalComfyPrompt,
      assembleSlotPrompt,
      injectWorkflowPlaceholders,
      normalizeProxyBaseUrl,
      normalizeOpenAiEndpoint,
      normalizeModelsEndpoint,
      buildProxyIncludeHeaders,
      formatElapsedSeconds,
      normalizeServerImagePath,
      isPluginGeneratedImageName,
      computeRecommendedSlotRange,
      buildAutoContinueIndices,
      isSnapshotMatchingMessage,
      reconcileFloorMetadata,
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
  let autoContinueQueue = null; // { mesId, pendingIndices: number[] }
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
      target.showFloatingBall = target.showFloatingBall !== false;
      migrateCharacterVault(target);
    }
    if (prevVer < 5) {
      // 用户确认直接用新版反暗喻直白分镜/建档提示词覆盖旧提示词
      target.slotPlanSystemPrompt = DEFAULT_SLOT_PLAN_PROMPT;
      target.charExtractSystemPrompt = DEFAULT_CHAR_EXTRACT_PROMPT;
      migrateCharacterVault(target);
      migrateWorkflowPresets(target);
    }
    if (prevVer < 7) {
      // v1.8.0：覆盖升级分镜提示词（支持长文动态多槽位 5~6+ 张 + NSFW 场景绝对优先）
      target.slotPlanSystemPrompt = DEFAULT_SLOT_PLAN_PROMPT;
      if (typeof target.autoContinueGenerate !== 'boolean') {
        target.autoContinueGenerate = false;
      }
      target.settingsVersion = 7;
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
    if (!Array.isArray(target.workflowPresets) || target.workflowPresets.length === 0) {
      migrateWorkflowPresets(target);
    }
    if (!target.cardCharacterIds || typeof target.cardCharacterIds !== 'object') {
      target.cardCharacterIds = {};
    }
    if (!target.characterProfiles || typeof target.characterProfiles !== 'object') {
      target.characterProfiles = {};
    }
    return target;
  }

  function getActiveWorkflowPreset() {
    const settings = getSettings();
    const list = migrateWorkflowPresets(settings);
    return list.find((p) => p.id === settings.activeWorkflowPresetId) || list[0];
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

  function getCurrentCardWorldbookContext() {
    const ctx = getCtx();
    const char = (ctx.characters && ctx.characterId !== undefined) ? ctx.characters[ctx.characterId] : null;
    const cardName = normalizeWorldbookName(char?.name || '');
    const embeddedBookName = normalizeWorldbookName(char?.data?.character_book?.name || char?.character_book?.name || '');
    const boundWorld = normalizeWorldbookName(char?.data?.extensions?.world || '');
    const preferredBooks = [];
    const seen = new Set();
    for (const n of [boundWorld, embeddedBookName, cardName]) {
      const k = n.toLowerCase();
      if (n && !seen.has(k)) {
        seen.add(k);
        preferredBooks.push(n);
      }
    }
    return {
      cardName,
      embeddedBookName,
      boundWorld,
      preferredBooks,
      defaultWorldbook: boundWorld || embeddedBookName || cardName || '',
    };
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

  function setCharsEnabledForCard(charIds, enabled, cardKey = getActiveCharKey()) {
    if (!Array.isArray(charIds) || charIds.length === 0) return;
    const settings = getSettings();
    if (!settings.cardCharacterIds || typeof settings.cardCharacterIds !== 'object') {
      settings.cardCharacterIds = {};
    }
    const cur = new Set(getCardEnabledIds(cardKey));
    for (const id of charIds) {
      if (!id) continue;
      if (enabled) cur.add(id);
      else cur.delete(id);
    }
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
    const hasWorldbookPatch = patch.worldbook !== undefined;
    const worldbook = normalizeWorldbookName(patch.worldbook);
    const aliases = normalizeVaultAliases(patch.aliases);
    const appearance = String(patch.appearance || '').trim();
    const upperOutfit = String(patch.upperOutfit || '').trim();
    const lowerOutfit = String(patch.lowerOutfit || '').trim();
    const nsfwBody = String(patch.nsfwBody || '').trim();
    const existing = settings.characterVault.find((c) => c.id === id);

    if (existing) {
      existing.name = name;
      if (hasWorldbookPatch) existing.worldbook = worldbook;
      existing.aliases = aliases;
      existing.appearance = appearance;
      existing.upperOutfit = upperOutfit;
      existing.lowerOutfit = lowerOutfit;
      existing.nsfwBody = nsfwBody;
      existing.updatedAt = Date.now();
    } else {
      settings.characterVault.unshift({
        id,
        name,
        worldbook,
        aliases,
        appearance,
        upperOutfit,
        lowerOutfit,
        nsfwBody,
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

  async function idbListImageKeys() {
    try {
      const libForage = SillyTavern.libs?.localforage;
      if (libForage && typeof libForage.keys === 'function') {
        const keys = await libForage.keys();
        const prefix = `${MODULE_NAME}_`;
        return (Array.isArray(keys) ? keys : [])
          .filter((k) => typeof k === 'string' && k.startsWith(prefix))
          .map((k) => k.slice(prefix.length));
      }
      const db = await openMediaDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).getAllKeys();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result.map(String) : []);
        req.onerror = () => reject(req.error);
      });
    } catch (_err) {
      return [];
    }
  }

  async function deleteStoredImageRef(ref) {
    if (!ref) return { ok: true, storage: 'none' };
    if (String(ref).startsWith('idb://')) {
      const key = String(ref).slice('idb://'.length);
      if (objectUrlCache.has(key)) {
        try {
          URL.revokeObjectURL(objectUrlCache.get(key));
        } catch (_err) {}
        objectUrlCache.delete(key);
      }
      await idbDeleteImage(key);
      return { ok: true, storage: 'idb' };
    }
    const serverPath = normalizeServerImagePath(ref);
    if (!serverPath) return { ok: false, storage: 'unknown', error: '路径不受支持，未执行磁盘删除' };
    try {
      const ctx = getCtx();
      const headers = typeof ctx.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders()
        : { 'Content-Type': 'application/json' };
      const res = await fetch('/api/images/delete', {
        method: 'POST',
        headers,
        body: JSON.stringify({ path: serverPath }),
      });
      if (res.ok || res.status === 404) {
        return { ok: true, storage: 'server', notFound: res.status === 404, path: serverPath };
      }
      const errText = await res.text().catch(() => '');
      return { ok: false, storage: 'server', error: `删除失败 (${res.status}): ${errText.slice(0, 120)}` };
    } catch (err) {
      return { ok: false, storage: 'server', error: err.message || String(err) };
    }
  }

  async function listServerImageFolders() {
    const ctx = getCtx();
    const headers = typeof ctx.getRequestHeaders === 'function'
      ? ctx.getRequestHeaders()
      : { 'Content-Type': 'application/json' };
    const res = await fetch('/api/images/folders', {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      throw new Error(`读取本地图片目录失败 (${res.status})`);
    }
    const data = await res.json();
    return Array.isArray(data) ? data.map((x) => String(x || '').trim()).filter(Boolean) : [];
  }

  async function listServerImagesInFolder(folder) {
    const ctx = getCtx();
    const headers = typeof ctx.getRequestHeaders === 'function'
      ? ctx.getRequestHeaders()
      : { 'Content-Type': 'application/json' };
    const res = await fetch('/api/images/list', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        folder,
        sortField: 'date',
        sortOrder: 'desc',
        type: 1,
      }),
    });
    if (!res.ok) {
      throw new Error(`读取目录「${folder}」失败 (${res.status})`);
    }
    const files = await res.json();
    if (!Array.isArray(files)) return [];
    return files
      .map((name) => String(name || '').trim())
      .filter(Boolean)
      .map((filename) => ({
        folder,
        filename,
        ref: `user/images/${folder}/${filename}`,
        storage: 'server',
        isPlugin: isPluginGeneratedImageName(filename),
      }));
  }

  function purgeDeletedRefsFromCurrentChat(deletedRefSet) {
    if (!deletedRefSet || deletedRefSet.size === 0) return 0;
    const ctx = getCtx();
    const metaRoot = ctx.chatMetadata?.[MODULE_NAME];
    if (!metaRoot || typeof metaRoot !== 'object') return 0;
    const normSet = new Set();
    for (const r of deletedRefSet) {
      if (!r) continue;
      normSet.add(String(r));
      const np = normalizeServerImagePath(r);
      if (np) {
        normSet.add(np);
        normSet.add(`/${np}`);
      }
    }
    let removedCount = 0;
    const touchedMesIds = new Set();
    for (const [storeKey, rec] of Object.entries(metaRoot)) {
      if (!rec || !Array.isArray(rec.slots)) continue;
      let dirty = false;
      for (const slot of rec.slots) {
        if (!Array.isArray(slot.images) || slot.images.length === 0) continue;
        const before = slot.images.length;
        slot.images = slot.images.filter((img) => {
          const ref = String(img?.ref || '');
          const norm = normalizeServerImagePath(ref);
          return !normSet.has(ref) && !(norm && normSet.has(norm));
        });
        if (slot.images.length !== before) {
          removedCount += before - slot.images.length;
          slot.activeIndex = Math.max(0, Math.min(slot.images.length - 1, Number(slot.activeIndex) || 0));
          dirty = true;
        }
      }
      if (dirty) {
        const mesId = Number(String(storeKey).split(':')[0]);
        if (Number.isInteger(mesId) && mesId >= 0) touchedMesIds.add(mesId);
      }
    }
    if (removedCount > 0) {
      Promise.resolve(ctx.saveMetadata?.()).catch(() => {});
      for (const mid of touchedMesIds) {
        renderMessageSlots(mid, { forceDom: true });
      }
    }
    return removedCount;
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

  function deleteFloorRecord(mesId) {
    const ctx = getCtx();
    const metaRoot = ctx.chatMetadata?.[MODULE_NAME];
    if (!metaRoot || typeof metaRoot !== 'object') return;
    const key = getFloorStoreKey(mesId);
    if (Object.hasOwn(metaRoot, key)) {
      delete metaRoot[key];
      Promise.resolve(ctx.saveMetadata?.()).catch(() => {});
    }
    if (autoContinueQueue && autoContinueQueue.mesId === mesId) {
      autoContinueQueue = null;
    }
  }

  function reconcileCurrentChatMetadata() {
    const ctx = getCtx();
    const metaRoot = ctx.chatMetadata?.[MODULE_NAME];
    if (!metaRoot || typeof metaRoot !== 'object' || !Array.isArray(ctx.chat)) return false;
    const { changed, nextMeta } = reconcileFloorMetadata(metaRoot, ctx.chat);
    if (changed) {
      ctx.chatMetadata[MODULE_NAME] = nextMeta;
      Promise.resolve(ctx.saveMetadata?.()).catch(() => {});
    }
    return changed;
  }

  function getFloorRecord(mesId) {
    const ctx = getCtx();
    const metaRoot = ctx.chatMetadata?.[MODULE_NAME];
    if (!metaRoot || typeof metaRoot !== 'object') return null;
    const key = getFloorStoreKey(mesId);
    const rec = metaRoot[key];
    if (!rec || typeof rec !== 'object') return null;

    // 校验正文快照：若该楼层已被删后重写或剧情被完全替换，自动作废旧幽灵记录
    const msg = ctx.chat?.[mesId];
    const isBusy = analyzingKeys.has(key) || (activeGpuJob && activeGpuJob.mesId === mesId);
    if (!isBusy && rec.status !== 'analyzing' && msg && typeof msg.mes === 'string' && typeof rec.mesSnapshot === 'string' && rec.mesSnapshot.trim()) {
      if (!isSnapshotMatchingMessage(rec.mesSnapshot, msg.mes)) {
        delete metaRoot[key];
        if (autoContinueQueue && autoContinueQueue.mesId === mesId) {
          autoContinueQueue = null;
        }
        Promise.resolve(ctx.saveMetadata?.()).catch(() => {});
        return null;
      }
    }
    return rec;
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
        const parts = [];
        if (p.appearance) parts.push(`容貌体态：${p.appearance}`);
        if (p.upperOutfit) parts.push(`默认上装：${p.upperOutfit}`);
        if (p.lowerOutfit) parts.push(`默认下装：${p.lowerOutfit}`);
        if (p.nsfwBody) parts.push(`亲密补充：${p.nsfwBody}`);
        return `- ${p.name}${aliases}\n  ${parts.join('\n  ')}`;
      });
      blocks.push(
        `【已保存角色卷宗（插件会自动拼装容貌与对应部位服装；请在 characters 中明确写出 name、role_label、outfit_mode（default/partial/nude/custom）与 clothing_state，不要在 pose_and_interaction 中重复抄写默认外貌或出现本名）】\n${charLines.join('\n')}`
      );
    } else {
      blocks.push('【已保存角色卷宗】暂无（请直接在 characters 的 role_label/clothing_state 与 pose_and_interaction 中用直白现代白话写清人物视觉外貌与穿着/裸露状态，严禁出现角色本名）。');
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
    const slotRange = computeRecommendedSlotRange(cleanRes.cleanText.length, cleanRes.paragraphs.length);
    blocks.push(
      `【本轮待配图正文（共 ${cleanRes.cleanText.length} 字、${cleanRes.paragraphs.length} 段；建议插图张数：请按段落编号选 ${slotRange.label} 处不同节点输出 slots；若正文中包含成年人亲密、褪衣、裸露或性交等 NSFW 情节，必须优先把插图位分配给这些核心 NSFW 动作段落，严禁刻意绕开去选纯对话或过场风景）】\n${numbered}`
    );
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
    if (autoContinueQueue && autoContinueQueue.mesId === mesId) {
      autoContinueQueue = null;
    }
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
      const slotRange = computeRecommendedSlotRange(cleanRes.cleanText.length, maxPara);
      const seenParas = new Set();
      const activeProfiles = getActiveProfiles();
      const slots = [];
      const pickUnusedPara = (desired) => {
        if (!seenParas.has(desired)) return desired;
        for (let p = desired + 1; p <= maxPara; p += 1) {
          if (!seenParas.has(p)) return p;
        }
        for (let p = desired - 1; p >= 1; p -= 1) {
          if (!seenParas.has(p)) return p;
        }
        return desired;
      };
      for (const item of rawSlots.slice(0, slotRange.hardCap)) {
        let pIdx = parseInt(item.after_paragraph, 10);
        if (!Number.isFinite(pIdx) || pIdx < 1) pIdx = 1;
        if (pIdx > maxPara) pIdx = maxPara;
        pIdx = pickUnusedPara(pIdx);
        seenParas.add(pIdx);

        const assembled = assembleSlotPrompt(item, activeProfiles);
        if (!assembled.prompt) continue;
        const oldImgs = prevImagesBySlot.get(pIdx) || [];
        slots.push({
          id: `s_${mesId}_${pIdx}_${slots.length}`,
          after_paragraph: pIdx,
          shot: assembled.shot,
          angle: assembled.angle,
          characters: assembled.matchedNames,
          title: String(item.title || '剧情插图').trim().slice(0, 24),
          prompt: assembled.prompt,
          images: oldImgs,
          activeIndex: oldImgs.length > 0 ? oldImgs.length - 1 : 0,
        });
      }

      slots.sort((a, b) => (a.after_paragraph || 0) - (b.after_paragraph || 0));

      if (slots.length === 0) {
        throw new Error('未能解析出有效的生图提示词段落');
      }

      setFloorRecord(mesId, {
        status: 'ready',
        mesSnapshot: msg.mes,
        slots,
        error: '',
      });
      recordDiag({
        comfyPrompt: slots.map((s, idx) => `[${idx + 1}] ${s.title}: ${s.prompt}`).join('\n'),
        status: `第 ${mesId} 楼分析完成，已硬拼装 ${slots.length} 个生图点`,
      });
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

  function stopAutoContinueQueue(targetMesId = null, { notify = false } = {}) {
    if (!autoContinueQueue) return;
    if (targetMesId !== null && autoContinueQueue.mesId !== targetMesId) return;
    const prevMesId = autoContinueQueue.mesId;
    autoContinueQueue = null;
    renderMessageSlots(prevMesId);
    if (notify) {
      window.toastr?.info?.('已停止后续自动延续生图（当前正在画的这张不受影响）');
    }
  }

  async function triggerSlotGenerate(mesId, slotIndex, { allowContinue = true, fromQueue = false } = {}) {
    if (activeGpuJob) {
      window.toastr?.info?.('电脑正在画上一张图，请稍等或先点取消');
      return;
    }

    const settings = getSettings();
    const baseUrl = String(settings.comfyUrl || '').trim().replace(/\/+$/, '');
    if (!baseUrl) {
      autoContinueQueue = null;
      window.toastr?.warning?.('请先在设置中填写电脑 ComfyUI 局域网地址');
      return;
    }

    const record = getFloorRecord(mesId);
    const slot = record?.slots?.[slotIndex];
    if (!slot) {
      autoContinueQueue = null;
      return;
    }

    // 开启「自动延续生图」时，主动点击某张图则自动排队该图之后的未生图槽位
    if (!fromQueue) {
      if (allowContinue && settings.autoContinueGenerate) {
        const nextIndices = buildAutoContinueIndices(record.slots, slotIndex);
        autoContinueQueue = nextIndices.length > 0 ? { mesId, pendingIndices: nextIndices } : null;
      } else {
        autoContinueQueue = null;
      }
    }

    let prepared;
    const activePreset = getActiveWorkflowPreset();
    try {
      prepared = injectWorkflowPlaceholders(
        activePreset?.workflowJson || settings.workflowJson,
        slot.prompt,
        undefined,
        activePreset
      );
    } catch (err) {
      autoContinueQueue = null;
      slot.error = err.message;
      setFloorRecord(mesId, record);
      renderMessageSlots(mesId);
      window.toastr?.error?.(err.message);
      return;
    }

    const abortController = new AbortController();
    const startedAt = Date.now();
    activeGpuJob = { key: slot.id, abortController, startedAt, elapsedTimer: null, mesId };
    slot.error = '';
    setFloorRecord(mesId, record);
    renderMessageSlots(mesId);

    activeGpuJob.elapsedTimer = setInterval(() => {
      if (!activeGpuJob || activeGpuJob.key !== slot.id) return;
      const slotCard = document.querySelector(`.stcl-slot[data-stcl-slot="${slot.id}"]`);
      const badge = slotCard?.querySelector('.stcl-slot-elapsed');
      if (badge) {
        badge.textContent = `已用 ${formatElapsedSeconds(Date.now() - startedAt)}`;
      }
    }, 200);

    recordDiag({
      stage: `向电脑 ComfyUI 发图（第 ${mesId} 楼）`,
      comfyPrompt: prepared.sanitizedPrompt,
      status: `生图中（seed=${prepared.seed}）...`,
    });

    let succeeded = false;
    let wasAborted = false;
    try {
      const rawDataUrl = settings.comfyTransport === 'direct'
        ? await runComfyDirect(baseUrl, prepared.workflowObj, abortController.signal)
        : await runComfyViaProxy(baseUrl, prepared.workflowObj, abortController.signal);

      const storedRef = await persistCompressedImage(mesId, slot.id, rawDataUrl);
      const elapsedSec = Number(((Date.now() - startedAt) / 1000).toFixed(1));
      const latestRec = getFloorRecord(mesId) || record;
      const latestSlot = latestRec.slots?.[slotIndex];
      if (latestSlot) {
        if (!Array.isArray(latestSlot.images)) latestSlot.images = [];
        latestSlot.images.push({
          ref: storedRef,
          seed: prepared.seed,
          prompt: prepared.sanitizedPrompt,
          createdAt: Date.now(),
          elapsedSec,
        });
        latestSlot.activeIndex = latestSlot.images.length - 1;
        latestSlot.collapsed = false;
        latestSlot.error = '';
        setFloorRecord(mesId, latestRec);
      }
      succeeded = true;
      recordDiag({ status: `生图成功（seed=${prepared.seed}，耗时 ${formatElapsedSeconds(elapsedSec, true)}）` });
    } catch (err) {
      wasAborted = err.name === 'AbortError' || String(err.message || '').includes('已取消');
      const latestRec = getFloorRecord(mesId) || record;
      const latestSlot = latestRec.slots?.[slotIndex];
      if (latestSlot) {
        latestSlot.error = wasAborted ? '已取消生图' : (err.message || String(err));
        setFloorRecord(mesId, latestRec);
      }
      recordDiag({ status: `生图失败: ${err.message || err}` });
    } finally {
      if (activeGpuJob?.elapsedTimer) {
        clearInterval(activeGpuJob.elapsedTimer);
      }
      activeGpuJob = null;

      let nextIndexToRun = null;
      const curSettings = getSettings();
      if (succeeded && curSettings.autoContinueGenerate && autoContinueQueue && autoContinueQueue.mesId === mesId) {
        const latestRec = getFloorRecord(mesId);
        while (autoContinueQueue.pendingIndices.length > 0) {
          const candidateIdx = autoContinueQueue.pendingIndices.shift();
          const candidateSlot = latestRec?.slots?.[candidateIdx];
          if (candidateSlot) {
            nextIndexToRun = candidateIdx;
            break;
          }
        }
        if (autoContinueQueue.pendingIndices.length === 0) {
          autoContinueQueue = null;
        }
      } else if (autoContinueQueue && autoContinueQueue.mesId === mesId) {
        const hadPending = autoContinueQueue.pendingIndices.length > 0;
        autoContinueQueue = null;
        if (hadPending && !wasAborted && !succeeded) {
          window.toastr?.warning?.('自动延续生图因出错已暂停，请检查电脑 ComfyUI 状态');
        }
      }

      renderMessageSlots(mesId);

      if (nextIndexToRun !== null) {
        setTimeout(() => {
          triggerSlotGenerate(mesId, nextIndexToRun, { allowContinue: true, fromQueue: true });
        }, 120);
      }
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
    document.querySelectorAll('.stcl-lightbox').forEach((n) => {
      try {
        if (typeof n.close === 'function' && n.open) n.close();
      } catch (_err) {}
      n.remove();
    });

    const useNativeDialog = typeof HTMLDialogElement !== 'undefined' && typeof document.createElement('dialog').showModal === 'function';
    const overlay = el(useNativeDialog ? 'dialog' : 'div', 'stcl-lightbox');
    if (!useNativeDialog) overlay.classList.add('stcl-lightbox-fallback');

    const stage = el('div', 'stcl-lightbox-stage');
    const img = el('img', 'stcl-lightbox-img');
    img.src = src;
    img.alt = '插图大图';

    const closeBtn = el('button', 'stcl-lightbox-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '关闭大图');

    const syncViewportSize = () => {
      if (useNativeDialog || !window.visualViewport) return;
      overlay.style.height = `${Math.round(window.visualViewport.height)}px`;
    };

    const close = () => {
      window.visualViewport?.removeEventListener?.('resize', syncViewportSize);
      try {
        if (useNativeDialog && overlay.open) overlay.close();
      } catch (_err) {}
      overlay.remove();
    };

    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      close();
    });
    overlay.addEventListener('cancel', (e) => {
      e.preventDefault();
      close();
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target === stage) close();
    });

    stage.append(img);
    overlay.append(closeBtn, stage);

    if (useNativeDialog) {
      document.documentElement.appendChild(overlay);
      try {
        overlay.showModal();
        return;
      } catch (_err) {
        overlay.classList.add('stcl-lightbox-fallback');
      }
    } else {
      document.documentElement.appendChild(overlay);
    }
    syncViewportSize();
    window.visualViewport?.addEventListener?.('resize', syncViewportSize);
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
      if (p.closest('.stcl-slot, .stcl-floor-actions, [data-qfp-hud], .qfp-hud-root, .qfp-thought, .qfp-thought-streaming, [data-qfp-thought], pre, code, style, script, iframe')) {
        return false;
      }
      return p.textContent.trim().length > 0;
    });
  }

  function buildSlotNode(mesId, slot, slotIndex, record) {
    const card = el('div', 'stcl-slot');
    card.dataset.stclSlot = slot.id;

    const isRunning = activeGpuJob && activeGpuJob.key === slot.id;
    const queuePos = autoContinueQueue && autoContinueQueue.mesId === mesId
      ? autoContinueQueue.pendingIndices.indexOf(slotIndex)
      : -1;
    const isQueued = !isRunning && queuePos !== -1;
    const pendingAfterCount = isRunning && autoContinueQueue && autoContinueQueue.mesId === mesId
      ? autoContinueQueue.pendingIndices.length
      : 0;
    const hasImages = Array.isArray(slot.images) && slot.images.length > 0;
    const idx = hasImages ? Math.max(0, Math.min(slot.images.length - 1, Number(slot.activeIndex) || 0)) : 0;
    if (hasImages) slot.activeIndex = idx;
    const curImg = hasImages ? slot.images[idx] : null;
    const isCollapsed = Boolean(slot.collapsed);

    const bar = el('div', 'stcl-slot-bar');

    const mainBtnText = isRunning
      ? `电脑绘图中 · ${slot.title || '剧情插图'}...`
      : isQueued
        ? `排队待续画(${queuePos + 1}) · ${slot.title || '剧情插图'}`
        : `绘入此幕 · ${slot.title || '剧情插图'}`;
    const mainBtn = el('button', 'stcl-slot-main-btn', mainBtnText);
    mainBtn.type = 'button';
    mainBtn.disabled = Boolean(isRunning || isQueued);
    mainBtn.addEventListener('click', () => triggerSlotGenerate(mesId, slotIndex, { allowContinue: true }));

    const tools = el('div', 'stcl-slot-tools');
    if (isRunning) {
      const liveElapsed = formatElapsedSeconds(Date.now() - (activeGpuJob.startedAt || Date.now())) || '0.0s';
      tools.appendChild(el('span', 'stcl-slot-elapsed is-running', `已用 ${liveElapsed}`));
      if (pendingAfterCount > 0) {
        const stopQueueBtn = el('button', 'stcl-btn stcl-btn-sm', `停续(余${pendingAfterCount})`);
        stopQueueBtn.type = 'button';
        stopQueueBtn.title = '让当前图片画完，但不再继续自动画后面的图';
        stopQueueBtn.addEventListener('click', () => stopAutoContinueQueue(mesId, { notify: true }));
        tools.appendChild(stopQueueBtn);
      }
      const cancelBtn = el('button', 'stcl-btn stcl-btn-sm', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => {
        if (autoContinueQueue && autoContinueQueue.mesId === mesId) {
          autoContinueQueue = null;
        }
        activeGpuJob?.abortController?.abort();
      });
      tools.appendChild(cancelBtn);
    } else if (isQueued) {
      tools.appendChild(el('span', 'stcl-slot-elapsed is-queued', `自动续画 #${queuePos + 1}`));
      const stopQueueBtn = el('button', 'stcl-btn stcl-btn-sm', '停续');
      stopQueueBtn.type = 'button';
      stopQueueBtn.addEventListener('click', () => stopAutoContinueQueue(mesId, { notify: true }));
      tools.appendChild(stopQueueBtn);
    } else if (curImg && typeof curImg.elapsedSec === 'number') {
      tools.appendChild(el('span', 'stcl-slot-elapsed', `耗时 ${formatElapsedSeconds(curImg.elapsedSec, true)}`));
    }

    if (hasImages) {
      const foldLabel = isCollapsed
        ? (slot.images.length > 1 ? `展开(${slot.images.length})` : '展开')
        : '收起';
      const foldBtn = el('button', 'stcl-btn stcl-btn-sm', foldLabel);
      foldBtn.type = 'button';
      foldBtn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
      foldBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        slot.collapsed = !Boolean(slot.collapsed);
        setFloorRecord(mesId, record);
        renderMessageSlots(mesId);
      });
      tools.appendChild(foldBtn);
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

    // 已生成图片展示区（支持折叠收起，翻页查看始终只占 1 张图高度）
    if (hasImages && !isCollapsed && curImg) {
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
      const elapsedText = typeof curImg.elapsedSec === 'number'
        ? `耗时 ${formatElapsedSeconds(curImg.elapsedSec, true)}`
        : '';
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
        if (elapsedText) {
          nav.append(el('span', 'stcl-pager-elapsed', elapsedText));
        }
      } else {
        nav.append(el('span', '', elapsedText ? `seed: ${curImg.seed || '-'} · ${elapsedText}` : `seed: ${curImg.seed || '-'}`));
      }

      const actions = el('div', 'stcl-slot-tools');
      const redrawBtn = el('button', 'stcl-btn stcl-btn-sm', '重画');
      redrawBtn.type = 'button';
      redrawBtn.disabled = Boolean(isRunning || isQueued);
      redrawBtn.addEventListener('click', () => triggerSlotGenerate(mesId, slotIndex, { allowContinue: false }));

      const delBtn = el('button', 'stcl-btn stcl-btn-danger stcl-btn-sm', '删图');
      delBtn.type = 'button';
      delBtn.addEventListener('click', async () => {
        const removed = slot.images.splice(idx, 1)[0];
        slot.activeIndex = Math.max(0, slot.images.length - 1);
        setFloorRecord(mesId, record);
        renderMessageSlots(mesId);
        if (removed?.ref) {
          const delRes = await deleteStoredImageRef(removed.ref);
          if (delRes.ok) {
            window.toastr?.info?.(delRes.storage === 'server' ? '已删除本地图片文件' : '已删除本地缓存图片');
          } else {
            window.toastr?.warning?.(`已从本楼移除图片，但本地文件未删除：${delRes.error || '未知原因'}`);
          }
        }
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
      queue: autoContinueQueue && autoContinueQueue.mesId === mesId ? autoContinueQueue.pendingIndices : [],
      slots: (record?.slots || []).map((s) => {
        const imgs = Array.isArray(s.images) ? s.images : [];
        const ai = s.activeIndex || 0;
        const activeImg = imgs[ai] || null;
        return {
          id: s.id,
          p: s.after_paragraph,
          t: s.title,
          pr: s.prompt,
          er: s.error || '',
          ai,
          ic: imgs.length,
          col: Boolean(s.collapsed),
          el: activeImg && typeof activeImg.elapsedSec === 'number' ? activeImg.elapsedSec : '',
        };
      }),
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
      mesText.querySelector(':scope .stcl-slot, :scope .stcl-floor-notice, :scope .stcl-trigger-bar, :scope .stcl-floor-actions')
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
      mesText.querySelectorAll(':scope .stcl-slot, :scope .stcl-floor-notice, :scope .stcl-trigger-bar, :scope .stcl-floor-actions').forEach((n) => n.remove());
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

      // 本楼已有插图位时，在底部留一个轻量操作条，随时可一键重新分析或清空插图位
      const floorBar = el('div', 'stcl-floor-actions');
      const reanalyzeBtn = el('button', 'stcl-btn stcl-btn-sm', '重新分析本楼');
      reanalyzeBtn.type = 'button';
      reanalyzeBtn.addEventListener('click', () => analyzeMessageSlots(mesId, { force: true }));

      const clearFloorBtn = el('button', 'stcl-btn stcl-btn-sm stcl-btn-danger', '清空插图位');
      clearFloorBtn.type = 'button';
      let armedClear = false;
      let clearTimer = null;
      clearFloorBtn.addEventListener('click', () => {
        if (!armedClear) {
          armedClear = true;
          clearFloorBtn.textContent = '确认清空';
          clearFloorBtn.classList.add('armed');
          clearTimer = setTimeout(() => {
            armedClear = false;
            clearFloorBtn.textContent = '清空插图位';
            clearFloorBtn.classList.remove('armed');
          }, 3000);
          return;
        }
        if (clearTimer) clearTimeout(clearTimer);
        if (activeGpuJob && activeGpuJob.mesId === mesId) {
          activeGpuJob.abortController?.abort();
        }
        deleteFloorRecord(mesId);
        renderMessageSlots(mesId, { forceDom: true });
        window.toastr?.info?.('已清空本楼插图提示词，可随时重新分析');
      });

      floorBar.append(reanalyzeBtn, clearFloorBtn);
      const hudNode = mesText.querySelector('[data-qfp-hud], .qfp-hud-root');
      if (hudNode && hudNode.parentElement === mesText) {
        hudNode.insertAdjacentElement('beforebegin', floorBar);
      } else {
        mesText.appendChild(floorBar);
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
        const groupName = normalizeWorldbookName(embedded.name || char?.name || '') || '内置世界书';
        sources.push({
          id: '__embedded__',
          groupName,
          label: `当前角色内置世界书：${groupName}（${entriesArr.length} 条）`,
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
          groupName: normalizeWorldbookName(boundWorld),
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
      sources.push({
        id: `lazy:${wName}`,
        groupName: normalizeWorldbookName(wName),
        label: `世界书：${wName}（点击加载）`,
        worldName: wName,
        entries: null,
      });
    }

    return sources;
  }

  function getSourceWorldbookName(src) {
    return normalizeWorldbookName(src?.groupName || src?.worldName || '');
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

  function collectKnownWorldbooks(vault, wbCtx) {
    const out = [];
    const seen = new Set();
    const pushName = (raw) => {
      const clean = normalizeWorldbookName(raw);
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    };
    const ctx = getCtx();
    if (Array.isArray(wbCtx?.preferredBooks)) wbCtx.preferredBooks.forEach(pushName);
    if (Array.isArray(vault)) vault.forEach((item) => pushName(item?.worldbook));
    if (Array.isArray(ctx.worldNames)) ctx.worldNames.forEach(pushName);
    if (Array.isArray(window.world_names)) window.world_names.forEach(pushName);
    return out;
  }

  function renderVaultList(container, summaryBadge, uiState = {}) {
    container.replaceChildren();
    const state = uiState;
    if (!(state.expandedBooks instanceof Set)) state.expandedBooks = new Set();
    if (!(state.editingCharIds instanceof Set)) state.editingCharIds = new Set();
    if (typeof state.onlyEnabled !== 'boolean') state.onlyEnabled = false;

    const settings = getSettings();
    const cardKey = getActiveCharKey();
    const wbCtx = getCurrentCardWorldbookContext();
    const enabledSet = new Set(getCardEnabledIds(cardKey));
    const vault = settings.characterVault || [];

    const allGroups = groupVaultByWorldbook(vault, {
      preferredBooks: wbCtx.preferredBooks,
      enabledIds: enabledSet,
      onlyEnabled: false,
    });
    const knownWorldbooks = collectKnownWorldbooks(vault, wbCtx);

    if (state.initializedForCard !== cardKey) {
      state.initializedForCard = cardKey;
      state.expandedBooks.clear();
      const currentGroups = allGroups.filter((g) => g.isCurrentCard);
      if (currentGroups.length > 0) {
        currentGroups.forEach((g) => state.expandedBooks.add(g.key));
      } else {
        const firstActive = allGroups.find((g) => g.enabledCount > 0);
        if (firstActive) state.expandedBooks.add(firstActive.key);
        else if (allGroups[0]) state.expandedBooks.add(allGroups[0].key);
      }
    }

    const updateSummary = () => {
      if (!summaryBadge) return;
      const latestEnabled = new Set(getCardEnabledIds(cardKey));
      const activeCount = vault.filter((c) => latestEnabled.has(c.id)).length;
      summaryBadge.textContent = `共 ${vault.length} 位 · ${allGroups.length} 册 · 本卡已启 ${activeCount} 位`;
      summaryBadge.className = `stcl-badge ${activeCount > 0 ? 'ok' : 'warn'}`;
    };
    updateSummary();

    const groups = state.onlyEnabled
      ? groupVaultByWorldbook(vault, {
          preferredBooks: wbCtx.preferredBooks,
          enabledIds: enabledSet,
          onlyEnabled: true,
        })
      : allGroups;

    if (vault.length === 0) {
      container.appendChild(
        el('div', 'stcl-empty', '角色卷宗尚无记录。可点上方「新建角色」手填，或展开下方「从世界书提取新角色档案」。')
      );
      return [];
    }

    if (groups.length === 0) {
      container.appendChild(
        el('div', 'stcl-empty', '当前角色卡尚未启用任何角色，可关闭「仅看本卡已启」后展开对应世界书勾选。')
      );
      return [];
    }

    const saveCallbacks = [];

    groups.forEach((group) => {
      const isExpanded = state.expandedBooks.has(group.key);
      const groupCard = el('div', `stcl-wb-group${group.isCurrentCard ? ' is-current' : ''}${isExpanded ? ' is-open' : ''}`);

      // 第一层：世界书分册标题栏
      const groupHead = el('div', 'stcl-wb-group-head');
      const toggleBtn = el('button', 'stcl-wb-group-toggle');
      toggleBtn.type = 'button';
      toggleBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');

      const arrowEl = el('span', 'stcl-wb-group-arrow', isExpanded ? '▾' : '▸');
      arrowEl.setAttribute('aria-hidden', 'true');
      const titleEl = el('span', 'stcl-wb-group-title', group.label);
      const countEl = el(
        'span',
        `stcl-pill ${group.enabledCount > 0 ? 'pos' : ''}`.trim(),
        `已启 ${group.enabledCount}/${group.totalCount}`
      );
      toggleBtn.append(arrowEl, titleEl);
      if (group.isCurrentCard) {
        toggleBtn.appendChild(el('span', 'stcl-wb-current-tag', '当前卡'));
      }
      toggleBtn.appendChild(countEl);
      const rerender = () => {
        if (typeof state.rerender === 'function') {
          state.rerender();
        } else {
          renderVaultList(container, summaryBadge, state);
        }
      };

      toggleBtn.addEventListener('click', () => {
        if (state.expandedBooks.has(group.key)) {
          state.expandedBooks.delete(group.key);
        } else {
          state.expandedBooks.add(group.key);
        }
        rerender();
      });

      const groupActions = el('div', 'stcl-wb-group-actions');
      const enableAllBtn = el('button', 'stcl-btn stcl-btn-sm', '全启本册');
      enableAllBtn.type = 'button';
      enableAllBtn.addEventListener('click', () => {
        setCharsEnabledForCard(group.items.map((i) => i.id), true, cardKey);
        rerender();
        window.toastr?.success?.(`已在本卡启用「${group.label}」全部 ${group.totalCount} 位角色`);
      });

      const disableAllBtn = el('button', 'stcl-btn stcl-btn-sm', '全关本册');
      disableAllBtn.type = 'button';
      disableAllBtn.addEventListener('click', () => {
        setCharsEnabledForCard(group.items.map((i) => i.id), false, cardKey);
        rerender();
        window.toastr?.info?.(`已在本卡关闭「${group.label}」全部 ${group.totalCount} 位角色`);
      });

      groupActions.append(enableAllBtn, disableAllBtn);
      groupHead.append(toggleBtn, groupActions);
      groupCard.appendChild(groupHead);

      if (isExpanded) {
        const groupBody = el('div', 'stcl-wb-group-body');

        group.items.forEach((item) => {
          const isEditing = state.editingCharIds.has(item.id);
          const rowCard = el('div', `stcl-char-row-card${isEditing ? ' is-editing' : ''}`);

          // 第二层：默认紧凑一行（左侧开关 + 角色名与简览 + 右侧编辑按钮）
          const compactRow = el('div', 'stcl-char-compact');
          const enableCb = document.createElement('input');
          enableCb.type = 'checkbox';
          enableCb.className = 'stcl-switch';
          enableCb.checked = enabledSet.has(item.id);
          enableCb.setAttribute('aria-label', `本卡启用 ${item.name || '未命名角色'}`);

          const metaBtn = el('button', 'stcl-char-meta');
          metaBtn.type = 'button';
          const nameEl = el('span', 'stcl-char-name', item.name || '未命名角色');
          const makeSubText = (aliasesArr, appStr) => {
            if (Array.isArray(aliasesArr) && aliasesArr.length > 0) {
              return `别名：${aliasesArr.join('、')}`;
            }
            const trimmedApp = String(appStr || '').trim();
            if (trimmedApp) return trimmedApp.length > 26 ? `${trimmedApp.slice(0, 26)}…` : trimmedApp;
            return '点右侧「编辑」补充外貌';
          };
          const subEl = el('span', 'stcl-char-sub', makeSubText(item.aliases, item.appearance));
          metaBtn.append(nameEl, subEl);

          const editBtn = el('button', 'stcl-btn stcl-btn-sm', isEditing ? '收起' : '编辑');
          editBtn.type = 'button';

          const toggleEdit = () => {
            if (state.editingCharIds.has(item.id)) {
              state.editingCharIds.delete(item.id);
            } else {
              state.editingCharIds.add(item.id);
            }
            rerender();
          };
          metaBtn.addEventListener('click', toggleEdit);
          editBtn.addEventListener('click', toggleEdit);

          enableCb.addEventListener('change', () => {
            setCharEnabledForCard(item.id, enableCb.checked, cardKey);
            if (enableCb.checked) enabledSet.add(item.id);
            else enabledSet.delete(item.id);
            updateSummary();
            if (state.onlyEnabled && !enableCb.checked) {
              rerender();
              return;
            }
            const groupEnabledNow = group.items.filter((x) => enabledSet.has(x.id)).length;
            countEl.textContent = `已启 ${groupEnabledNow}/${group.totalCount}`;
            countEl.className = `stcl-pill ${groupEnabledNow > 0 ? 'pos' : ''}`.trim();
          });

          compactRow.append(enableCb, metaBtn, editBtn);
          rowCard.appendChild(compactRow);

          // 展开编辑面板（4 格视觉字段 + 所属世界书归属整理）
          if (isEditing) {
            const editor = el('div', 'stcl-char-editor');

            const topRow = el('div', 'stcl-char-top');
            const nameInput = isolateField(el('input', 'stcl-input'));
            nameInput.placeholder = '角色姓名';
            nameInput.value = item.name || '';
            nameInput.setAttribute('aria-label', '角色姓名');

            const saveState = el('span', 'stcl-pill pos', '已保存');
            topRow.append(nameInput, saveState);

            const fieldsWrap = el('div', 'stcl-char-fields');

            // 所属世界书整理字段（老角色可一键归类或新建分类）
            const wbField = el('div', 'stcl-field');
            wbField.appendChild(el('label', 'stcl-label', '所属世界书（可将老角色整理到对应书架）'));
            const wbAssignRow = el('div', 'stcl-wb-assign-row');
            const wbSelectInput = isolateField(el('select', 'stcl-select'));

            const ungroupedOpt = document.createElement('option');
            ungroupedOpt.value = '';
            ungroupedOpt.textContent = UNGROUPED_WORLDBOOK_LABEL;
            wbSelectInput.appendChild(ungroupedOpt);

            knownWorldbooks.forEach((wbName) => {
              const opt = document.createElement('option');
              opt.value = wbName;
              opt.textContent = wbName;
              wbSelectInput.appendChild(opt);
            });

            const customOpt = document.createElement('option');
            customOpt.value = '__custom__';
            customOpt.textContent = '＋ 自定义新世界书名…';
            wbSelectInput.appendChild(customOpt);

            const curWb = normalizeWorldbookName(item.worldbook);
            wbSelectInput.value = curWb;

            const customWbInput = isolateField(el('input', 'stcl-input'));
            customWbInput.placeholder = '输入新的世界书名称，保存后自动归类';
            customWbInput.style.display = 'none';

            wbAssignRow.append(wbSelectInput, customWbInput);
            wbField.appendChild(wbAssignRow);

            const aliasField = el('div', 'stcl-field');
            aliasField.appendChild(el('label', 'stcl-label', '识别别名（逗号隔开，如：师尊, 宫主）'));
            const aliasInput = isolateField(el('input', 'stcl-input'));
            aliasInput.placeholder = '用于从剧情正文自动识别人物身份';
            aliasInput.value = Array.isArray(item.aliases) ? item.aliases.join(', ') : '';
            aliasField.appendChild(aliasInput);

            const appField = el('div', 'stcl-field');
            appField.appendChild(el('label', 'stcl-label', '固定容貌与体态（始终带入，不限字数）'));
            const appInput = isolateField(el('textarea', 'stcl-textarea'));
            appInput.placeholder = '视觉年龄、脸型眉眼、瞳色、发色发型与发饰、肤色、身材轮廓等固定特征';
            appInput.value = item.appearance || '';
            appField.appendChild(appInput);

            const outfitGrid = el('div', 'stcl-outfit-grid');

            const upperField = el('div', 'stcl-field');
            upperField.appendChild(el('label', 'stcl-label', '默认上装（近景与全身带入）'));
            const upperInput = isolateField(el('textarea', 'stcl-textarea stcl-textarea-compact'));
            upperInput.placeholder = '上衣款式、领口袖口、领结配饰、外套配色等';
            upperInput.value = item.upperOutfit || '';
            upperField.appendChild(upperInput);

            const lowerField = el('div', 'stcl-field');
            lowerField.appendChild(el('label', 'stcl-label', '默认下装与鞋袜（仅中景/全身带入）'));
            const lowerInput = isolateField(el('textarea', 'stcl-textarea stcl-textarea-compact'));
            lowerInput.placeholder = '裙裤款式长度、袜子质地配色、鞋履细节';
            lowerInput.value = item.lowerOutfit || '';
            lowerField.appendChild(lowerInput);

            outfitGrid.append(upperField, lowerField);

            const nsfwField = el('div', 'stcl-field');
            nsfwField.appendChild(el('label', 'stcl-label', '亲密/褪衣补充（可选，亲密场景带入）'));
            const nsfwInput = isolateField(el('input', 'stcl-input'));
            nsfwInput.placeholder = '褪衣后的体态肌肤、内衣或贴身细节（日常可留空）';
            nsfwInput.value = item.nsfwBody || '';
            nsfwField.appendChild(nsfwInput);

            fieldsWrap.append(wbField, aliasField, appField, outfitGrid, nsfwField);

            const footRow = el('div', 'stcl-char-foot');
            const footTip = el('span', 'stcl-hint', `当前归属：${curWb || UNGROUPED_WORLDBOOK_LABEL}`);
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
            wbSelectInput.addEventListener('change', () => {
              const isCustom = wbSelectInput.value === '__custom__';
              customWbInput.style.display = isCustom ? '' : 'none';
              if (isCustom) customWbInput.focus();
              markDirty();
            });
            customWbInput.addEventListener('input', markDirty);
            nameInput.addEventListener('input', markDirty);
            aliasInput.addEventListener('input', markDirty);
            appInput.addEventListener('input', markDirty);
            upperInput.addEventListener('input', markDirty);
            lowerInput.addEventListener('input', markDirty);
            nsfwInput.addEventListener('input', markDirty);

            const commitSave = (silentToast = false) => {
              const rawNextWb = wbSelectInput.value === '__custom__' ? customWbInput.value : wbSelectInput.value;
              const nextWb = normalizeWorldbookName(rawNextWb);
              const prevWb = normalizeWorldbookName(item.worldbook);
              const saved = saveVaultCharacter({
                id: item.id,
                name: nameInput.value,
                worldbook: nextWb,
                aliases: aliasInput.value,
                appearance: appInput.value,
                upperOutfit: upperInput.value,
                lowerOutfit: lowerInput.value,
                nsfwBody: nsfwInput.value,
              });
              saveState.textContent = '已保存';
              saveState.className = 'stcl-pill pos';
              if (!silentToast) {
                window.toastr?.success?.(
                  nextWb !== prevWb
                    ? `已保存并移至「${nextWb || UNGROUPED_WORLDBOOK_LABEL}」`
                    : `已保存角色「${nameInput.value.trim() || '未命名角色'}」`
                );
              }
              if (nextWb !== prevWb) {
                state.expandedBooks.add(nextWb);
                rerender();
              } else if (saved) {
                nameEl.textContent = saved.name || '未命名角色';
                subEl.textContent = makeSubText(saved.aliases, saved.appearance);
                enableCb.setAttribute('aria-label', `本卡启用 ${saved.name || '未命名角色'}`);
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
              state.editingCharIds.delete(item.id);
              deleteVaultCharacter(item.id);
              rerender();
              window.toastr?.info?.(`已删除角色「${item.name}」`);
            });

            actionWrap.append(delBtn, saveBtn);
            footRow.append(footTip, actionWrap);
            editor.append(topRow, fieldsWrap, footRow);
            rowCard.appendChild(editor);
          }

          groupBody.appendChild(rowCard);
        });

        groupCard.appendChild(groupBody);
      }

      container.appendChild(groupCard);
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
    const panelSubEl = el('div', 'stcl-panel-sub', '');
    const updatePanelSub = () => {
      panelSubEl.textContent = `当前角色卡：${getActiveCharKey()} · 画坊：${getActiveWorkflowPreset().name}`;
    };
    updatePanelSub();
    titleWrap.append(h1, panelSubEl);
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

    // --- 5 标签页导航 ---
    const tabsBar = el('div', 'stcl-tabs');
    tabsBar.setAttribute('role', 'tablist');
    const body = el('div', 'stcl-panel-body');

    const tabDefs = [
      { id: 'chars', label: '角色卷宗' },
      { id: 'llm', label: '轻量编导' },
      { id: 'comfy', label: '电脑画坊' },
      { id: 'gallery', label: '本地图库' },
      { id: 'diag', label: '设置日志' },
    ];
    const tabBtns = {};
    const tabPanes = {};
    let triggerGalleryLoad = null;

    const switchTab = (tabId) => {
      for (const def of tabDefs) {
        const active = def.id === tabId;
        tabBtns[def.id].classList.toggle('active', active);
        tabBtns[def.id].setAttribute('aria-selected', active ? 'true' : 'false');
        tabPanes[def.id].hidden = !active;
      }
      if (tabId === 'diag') refreshDiagView();
      if (tabId === 'gallery') triggerGalleryLoad?.();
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
    // Tab 1: 角色卷宗（按世界书分册收纳 + 紧凑一行开关 + 折叠世界书提取）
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

    const vaultUiState = {
      initializedForCard: null,
      expandedBooks: new Set(),
      editingCharIds: new Set(),
      onlyEnabled: false,
      rerender: null,
    };

    const filterRow = el('div', 'stcl-vault-filter-row');
    const filterHint = el('div', 'stcl-hint', '按世界书分册整理；打开“本卡启用”的角色会在生图时按人名匹配。');
    const onlyEnabledLbl = el('label', 'stcl-switch-label stcl-filter-switch');
    const onlyEnabledCb = document.createElement('input');
    onlyEnabledCb.type = 'checkbox';
    onlyEnabledCb.className = 'stcl-switch';
    onlyEnabledCb.checked = false;
    onlyEnabledLbl.append(onlyEnabledCb, document.createTextNode('仅看本卡已启'));
    filterRow.append(filterHint, onlyEnabledLbl);

    const vaultListBox = el('div', 'stcl-char-list');
    let currentSaveCallbacks = [];
    const syncVaultView = () => {
      currentSaveCallbacks = renderVaultList(vaultListBox, summaryBadge, vaultUiState);
    };
    vaultUiState.rerender = syncVaultView;
    refreshOpenVaultUi = syncVaultView;

    onlyEnabledCb.addEventListener('change', () => {
      vaultUiState.onlyEnabled = onlyEnabledCb.checked;
      syncVaultView();
    });

    addCharBtn.addEventListener('click', () => {
      const openNamedBook = Array.from(vaultUiState.expandedBooks).find((b) => normalizeWorldbookName(b));
      const targetBook = openNamedBook || getCurrentCardWorldbookContext().defaultWorldbook || '';
      const created = saveVaultCharacter(
        { name: '新角色', worldbook: targetBook, aliases: [], appearance: '' },
        { enableForCurrentCard: true }
      );
      vaultUiState.expandedBooks.add(targetBook);
      if (created?.id) vaultUiState.editingCharIds.add(created.id);
      syncVaultView();
      const firstInput = vaultListBox.querySelector('.stcl-char-editor .stcl-input');
      if (firstInput) {
        firstInput.focus();
        firstInput.select?.();
      }
    });

    saveAllBtn.addEventListener('click', () => {
      if (currentSaveCallbacks.length === 0) {
        window.toastr?.info?.('当前没有展开编辑中的角色（点击角色右侧「编辑」可修改）');
        return;
      }
      currentSaveCallbacks.forEach((fn) => fn(true));
      window.toastr?.success?.(`已保存当前展开的 ${currentSaveCallbacks.length} 位角色档案`);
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

        const targetBook = getSourceWorldbookName(src);
        const targetBookKey = targetBook.toLowerCase();
        for (const item of list) {
          const itemNameKey = item.name.trim().toLowerCase();
          const matched =
            settings.characterVault.find(
              (c) =>
                normalizeWorldbookName(c.worldbook).toLowerCase() === targetBookKey &&
                String(c.name || '').trim().toLowerCase() === itemNameKey
            ) ||
            settings.characterVault.find(
              (c) =>
                !normalizeWorldbookName(c.worldbook) &&
                String(c.name || '').trim().toLowerCase() === itemNameKey
            );
          saveVaultCharacter(
            {
              id: matched?.id,
              name: item.name,
              worldbook: targetBook,
              aliases: item.aliases,
              appearance: item.appearance,
              upperOutfit: item.upperOutfit,
              lowerOutfit: item.lowerOutfit,
              nsfwBody: item.nsfwBody,
            },
            { enableForCurrentCard: true }
          );
        }
        vaultUiState.expandedBooks.add(targetBook);
        syncVaultView();
        const bookLabel = targetBook || UNGROUPED_WORLDBOOK_LABEL;
        const okMsg = `提取成功：已存入「${bookLabel}」并启用 ${list.length} 位角色，点角色右侧「编辑」可微调。`;
        charStatus.set(okMsg, 'ok');
        recordDiag({ status: okMsg });
        window.toastr?.success?.(`已存入「${bookLabel}」并启用 ${list.length} 位角色`);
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
      filterRow,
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
      ['st_proxy', '酒馆后端转发 (/api/backends/chat-completions/*)（手机端推荐，防跨域）'],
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
    // Tab 3: 电脑画坊（连接检测 + 多套 LoRA 工作流方案与自动触发词）
    // =====================================================
    const paneComfy = tabPanes.comfy;
    const comfyConnCard = el('div', 'stcl-surface-card');
    comfyConnCard.appendChild(el('div', 'stcl-section-title', '局域网连接'));
    const comfyUrlField = mkInputField('电脑 ComfyUI 局域网地址', 'text', 'http://192.168.1.100:8188', settings.comfyUrl, (v) => {
      settings.comfyUrl = v.trim();
      saveSettings();
    });

    const comfyTransWrap = el('div', 'stcl-field');
    comfyTransWrap.appendChild(el('label', 'stcl-label', '连接方式'));
    const comfyTransSelect = isolateField(el('select', 'stcl-select'));
    [
      ['st_proxy', '酒馆后端转发 (/api/sd/comfy/generate)（手机端推荐，防跨域拦截）'],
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
    const autoContinueCheckboxes = [];
    const setAutoContinueSetting = (v) => {
      settings.autoContinueGenerate = Boolean(v);
      saveSettings();
      autoContinueCheckboxes.forEach((cb) => {
        if (cb.checked !== settings.autoContinueGenerate) cb.checked = settings.autoContinueGenerate;
      });
      if (!settings.autoContinueGenerate) {
        stopAutoContinueQueue(null, { notify: false });
      }
    };

    const comfyAutoContinue = mkCheck(
      '自动延续生图（点某张「绘入此幕」后，自动依次画完其后所有未生成的图）',
      Boolean(settings.autoContinueGenerate),
      setAutoContinueSetting
    );
    autoContinueCheckboxes.push(comfyAutoContinue.cb);
    comfyConnCard.append(comfyUrlField.wrap, comfyTransWrap, comfyAutoContinue.row, testComfyBtn, comfyStatus.box);

    // 多套 LoRA 工作流方案卡片
    const wfPresetCard = el('div', 'stcl-surface-card');
    wfPresetCard.appendChild(el('div', 'stcl-section-title', '画坊方案与 LoRA 触发词'));
    wfPresetCard.appendChild(
      el('div', 'stcl-hint', '可为不同主模型/LoRA 分别保存工作流 JSON 与专属触发词；生图时自动按所选方案拼合提示词并保留你在电脑导出的所有节点参数。')
    );

    const presetBar = el('div', 'stcl-preset-bar');
    const presetSelect = isolateField(el('select', 'stcl-select'));
    const addPresetBtn = el('button', 'stcl-btn', '新建方案');
    addPresetBtn.type = 'button';
    const delPresetBtn = el('button', 'stcl-btn stcl-btn-danger stcl-btn-sm', '删除方案');
    delPresetBtn.type = 'button';
    presetBar.append(presetSelect, addPresetBtn, delPresetBtn);

    const presetNameField = mkInputField('方案名称（如：拍立得写实 / 古风水墨）', 'text', '默认工作流', '', () => {});
    const presetPrefixField = mkInputField(
      'LoRA 触发词 / 固定前置词（可选，生图时自动拼在提示词开头）',
      'textarea',
      '例如：即影即时人像摄影，柔和自然胶片光感',
      '',
      () => {},
      'stcl-textarea stcl-textarea-compact'
    );
    const presetSuffixField = mkInputField(
      '固定后置质感词（可选，自动拼在提示词末尾）',
      'text',
      '例如：细腻皮肤纹理，高细节实拍质感',
      '',
      () => {}
    );
    const wfField = mkInputField(
      'ComfyUI API 工作流 JSON（工作流内包含 %prompt% 和 %seed% 即可）',
      'textarea',
      '点下方“导入工作流 JSON”或直接粘贴 API 格式 JSON',
      '',
      () => {},
      'stcl-textarea stcl-textarea-code'
    );

    let armedDelPreset = false;
    let delPresetTimer = null;

    const refreshPresetUi = () => {
      const list = migrateWorkflowPresets(settings);
      const active = getActiveWorkflowPreset();
      presetSelect.replaceChildren();
      list.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        presetSelect.appendChild(opt);
      });
      presetSelect.value = active.id;
      presetNameField.inp.value = active.name || '';
      presetPrefixField.inp.value = active.prefixPrompt || '';
      presetSuffixField.inp.value = active.suffixPrompt || '';
      wfField.inp.value = active.workflowJson || '';
      settings.workflowJson = active.workflowJson || '';
      delPresetBtn.disabled = list.length <= 1;
      armedDelPreset = false;
      delPresetBtn.textContent = '删除方案';
      delPresetBtn.classList.remove('armed');
      updatePanelSub();
    };

    presetSelect.addEventListener('change', () => {
      settings.activeWorkflowPresetId = presetSelect.value;
      saveSettings();
      refreshPresetUi();
    });

    presetNameField.inp.addEventListener('change', () => {
      const active = getActiveWorkflowPreset();
      active.name = presetNameField.inp.value.trim() || '未命名方案';
      saveSettings();
      refreshPresetUi();
    });
    presetPrefixField.inp.addEventListener('change', () => {
      const active = getActiveWorkflowPreset();
      active.prefixPrompt = presetPrefixField.inp.value.trim();
      saveSettings();
    });
    presetSuffixField.inp.addEventListener('change', () => {
      const active = getActiveWorkflowPreset();
      active.suffixPrompt = presetSuffixField.inp.value.trim();
      saveSettings();
    });
    wfField.inp.addEventListener('change', () => {
      const active = getActiveWorkflowPreset();
      active.workflowJson = wfField.inp.value.trim();
      settings.workflowJson = active.workflowJson;
      saveSettings();
    });

    addPresetBtn.addEventListener('click', () => {
      const list = migrateWorkflowPresets(settings);
      const newId = `wf_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      list.push({
        id: newId,
        name: `新画坊方案 ${list.length + 1}`,
        prefixPrompt: '',
        suffixPrompt: '',
        workflowJson: '',
      });
      settings.activeWorkflowPresetId = newId;
      saveSettings();
      refreshPresetUi();
      presetNameField.inp.focus();
      presetNameField.inp.select?.();
    });

    delPresetBtn.addEventListener('click', () => {
      const list = migrateWorkflowPresets(settings);
      if (list.length <= 1) return;
      if (!armedDelPreset) {
        armedDelPreset = true;
        delPresetBtn.textContent = '确认删除';
        delPresetBtn.classList.add('armed');
        delPresetTimer = setTimeout(() => {
          armedDelPreset = false;
          delPresetBtn.textContent = '删除方案';
          delPresetBtn.classList.remove('armed');
        }, 3000);
        return;
      }
      if (delPresetTimer) clearTimeout(delPresetTimer);
      const active = getActiveWorkflowPreset();
      settings.workflowPresets = list.filter((p) => p.id !== active.id);
      settings.activeWorkflowPresetId = settings.workflowPresets[0]?.id || '';
      saveSettings();
      refreshPresetUi();
      window.toastr?.info?.(`已删除画坊方案「${active.name}」`);
    });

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
          if (!text.includes('%prompt%')) {
            window.toastr?.warning?.('未在该工作流中检测到 %prompt%，请确认正面提示词节点的 text 中包含 %prompt%');
          } else {
            window.toastr?.success?.('工作流导入并保存成功');
          }
          const active = getActiveWorkflowPreset();
          active.workflowJson = text;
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
    comfyBtnRow.append(importWfBtn, fileInput);

    wfPresetCard.append(
      presetBar,
      presetNameField.wrap,
      presetPrefixField.wrap,
      presetSuffixField.wrap,
      comfyBtnRow,
      el('div', 'stcl-hint', '提示：Turbo 类写实模型建议在电脑端把工作流步数设为 10、CFG=1，导出 API JSON 后导入此处即可长期复用。'),
      wfField.wrap
    );
    paneComfy.append(comfyConnCard, wfPresetCard);
    refreshPresetUi();

    // =====================================================
    // Tab 4: 本地图库（直接浏览并安全清理手机/酒馆本地生图文件）
    // =====================================================
    const paneGallery = tabPanes.gallery;
    let galleryItems = [];
    let galleryFolders = [];
    let selectedFolder = '__all__';
    let onlyPluginImages = true;
    const selectedRefs = new Set();
    let galleryLoaded = false;
    let galleryLoading = false;
    let armedBatchDel = false;
    let batchDelTimer = null;

    const galleryToolbar = el('div', 'stcl-toolbar');
    const galleryBadge = el('div', 'stcl-badge', '等待扫描本地图片...');
    const refreshGalleryBtn = el('button', 'stcl-btn stcl-btn-primary', '刷新图库');
    refreshGalleryBtn.type = 'button';
    galleryToolbar.append(galleryBadge, refreshGalleryBtn);

    const galleryCtrlCard = el('div', 'stcl-card');
    const galleryFilterRow = el('div', 'stcl-gallery-controls');
    const folderLabelWrap = el('div', 'stcl-field');
    folderLabelWrap.appendChild(el('span', 'stcl-label', '查看目录'));
    const folderSelect = el('select', 'stcl-select');
    folderLabelWrap.appendChild(folderSelect);

    const pluginOnlyCheck = mkCheck('仅显示本插件生成图 (stcl_)', true, (checked) => {
      onlyPluginImages = checked;
      renderGalleryGrid();
    });

    const galleryBatchRow = el('div', 'stcl-btn-row');
    const selectAllBtn = el('button', 'stcl-btn stcl-btn-sm', '全选当前');
    selectAllBtn.type = 'button';
    const clearSelBtn = el('button', 'stcl-btn stcl-btn-sm', '取消全选');
    clearSelBtn.type = 'button';
    const batchDelBtn = el('button', 'stcl-btn stcl-btn-danger stcl-btn-sm', '删除选中');
    batchDelBtn.type = 'button';
    galleryBatchRow.append(selectAllBtn, clearSelBtn, batchDelBtn);

    galleryFilterRow.append(folderLabelWrap, pluginOnlyCheck.row, galleryBatchRow);
    const galleryStatusEl = el('div', 'stcl-hint', '删除会同步从硬盘移除图片文件（不再需要去 Termux 手动删图），并清理当前聊天的残余引用。');
    galleryCtrlCard.append(galleryFilterRow, galleryStatusEl);

    const galleryGridEl = el('div', 'stcl-gallery-grid');
    paneGallery.append(galleryToolbar, galleryCtrlCard, galleryGridEl);

    function resetBatchArm() {
      armedBatchDel = false;
      if (batchDelTimer) {
        clearTimeout(batchDelTimer);
        batchDelTimer = null;
      }
      batchDelBtn.classList.remove('armed');
    }

    function getFilteredGalleryItems() {
      return galleryItems.filter((item) => {
        if (onlyPluginImages && !item.isPlugin) return false;
        if (selectedFolder !== '__all__' && item.folderKey !== selectedFolder) return false;
        return true;
      });
    }

    function syncFolderOptions() {
      const prev = selectedFolder;
      folderSelect.innerHTML = '';
      const addOpt = (val, label) => {
        const o = document.createElement('option');
        o.value = val;
        o.textContent = label;
        folderSelect.appendChild(o);
      };
      addOpt('__all__', '全部图片目录');
      for (const f of galleryFolders) {
        addOpt(f, `user/images/${f}`);
      }
      if (galleryItems.some((it) => it.storage === 'idb')) {
        addOpt('__idb__', '浏览器本地缓存 (IndexedDB)');
      }
      const validVals = Array.from(folderSelect.options).map((o) => o.value);
      selectedFolder = validVals.includes(prev) ? prev : '__all__';
      folderSelect.value = selectedFolder;
    }

    function updateGalleryMeta(filteredList) {
      const visibleSelected = filteredList.filter((it) => selectedRefs.has(it.ref)).length;
      galleryBadge.textContent = `当前 ${filteredList.length} 张 · 已选 ${selectedRefs.size} 张`;
      batchDelBtn.disabled = selectedRefs.size === 0 || galleryLoading;
      if (!armedBatchDel) {
        batchDelBtn.textContent = selectedRefs.size > 0 ? `删除选中 (${selectedRefs.size})` : '删除选中';
      } else {
        batchDelBtn.textContent = `确认永久删 ${selectedRefs.size} 张？`;
      }
      selectAllBtn.disabled = filteredList.length === 0 || galleryLoading;
      clearSelBtn.disabled = selectedRefs.size === 0 && visibleSelected === 0;
    }

    function renderGalleryGrid() {
      galleryGridEl.innerHTML = '';
      const filtered = getFilteredGalleryItems();
      updateGalleryMeta(filtered);

      if (galleryLoading) {
        galleryGridEl.appendChild(el('div', 'stcl-gallery-empty', '正在读取本地图片目录...'));
        return;
      }
      if (filtered.length === 0) {
        galleryGridEl.appendChild(
          el(
            'div',
            'stcl-gallery-empty',
            onlyPluginImages
              ? '当前条件下没有本插件生图。可取消勾选“仅显示本插件生成图”查看其他目录，或点“刷新图库”。'
              : '该目录下暂无本地图片。'
          )
        );
        return;
      }

      for (const item of filtered) {
        const gCard = el('div', 'stcl-gallery-card');
        if (selectedRefs.has(item.ref)) gCard.classList.add('is-selected');

        const gHead = el('div', 'stcl-gallery-card-head');
        const pickLabel = el('label', 'stcl-gallery-pick');
        const pickCb = document.createElement('input');
        pickCb.type = 'checkbox';
        pickCb.className = 'stcl-gallery-check';
        pickCb.checked = selectedRefs.has(item.ref);
        pickCb.addEventListener('change', () => {
          resetBatchArm();
          if (pickCb.checked) {
            selectedRefs.add(item.ref);
          } else {
            selectedRefs.delete(item.ref);
          }
          gCard.classList.toggle('is-selected', pickCb.checked);
          updateGalleryMeta(getFilteredGalleryItems());
        });
        const folderTag = el('span', 'stcl-gallery-folder', item.folderLabel);
        folderTag.title = item.ref;
        pickLabel.append(pickCb, folderTag);

        const singleDelBtn = el('button', 'stcl-btn stcl-btn-danger stcl-btn-sm', '删除');
        singleDelBtn.type = 'button';
        let armedSingle = false;
        let singleTimer = null;
        singleDelBtn.addEventListener('click', async () => {
          if (!armedSingle) {
            armedSingle = true;
            singleDelBtn.textContent = '确认删?';
            singleDelBtn.classList.add('armed');
            singleTimer = setTimeout(() => {
              armedSingle = false;
              singleDelBtn.textContent = '删除';
              singleDelBtn.classList.remove('armed');
            }, 3000);
            return;
          }
          if (singleTimer) clearTimeout(singleTimer);
          singleDelBtn.disabled = true;
          singleDelBtn.textContent = '删除中...';
          const res = await deleteStoredImageRef(item.ref);
          if (res.ok) {
            selectedRefs.delete(item.ref);
            galleryItems = galleryItems.filter((x) => x.ref !== item.ref);
            purgeDeletedRefsFromCurrentChat(new Set([item.ref]));
            window.toastr?.success?.(`已删除 ${item.filename}`);
            renderGalleryGrid();
          } else {
            armedSingle = false;
            singleDelBtn.disabled = false;
            singleDelBtn.textContent = '删除';
            singleDelBtn.classList.remove('armed');
            window.toastr?.error?.(res.error || '删除本地图片失败');
          }
        });
        gHead.append(pickLabel, singleDelBtn);

        const thumbBox = el('div', 'stcl-gallery-thumb-box');
        const thumbImg = el('img', 'stcl-gallery-thumb');
        thumbImg.alt = item.filename;
        thumbImg.loading = 'lazy';
        resolveStoredImageSrc(item.ref).then((resolved) => {
          if (resolved) thumbImg.src = resolved;
        });
        thumbBox.addEventListener('click', () => {
          if (thumbImg.src) openLightbox(thumbImg.src);
        });
        thumbBox.appendChild(thumbImg);

        const gFoot = el('div', 'stcl-gallery-foot');
        const nameEl = el('div', 'stcl-gallery-name', item.filename);
        nameEl.title = item.ref;
        gFoot.appendChild(nameEl);

        gCard.append(gHead, thumbBox, gFoot);
        galleryGridEl.appendChild(gCard);
      }
    }

    async function refreshGalleryView() {
      if (galleryLoading) return;
      galleryLoading = true;
      galleryLoaded = true;
      resetBatchArm();
      refreshGalleryBtn.disabled = true;
      refreshGalleryBtn.textContent = '扫描中...';
      renderGalleryGrid();

      const nextItems = [];
      let serverErr = '';
      try {
        galleryFolders = await listServerImageFolders();
        const folderResults = await Promise.all(
          galleryFolders.map(async (folder) => {
            try {
              return await listServerImagesInFolder(folder);
            } catch (_err) {
              return [];
            }
          })
        );
        for (const list of folderResults) {
          for (const it of list) {
            nextItems.push({
              ...it,
              folderKey: it.folder,
              folderLabel: it.folder,
            });
          }
        }
      } catch (err) {
        serverErr = err.message || String(err);
      }

      const idbKeys = await idbListImageKeys();
      for (const k of idbKeys) {
        nextItems.push({
          folder: 'IndexedDB',
          folderKey: '__idb__',
          folderLabel: '本地缓存',
          filename: k,
          ref: `idb://${k}`,
          storage: 'idb',
          isPlugin: true,
        });
      }

      galleryItems = nextItems;
      const aliveRefs = new Set(nextItems.map((it) => it.ref));
      for (const r of Array.from(selectedRefs)) {
        if (!aliveRefs.has(r)) selectedRefs.delete(r);
      }

      galleryLoading = false;
      refreshGalleryBtn.disabled = false;
      refreshGalleryBtn.textContent = '刷新图库';
      galleryStatusEl.textContent = serverErr
        ? `读取酒馆图片目录提示：${serverErr}（下方仍列出本地缓存图片）`
        : '勾选图片可批量彻底删除，或点击缩略图放大预览。';
      syncFolderOptions();
      renderGalleryGrid();
    }

    triggerGalleryLoad = () => {
      if (!galleryLoaded && !galleryLoading) {
        refreshGalleryView();
      }
    };

    folderSelect.addEventListener('change', () => {
      selectedFolder = folderSelect.value;
      resetBatchArm();
      renderGalleryGrid();
    });
    refreshGalleryBtn.addEventListener('click', () => refreshGalleryView());
    selectAllBtn.addEventListener('click', () => {
      resetBatchArm();
      for (const it of getFilteredGalleryItems()) {
        selectedRefs.add(it.ref);
      }
      renderGalleryGrid();
    });
    clearSelBtn.addEventListener('click', () => {
      resetBatchArm();
      selectedRefs.clear();
      renderGalleryGrid();
    });
    batchDelBtn.addEventListener('click', async () => {
      if (selectedRefs.size === 0 || galleryLoading) return;
      if (!armedBatchDel) {
        armedBatchDel = true;
        batchDelBtn.classList.add('armed');
        batchDelBtn.textContent = `确认永久删 ${selectedRefs.size} 张？`;
        batchDelTimer = setTimeout(() => {
          resetBatchArm();
          updateGalleryMeta(getFilteredGalleryItems());
        }, 3000);
        return;
      }
      resetBatchArm();
      const targets = Array.from(selectedRefs);
      batchDelBtn.disabled = true;
      batchDelBtn.textContent = '批量删除中...';
      const succeeded = new Set();
      const errors = [];
      for (const ref of targets) {
        const r = await deleteStoredImageRef(ref);
        if (r.ok) {
          succeeded.add(ref);
          selectedRefs.delete(ref);
        } else {
          errors.push(r.error || ref);
        }
      }
      if (succeeded.size > 0) {
        galleryItems = galleryItems.filter((it) => !succeeded.has(it.ref));
        purgeDeletedRefsFromCurrentChat(succeeded);
      }
      if (errors.length === 0) {
        window.toastr?.success?.(`已从本地彻底删除 ${succeeded.size} 张图片`);
      } else {
        window.toastr?.warning?.(`已删除 ${succeeded.size} 张，${errors.length} 张失败：${errors[0]}`);
      }
      renderGalleryGrid();
    });

    // =====================================================
    // Tab 5: 设置日志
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
    const diagAutoContinue = mkCheck(
      '自动延续生图（点击生成某张图后，自动按顺序画完其后所有未生成插图）',
      Boolean(settings.autoContinueGenerate),
      setAutoContinueSetting
    );
    autoContinueCheckboxes.push(diagAutoContinue.cb);
    paneDiag.appendChild(diagAutoContinue.row);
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
    const titleB = el('b', '', '绘卷坊 · ComfyUI 段落插图 (st-comfy-lite v1.6.0)');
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
    autoContinueQueue = null;
    reconcileCurrentChatMetadata();
    if (typeof refreshOpenVaultUi === 'function') {
      refreshOpenVaultUi();
    }
    const subEl = document.querySelector('#stcl_panel_backdrop .stcl-panel-sub');
    if (subEl) subEl.textContent = `当前角色卡：${getActiveCharKey()} · 画坊：${getActiveWorkflowPreset().name}`;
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
        renderMessageSlots(Number(mesId), { forceDom: true });
      });
      if (event_types.MESSAGE_EDITED) {
        eventSource.on(event_types.MESSAGE_EDITED, (mesId) => {
          renderMessageSlots(Number(mesId), { forceDom: true });
        });
      }
      if (event_types.MESSAGE_DELETED) {
        eventSource.on(event_types.MESSAGE_DELETED, () => {
          autoContinueQueue = null;
          reconcileCurrentChatMetadata();
          scheduleRenderAll();
        });
      }
      eventSource.on(event_types.MESSAGE_SWIPED, (mesId) => {
        renderMessageSlots(Number(mesId), { forceDom: true });
      });
      eventSource.on(event_types.CHAT_CHANGED, onChatChanged);
    }

    // 监听正文区域重绘（仅响应宿主真实变更，彻底忽略自身插入/移除引发的回调）
    const chatEl = document.getElementById('chat');
    if (chatEl && typeof MutationObserver !== 'undefined') {
      const isOwnNode = (node) =>
        node instanceof Element &&
        (node.matches('.stcl-slot, .stcl-trigger-bar, .stcl-floor-notice, .stcl-floor-actions, [data-stcl-analyze]') ||
          Boolean(node.closest('.stcl-slot, .stcl-trigger-bar, .stcl-floor-notice, .stcl-floor-actions')));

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
