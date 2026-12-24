// 手機相關的小工具

// 請瀏覽器不要在空間不足時自動清掉我們的資料（單字、紀錄、照片）
// 瀏覽器可能不答應，所以還是要定期匯出備份
export async function keepStorage() {
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* 不支援就算了 */ }
}

// 執行比較久的工作（AI 產生、找圖）時，不要讓螢幕自動關掉；做完就恢復
// 用法：await withScreenOn(() => 很久的工作());
export async function withScreenOn(job) {
  let lock = null;
  try {
    lock = await navigator.wakeLock.request('screen');
  } catch { /* 不支援或省電模式不允許，照常執行 */ }
  try {
    return await job();
  } finally {
    lock?.release().catch(() => {});
  }
}
