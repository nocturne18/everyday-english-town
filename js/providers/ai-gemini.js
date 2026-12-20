// AI provider：Google Gemini（免費方案）
//
// 對外只提供這幾個函式，其他畫面不需要知道 Gemini 的細節。
// 之後要換別的 AI，只要寫一個新檔案、提供同樣的函式：
//   generateTheme(placeName)            → 主題包（eet-theme-v1）
//   generateMoreWords(theme, words)     → { words: [...] }
//   testConnection()                    → 可用的 model 名稱清單
//
// API key 和 model 名稱從設定讀（只存在這台裝置上）。
// key 放在 HTTP header（x-goog-api-key），不放網址。

import { getSettings } from '../app-settings.js';
import { buildThemePrompt, buildMoreWordsPrompt, THEME_SCHEMA, MORE_WORDS_SCHEMA } from '../content-rules.js';

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const TIMEOUT_MS = 120000; // 產生整個主題可能要 30–60 秒，給 2 分鐘

async function getKeyAndModel() {
  const { geminiApiKey, geminiModel } = await getSettings();
  if (!geminiApiKey) throw new Error('還沒有設定 Gemini API key（到 ⚙️ 設定頁填寫）。');
  return { key: geminiApiKey, model: geminiModel };
}

// 把 Gemini 的錯誤轉成看得懂的中文
async function explainError(response, model) {
  let message = '';
  try {
    message = (await response.json()).error?.message ?? '';
  } catch { /* 不是 JSON 就算了 */ }
  if (response.status === 400 && /API key/i.test(message)) return 'Gemini API key 不正確，請到設定頁檢查。';
  if (response.status === 403) return 'Gemini 拒絕了這個 key（可能沒開通或被停用）。';
  if (response.status === 404) return `找不到 model「${model}」。到設定頁按「測試 Gemini」，從清單選一個可用的 model。`;
  if (response.status === 429) return 'Gemini 免費額度暫時用完了，等一下再試；或改用「複製 prompt」貼到其他 AI。';
  if (response.status >= 500) return 'Gemini 伺服器忙碌中，等一下再試。';
  return `Gemini 回傳錯誤（${response.status}）：${message}`;
}

// 呼叫 Gemini，要求回傳符合 schema 的 JSON，回傳解析後的物件
async function generateJson(prompt, schema) {
  const { key, model } = await getKeyAndModel();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response;
  try {
    response = await fetch(`${BASE_URL}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json', // JSON mode
          responseSchema: schema,               // 強制固定結構
          temperature: 0.8,
        },
      }),
      signal: controller.signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Gemini 太久沒回應（超過 2 分鐘），再試一次。');
    throw new Error('連不上 Gemini，請檢查網路。');
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) throw new Error(await explainError(response, model));

  const data = await response.json();
  const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
  if (!text) {
    const reason = data.candidates?.[0]?.finishReason ?? data.promptFeedback?.blockReason ?? '不明';
    throw new Error(`Gemini 沒有回傳內容（原因：${reason}），再試一次。`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Gemini 回傳的 JSON 不完整（可能內容太長被截斷），再試一次。');
  }
}

// 產生一個新主題包
export async function generateTheme(placeName) {
  const pack = await generateJson(buildThemePrompt(placeName), THEME_SCHEMA);
  pack.format = 'eet-theme-v1';
  return pack;
}

// 幫現有主題補充更多單字
export async function generateMoreWords(theme, existingWords) {
  return generateJson(buildMoreWordsPrompt(theme, existingWords), MORE_WORDS_SCHEMA);
}

// 測試 key：列出這個 key 能用、可以產生文字的 Gemini model
export async function testConnection(apiKey) {
  let response;
  try {
    response = await fetch(`${BASE_URL}/models?pageSize=200`, { headers: { 'x-goog-api-key': apiKey } });
  } catch {
    throw new Error('連不上 Gemini，請檢查網路。');
  }
  if (!response.ok) throw new Error(await explainError(response, ''));
  const data = await response.json();
  return (data.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent') && m.name.includes('gemini'))
    .map((m) => m.name.replace(/^models\//, ''));
}
