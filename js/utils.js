// 小工具函式，各畫面共用

// 把文字裡的 < > & " ' 轉成安全的寫法，再放進 HTML。
// 之後單字可能來自 Gemini 或匯入的 JSON，這樣可以避免怪字元弄壞畫面。
export function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
