// 主題內容規格：Gemini 的 prompt 和「複製 prompt」共用這一份
// （規格說明見 PLAN.md 第 3 節；改這裡就會同時影響兩邊）

// 內容規則（寫成英文，AI 比較好理解；中文欄位的要求寫在裡面）
const AUDIENCE = `You are creating study material for a Taiwanese adult who lives in the US and already has TOEFL-level English.
Goal: everyday American life vocabulary and phrases that textbooks don't teach.`;

const RULES = `
${AUDIENCE}

Content rules:
- Skip basic words (milk, bread, money, doctor...). Pick words and phrases people actually run into in this place in the US.
- Mix word kinds: about half "thing" (concrete objects you can see), the rest "action" (things you do, e.g. "bag the groceries") and "concept" (abstract ideas or common phrases, e.g. "deductible", "Paper or plastic?").
- Example sentences must sound like real casual American speech, not textbook sentences.
- "zh": Traditional Chinese (Taiwan usage), as SHORT as possible (it is shown on a small card). Put extra explanation in "noteZh".
- "noteZh" (optional, Traditional Chinese): usage tips or US-life tips. Use null if nothing useful to say.
- "exampleZh": natural Traditional Chinese translation of the example.
- "emoji": only if one emoji clearly shows this exact word; otherwise null. Never reuse the same emoji twice in one theme.
- "imageQuery": 1-4 English words to search a stock photo site for this word (a concrete, photographable description). Use null for abstract concepts.
- "pos": e.g. "noun", "verb phrase", "phrase", "adjective".
`.trim();

const DIALOGUE_RULES = `
Dialogue rules:
- 2-3 dialogues covering the most common situations in this place. Each has 3-5 steps.
- Each step: the NPC says one line ("npc") with a Traditional Chinese translation ("npcZh"), then exactly 3 reply choices.
- At least 1 choice is correct. It's good to have 2 correct choices: one polite ("style": "polite") and one casual ("style": "casual").
- Every choice has a short NPC "reaction" (what the NPC says back).
- Wrong choices must be funny or awkward mistakes a foreigner might really make (literal translation, wrong situation, too formal, too rude) — not random nonsense. Each wrong choice has "funny": a short, funny Traditional Chinese description of the awkward result.
- Dialogue "id": short kebab-case English, e.g. "pick-up".
`.trim();

// 主題包範例：讓 AI 知道確切的 JSON 格式
const FORMAT_EXAMPLE = `{
  "format": "eet-theme-v1",
  "theme": { "id": "pharmacy", "name": "Pharmacy", "nameZh": "藥局", "icon": "💊", "color": "#26A69A" },
  "words": [
    { "en": "copay", "zh": "定額自付費", "kind": "concept", "pos": "noun",
      "example": "Your copay for this prescription is $10.", "exampleZh": "這張處方你要自付 10 美元。",
      "noteZh": "有保險時每次看診或領藥要自己付的固定金額。", "emoji": null, "imageQuery": null }
  ],
  "dialogues": [
    { "id": "pick-up", "title": "Picking up a prescription",
      "npc": { "name": "Pharmacist", "emoji": "🧑‍⚕️" },
      "steps": [
        { "npc": "Hi, are you picking up or dropping off?", "npcZh": "嗨，你是來領藥還是交處方？",
          "choices": [
            { "text": "Picking up.", "correct": true, "style": "casual", "reaction": "Okay! Last name?" },
            { "text": "Hi, I'm here to pick up a prescription, please.", "correct": true, "style": "polite", "reaction": "Sure!" },
            { "text": "Dropping off... my body. I feel terrible.", "correct": false, "reaction": "Uh... do you need me to call someone?", "funny": "藥師一臉緊張，手已經伸向電話。" }
          ] }
      ] }
  ]
}`;

// 範例拆成兩半：Gemini 分兩個請求產生（單字、對話），各自只需要看自己那一半
const example = JSON.parse(FORMAT_EXAMPLE);
const WORDS_EXAMPLE = JSON.stringify({ theme: example.theme, words: example.words }, null, 1);
const DIALOGUES_EXAMPLE = JSON.stringify({ dialogues: example.dialogues }, null, 1);

const wordsTask = (placeName) => `Task: create a theme pack for this place: "${placeName}".
- 30-40 words (cover as much of this place as you can).
- theme.id: short kebab-case English (e.g. "dmv", "hair-salon"). theme.name: English name. theme.nameZh: Traditional Chinese name. theme.icon: one fitting emoji. theme.color: a medium-dark hex color that white text is readable on.`;

// Gemini 用：只產生主題資料和單字
export function buildThemeWordsPrompt(placeName) {
  return `${RULES}

${wordsTask(placeName)}

Output format (follow exactly):
${WORDS_EXAMPLE}`;
}

// Gemini 用：只產生對話
export function buildDialoguesPrompt(placeName) {
  return `${AUDIENCE}
Lines must sound like real casual American speech. All Chinese must be Traditional Chinese (Taiwan usage).

${DIALOGUE_RULES}

Task: write the dialogues for this place: "${placeName}".

Output format (follow exactly):
${DIALOGUES_EXAMPLE}`;
}

// 一次產生整個主題的 prompt（「複製 prompt」貼到其他 AI 用）
// placeName：使用者輸入的地點，例如 "DMV" 或 "監理站"
export function buildThemePrompt(placeName) {
  return `${RULES}

${DIALOGUE_RULES}

${wordsTask(placeName)}

Output format (follow exactly):
${FORMAT_EXAMPLE}

Reply with ONLY the JSON (no explanation, no markdown code fence), so it can be pasted directly into the app.`;
}

// 「補充更多單字」的 prompt：給已經有的字，請 AI 產生沒有的
export function buildMoreWordsPrompt(theme, existingWords, count = 20) {
  const existing = existingWords.map((w) => w.en).join(', ');
  const usedEmoji = existingWords.map((w) => w.emoji).filter(Boolean).join(' ');
  return `${RULES}

Task: the theme "${theme.name}" (${theme.nameZh}) already has these words:
${existing}

Add ${count} MORE useful words or phrases for this place that are NOT in the list above (no duplicates, no near-duplicates).
These emoji are already used, do not use them: ${usedEmoji || '(none)'}
Return JSON: { "words": [ ...word objects in the same format as below... ] }

Word object format:
{ "en": "copay", "zh": "定額自付費", "kind": "concept", "pos": "noun",
  "example": "Your copay for this prescription is $10.", "exampleZh": "這張處方你要自付 10 美元。",
  "noteZh": null, "emoji": null, "imageQuery": null }`;
}

// ===== Gemini 的 responseSchema：強制回傳這個結構 =====
// （格式是 Gemini 規定的 OpenAPI 子集：型別用大寫）
const S = (type, extra = {}) => ({ type, ...extra });
const NULLABLE_STRING = S('STRING', { nullable: true });

const WORD_SCHEMA = S('OBJECT', {
  properties: {
    en: S('STRING'), zh: S('STRING'),
    kind: S('STRING', { enum: ['thing', 'action', 'concept'] }),
    pos: S('STRING'), example: S('STRING'), exampleZh: S('STRING'),
    noteZh: NULLABLE_STRING, emoji: NULLABLE_STRING, imageQuery: NULLABLE_STRING,
  },
  required: ['en', 'zh', 'kind', 'pos', 'example', 'exampleZh'],
});

const CHOICE_SCHEMA = S('OBJECT', {
  properties: {
    text: S('STRING'), correct: S('BOOLEAN'),
    style: S('STRING', { enum: ['polite', 'casual'], nullable: true }),
    reaction: S('STRING'), funny: NULLABLE_STRING,
  },
  required: ['text', 'correct', 'reaction'],
});

const DIALOGUE_SCHEMA = S('OBJECT', {
  properties: {
    id: S('STRING'), title: S('STRING'),
    npc: S('OBJECT', { properties: { name: S('STRING'), emoji: S('STRING') }, required: ['name', 'emoji'] }),
    steps: S('ARRAY', {
      items: S('OBJECT', {
        properties: { npc: S('STRING'), npcZh: S('STRING'), choices: S('ARRAY', { items: CHOICE_SCHEMA }) },
        required: ['npc', 'npcZh', 'choices'],
      }),
    }),
  },
  required: ['id', 'title', 'npc', 'steps'],
});

export const THEME_WORDS_SCHEMA = S('OBJECT', {
  properties: {
    theme: S('OBJECT', {
      properties: { id: S('STRING'), name: S('STRING'), nameZh: S('STRING'), icon: S('STRING'), color: S('STRING') },
      required: ['id', 'name', 'nameZh', 'icon', 'color'],
    }),
    words: S('ARRAY', { items: WORD_SCHEMA }),
  },
  required: ['theme', 'words'],
});

export const DIALOGUES_SCHEMA = S('OBJECT', {
  properties: { dialogues: S('ARRAY', { items: DIALOGUE_SCHEMA }) },
  required: ['dialogues'],
});

export const MORE_WORDS_SCHEMA = S('OBJECT', {
  properties: { words: S('ARRAY', { items: WORD_SCHEMA }) },
  required: ['words'],
});
