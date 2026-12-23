// 安裝到桌面／主畫面
//
// Chrome、Edge 覺得這個網站可以安裝時，會發出 beforeinstallprompt 事件。
// 先把它留著，等使用者按設定頁的「安裝」按鈕時，再叫出瀏覽器的安裝視窗。
// 這個檔案要一開始就載入（app.js 會 import），不然會錯過事件。

let installEvent = null;

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault(); // 不要讓瀏覽器自己跳，改由我們的按鈕觸發
  installEvent = event;
});
window.addEventListener('appinstalled', () => { installEvent = null; });

// 現在是不是已經用「安裝好的 App」打開
export function isInstalledApp() {
  return window.matchMedia('(display-mode: standalone)').matches;
}

// 叫出安裝視窗。回傳 'accepted'／'dismissed'；瀏覽器還不能安裝時回傳 'unavailable'
export async function promptInstall() {
  if (!installEvent) return 'unavailable';
  const event = installEvent;
  installEvent = null; // 這個事件只能用一次
  await event.prompt();
  return (await event.userChoice).outcome;
}
