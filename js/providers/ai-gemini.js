// AI provider：Google Gemini（免費方案）
//
// 對外只提供這幾個函式，其他畫面不需要知道 Gemini 的細節。
// 之後要換別的 AI，只要寫一個新檔案、提供同樣的函式：
//   generateTheme(placeName, onStatus)         → { pack: 主題包（eet-theme-v1）, warning }
//   generateMoreWords(theme, words, onStatus)  → { words: [...] }
//   testConnection(apiKey)                     → 可用的 model 名稱清單
//
// API key 和 model 名稱從設定讀（只存在這台裝置上）。
// key 放在 HTTP header（x-goog-api-key），不放網址。

import { getSettings } from '../app-settings.js';
import {
  buildThemeWordsPrompt, buildDialoguesPrompt, buildMoreWordsPrompt,
  THEME_WORDS_SCHEMA, DIALOGUES_SCHEMA, MORE_WORDS_SCHEMA,
} from '../content-rules.js';

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const TIMEOUT_MS = 75000;    // 一次請求最多等多久，超過就換下一個 model
const RETRY_DELAY_MS = 2000; // 忙碌時等一下再試同一個 model

// 設定的 model 忙碌、額度用完或不存在時，依序改用這些（都有免費方案）
const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 帶有「接下來該怎麼辦」的錯誤：
//   next = 'retry' 同一個 model 再試一次／'switch' 換 model／'stop' 換了也沒用（例如 key 錯）
function geminiError(message, next) {
  return Object.assign(new Error(message), { next });
}

// 把 Gemini 的錯誤轉成看得懂的中文
async function explainError(response, model) {
  let message = '';
  try {
    message = (await response.json()).error?.message ?? '';
  } catch { /* 不是 JSON 就算了 */ }
  const { status } = response;
  if (status === 400 && /API key/i.test(message)) return geminiError('Gemini API key 不正確，請到設定頁檢查。', 'stop');
  if (status === 403) return geminiError('Gemini 拒絕了這個 key（可能沒開通或被停用）。', 'stop');
  if (status === 404) return geminiError(`找不到 model「${model}」，到設定頁按「測試 Gemini」選一個可用的。`, 'switch');
  if (status === 429) return geminiError('Gemini 免費額度暫時用完了，等一下再試，或改用「複製 prompt」。', 'switch');
  if (status >= 500) return geminiError('Gemini 伺服器忙碌中，等幾分鐘再試，或改用「複製 prompt」。', 'retry');
  return geminiError(`Gemini 回傳錯誤（${status}）：${message}`, 'switch');
}

// 向指定的 model 要一次 JSON
async function requestOnce(key, model, prompt, schema) {
  const generationConfig = {
    responseMimeType: 'application/json', // JSON mode
    responseSchema: schema,               // 強制固定結構
  };
  // 一般 Flash 預設會先「思考」比較久，調低才不會等太久；Flash-Lite 本來就幾乎不思考
  if (/^gemini-3.*flash/.test(model) && !model.includes('lite')) {
    generationConfig.thinkingConfig = { thinkingLevel: 'low' };
  }

  // 計時包含「等回應」和「讀內容」，兩段都可能卡住
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let data;
  try {
    const response = await fetch(`${BASE_URL}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig }),
      signal: controller.signal,
    });
    if (!response.ok) throw await explainError(response, model);
    data = await response.json();
  } catch (error) {
    if (error.next) throw error; // explainError 已經處理好的
    if (error.name === 'AbortError') throw geminiError('Gemini 太久沒回應，等幾分鐘再試，或改用「複製 prompt」。', 'switch');
    throw geminiError('連不上 Gemini，請檢查網路。', 'stop');
  } finally {
    clearTimeout(timer);
  }

  const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
  try {
    return JSON.parse(text);
  } catch {
    const reason = data.candidates?.[0]?.finishReason ?? data.promptFeedback?.blockReason ?? '不明';
    throw geminiError(`Gemini 回傳的內容不完整（原因：${reason}），再試一次。`, 'switch');
  }
}

// 要 JSON，失敗時自動處理：忙碌 → 等 2 秒再試一次 → 還是不行就換下一個 model
// onStatus(文字)：告訴畫面現在在做什麼
async function generateJson(prompt, schema, onStatus = () => {}) {
  const { geminiApiKey: key, geminiModel } = await getSettings();
  if (!key) throw new Error('還沒有設定 Gemini API key（到 ⚙️ 設定頁填寫）。');

  const models = [...new Set([geminiModel, ...FALLBACK_MODELS])].filter(Boolean);
  let firstError;
  for (const model of models) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await requestOnce(key, model, prompt, schema);
      } catch (error) {
        console.warn(`Gemini ${model} 第 ${attempt} 次失敗：`, error.message);
        firstError ??= error; // 全部失敗時，顯示第一個（你選的 model）的原因
        if (error.next === 'stop') throw error;
        if (error.next === 'switch' || attempt === 2) break;
        onStatus('Gemini 忙碌中，自動重試…');
        await sleep(RETRY_DELAY_MS);
      }
    }
    if (model !== models.at(-1)) onStatus(`${model} 沒有成功，改用備用 model…`);
  }
  throw firstError;
}

// 產生一個新主題包：單字和對話分成兩個小請求同時跑，比一次全要快，也比較不會逾時
export async function generateTheme(placeName, onStatus) {
  const [words, dialogues] = await Promise.allSettled([
    generateJson(buildThemeWordsPrompt(placeName), THEME_WORDS_SCHEMA, onStatus),
    generateJson(buildDialoguesPrompt(placeName), DIALOGUES_SCHEMA, onStatus),
  ]);
  if (words.status === 'rejected') throw words.reason;
  // 只有對話失敗：先把單字留下來，不要整個白等
  const gotDialogues = dialogues.status === 'fulfilled';
  return {
    pack: {
      format: 'eet-theme-v1',
      theme: words.value.theme,
      words: words.value.words,
      dialogues: gotDialogues ? dialogues.value.dialogues : [],
    },
    warning: gotDialogues ? '' : '對話這次沒有產生成功，之後用同樣的地點名稱再產生一次就會補上',
  };
}

// 幫現有主題補充更多單字
export async function generateMoreWords(theme, existingWords, onStatus) {
  return generateJson(buildMoreWordsPrompt(theme, existingWords), MORE_WORDS_SCHEMA, onStatus);
}

// 測試 key：列出這個 key 能用、可以產生文字的 Gemini model
export async function testConnection(apiKey) {
  let response;
  try {
    response = await fetch(`${BASE_URL}/models?pageSize=200`, { headers: { 'x-goog-api-key': apiKey } });
  } catch {
    throw new Error('連不上 Gemini，請檢查網路。');
  }
  if (!response.ok) throw await explainError(response, '');
  const data = await response.json();
  return (data.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent') && m.name.includes('gemini'))
    .map((m) => m.name.replace(/^models\//, ''));
}
