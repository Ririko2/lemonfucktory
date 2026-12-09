const database = new Promise((resolve, reject) => {
  const request = indexedDB.open('lemon-quiz', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('banks', {keyPath: 'id'});
    request.result.createObjectStore('settings');
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
  request.onblocked = () => reject(new Error('请关闭旧版刷题页后重试。'));
});

async function read(storeName, query) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const store = db.transaction(storeName).objectStore(storeName);
    const request = query === undefined ? store.getAll() : store.get(query);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const loadBanks = () => read('banks');
export const loadFileHandle = () => read('settings', 'progress-file');

export async function storeFileHandle(handle) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('settings', 'readwrite');
    const store = transaction.objectStore('settings');
    if (handle) store.put(handle, 'progress-file');
    else store.delete('progress-file');
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function storeBanks(banks) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('banks', 'readwrite');
    const store = transaction.objectStore('banks');
    let conflict;
    for (const bank of banks) {
      const request = store.get(bank.id);
      request.onsuccess = () => {
        const current = request.result;
        if (current && (current.revision > bank.revision ||
          (current.revision === bank.revision && JSON.stringify(current) !== JSON.stringify(bank)))) {
          conflict = new Error(bank.title + ' 的修订号已存在或更旧。请检查文件，更新内容时请提高修订号。');
          transaction.abort();
          return;
        }
        if (!current || current.revision < bank.revision) store.put(bank);
      };
    }
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(conflict || transaction.error);
  });
}
