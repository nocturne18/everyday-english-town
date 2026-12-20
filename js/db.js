// IndexedDB 存取：把瀏覽器內建資料庫包成幾個簡單的函式
//
// 資料表（object store）：
//   themes    主題，key = id（例如 'pharmacy'）
//   words     單字，key = id（例如 'pharmacy:copay'），可用 themeId 查詢
//   dialogues 對話，key = id（例如 'pharmacy:pick-up'），可用 themeId 查詢
//   images    圖片 Blob，key = id（階段 4 起使用）
//   settings  設定，key = key（例如 'decayDays'）（階段 5 起使用）
//
// 用法範例：
//   const theme = await getOne('themes', 'pharmacy');
//   const words = await getAllByTheme('words', 'pharmacy');
//   await putOne('words', word);

const DB_NAME = 'everyday-english-town';
const DB_VERSION = 1; // 資料表結構有變動時 +1，並在 onupgradeneeded 裡處理

let dbPromise = null;

// 打開資料庫（只開一次，之後重複使用）
function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      // 第一次開啟（或版本升級）時建立資料表
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('themes', { keyPath: 'id' });
        db.createObjectStore('words', { keyPath: 'id' }).createIndex('themeId', 'themeId');
        db.createObjectStore('dialogues', { keyPath: 'id' }).createIndex('themeId', 'themeId');
        db.createObjectStore('images', { keyPath: 'id' });
        db.createObjectStore('settings', { keyPath: 'key' });
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return dbPromise;
}

// IndexedDB 原生用 callback，這裡把一個 request 轉成 Promise，才能用 await
function toPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// 讀一筆；找不到時回傳 undefined
export async function getOne(storeName, key) {
  const db = await openDb();
  return toPromise(db.transaction(storeName).objectStore(storeName).get(key));
}

// 讀整個資料表
export async function getAll(storeName) {
  const db = await openDb();
  return toPromise(db.transaction(storeName).objectStore(storeName).getAll());
}

// 讀某個主題底下的所有資料（words 或 dialogues）
export async function getAllByTheme(storeName, themeId) {
  const db = await openDb();
  const index = db.transaction(storeName).objectStore(storeName).index('themeId');
  return toPromise(index.getAll(themeId));
}

// 寫入一筆（id 相同就覆蓋）
export async function putOne(storeName, item) {
  const db = await openDb();
  return toPromise(db.transaction(storeName, 'readwrite').objectStore(storeName).put(item));
}

// 刪除一筆
export async function deleteOne(storeName, key) {
  const db = await openDb();
  return toPromise(db.transaction(storeName, 'readwrite').objectStore(storeName).delete(key));
}

// 整個換掉：清空好幾個資料表，再寫入新資料（還原備份用）
// 全部在同一個 transaction：中途出錯會整個取消，不會只還原一半
// data 長這樣：{ themes: [...], words: [...], ... }
export async function replaceAll(data) {
  const db = await openDb();
  const storeNames = Object.keys(data);
  const tx = db.transaction(storeNames, 'readwrite');
  storeNames.forEach((name) => {
    const store = tx.objectStore(name);
    store.clear();
    data[name].forEach((item) => store.put(item));
  });
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// 一次寫入多筆：全部成功才算成功（同一個 transaction）
export async function putMany(storeName, items) {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  items.forEach((item) => store.put(item));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
