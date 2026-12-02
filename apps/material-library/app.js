(() => {
  const form = document.getElementById('material-form');
  const body = document.getElementById('body');
  const notes = document.getElementById('notes');
  const textFile = document.getElementById('text-file');
  const backupFile = document.getElementById('backup-file');
  const editor = document.getElementById('editor-fields');
  const backup = document.getElementById('backup-fields');
  const save = document.getElementById('save');
  const cancel = document.getElementById('cancel');
  const status = document.getElementById('status');
  const heading = document.getElementById('editor-heading');
  const search = document.getElementById('search');
  const count = document.getElementById('count');
  const list = document.getElementById('materials');
  const more = document.getElementById('show-more');
  const maxBody = 12000;
  const maxNotes = 4000;
  const maxEntries = 500;
  const pageSize = 25;
  let visible = pageSize;
  let db;
  let entries = [];
  let editing;
  let busy = false;

  function validate(bodyText, notesText) {
    if (typeof bodyText !== 'string' || typeof notesText !== 'string') throw new Error('素材格式无效。');
    if (!bodyText.trim()) throw new Error('请填写本体。');
    if (bodyText.length > maxBody) throw new Error('本体最多 12000 个字符。');
    if (notesText.length > maxNotes) throw new Error('说明最多 4000 个字符。');
    return {body: bodyText, notes: notesText};
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('shaoxin-material-library', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('library');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  // Read and update inside the same transaction so writes from other tabs are preserved.
  function readLibrary(update) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('library', update ? 'readwrite' : 'readonly');
      const store = transaction.objectStore('library');
      const request = store.get('state');
      let state;
      let failure;
      request.onsuccess = () => {
        state = request.result ?? {entries: [], nextId: 1};
        if (!update) return;
        try {
          update(state);
          store.put(state, 'state');
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(state.entries);
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('本地存储操作中断。'));
    });
  }

  function resetEditor() {
    editing = undefined;
    form.reset();
    heading.textContent = '新增素材';
    save.textContent = '保存素材';
    cancel.hidden = true;
  }

  function edit(entry) {
    if (busy) return;
    if (editing?.id === entry.id && editing.body === entry.body && editing.notes === entry.notes) {
      body.focus();
      return;
    }
    const unsaved = body.value !== (editing?.body ?? '') || notes.value !== (editing?.notes ?? '');
    if (unsaved && !window.confirm('当前还有未保存的内容。放弃草稿并切换素材？')) return;
    editing = entry;
    body.value = entry.body;
    notes.value = entry.notes;
    textFile.value = '';
    heading.textContent = '编辑素材';
    save.textContent = '保存修改';
    cancel.hidden = false;
    body.focus();
  }

  function requireCurrent(state, entry) {
    const index = state.entries.findIndex(item => item.id === entry.id);
    const current = state.entries[index];
    if (!current || current.body !== entry.body || current.notes !== entry.notes) {
      const error = new Error('这条素材已在其他标签页修改或删除。');
      error.name = 'StaleEntryError';
      throw error;
    }
    return index;
  }

  async function run(work) {
    if (busy || !db) return;
    busy = true;
    editor.disabled = backup.disabled = true;
    try {
      await work();
    } catch (error) {
      if (error.name === 'StaleEntryError') {
        try {
          entries = await readLibrary();
          render();
          status.textContent = error.message + '列表已更新。';
        } catch {
          status.textContent = error.message + '列表刷新失败。';
        }
      } else {
        status.textContent = error.name === 'QuotaExceededError'
          ? '本地存储空间已满。请导出备份，再删除不需要的素材。'
          : error.message || '操作失败。';
      }
    } finally {
      busy = false;
      editor.disabled = backup.disabled = false;
    }
  }

  function card(entry) {
    const article = document.createElement('article');
    article.className = 'app-preview';
    const content = document.createElement('dl');
    const fields = [
      ['本体', entry.body, 'material-text'],
      ['说明', entry.notes || '未填写', 'material-notes'],
    ];
    for (const [label, value, className] of fields) {
      const term = document.createElement('dt');
      term.textContent = label;
      const description = document.createElement('dd');
      description.className = className;
      description.textContent = value;
      content.append(term, description);
    }
    const actions = document.createElement('div');
    actions.className = 'app-actions';
    const buttons = [
      ['复制本体', () => run(async () => {
        try {
          await navigator.clipboard.writeText(entry.body);
        } catch {
          throw new Error('无法访问剪贴板，可以选中本体手动复制。');
        }
        status.textContent = '已复制本体。';
      })],
      ['编辑', () => edit(entry)],
      ['删除', () => run(async () => {
        if (!window.confirm('删除这条素材？')) return;
        entries = await readLibrary(state => state.entries.splice(requireCurrent(state, entry), 1));
        if (editing?.id === entry.id) resetEditor();
        render();
        status.textContent = '已删除素材。';
      })],
    ];
    for (const [label, action] of buttons) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button secondary';
      button.textContent = label;
      button.addEventListener('click', action);
      actions.append(button);
    }
    article.append(content, actions);
    return article;
  }

  function render() {
    const query = search.value.trim().toLocaleLowerCase();
    const matches = entries.filter(entry => !query
      || entry.body.toLocaleLowerCase().includes(query) || entry.notes.toLocaleLowerCase().includes(query));
    count.textContent = query ? '找到 ' + matches.length + ' 条素材。' : '共 ' + entries.length + ' 条素材。';
    list.replaceChildren(...matches.slice(0, visible).map(card));
    more.hidden = visible >= matches.length;
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
      const values = validate(body.value, notes.value);
      const original = editing;
      entries = await readLibrary(state => {
        if (original) {
          const index = requireCurrent(state, original);
          state.entries[index] = {id: original.id, ...values};
        } else {
          if (state.entries.length >= maxEntries) throw new Error('素材库最多可存 500 条。');
          state.entries.unshift({id: state.nextId++, ...values});
        }
      });
      resetEditor();
      if (!original) {
        search.value = '';
        visible = pageSize;
      }
      render();
      status.textContent = original ? '已保存修改。' : '已保存素材。';
    });
  });

  cancel.addEventListener('click', () => {
    resetEditor();
    body.focus();
  });
  search.addEventListener('input', () => {
    visible = pageSize;
    render();
  });
  more.addEventListener('click', () => {
    visible += pageSize;
    render();
  });

  textFile.addEventListener('change', () => {
    const file = textFile.files[0];
    textFile.value = '';
    if (!file) return;
    run(async () => {
      if (!/\.(txt|md|markdown)$/i.test(file.name)) throw new Error('请选择 TXT 或 Markdown 文件。');
      if (file.size > 48003) throw new Error('文本文件过大。本体最多 12000 个字符。');
      const contents = new TextDecoder('utf-8', {fatal: true});
      const bytes = await file.arrayBuffer();
      let text;
      try {
        text = contents.decode(bytes);
      } catch {
        throw new Error('文件不是 UTF-8 文本，请转换编码后再导入。');
      }
      if (text.includes('\0')) throw new Error('文件包含空字符，请另存为纯文本后再导入。');
      validate(text, '');
      body.value = text;
      status.textContent = '已填入本体。点击保存后入库。';
    });
  });

  document.getElementById('backup-download').addEventListener('click', () => run(async () => {
    const latest = await readLibrary();
    const materials = latest.map(({body, notes}) => ({body, notes}));
    const content = JSON.stringify({version: 1, materials}, null, 2);
    window.toolExport.downloadBlob(new Blob([content], {type: 'application/json'}), '逆天素材库备份.json');
    status.textContent = '已导出 ' + materials.length + ' 条素材。';
  }));

  backupFile.addEventListener('change', () => {
    const file = backupFile.files[0];
    backupFile.value = '';
    if (!file) return;
    run(async () => {
      if (file.size > 50000000) throw new Error('备份文件过大。');
      let values;
      try {
        const parsed = JSON.parse(await file.text());
        if (parsed?.version !== 1 || !Array.isArray(parsed.materials) || parsed.materials.length > maxEntries) {
          throw new Error();
        }
        values = parsed.materials.map(entry => validate(entry?.body, entry?.notes));
      } catch {
        throw new Error('备份格式无效，请选择由本工具导出的 JSON。');
      }
      let added = 0;
      entries = await readLibrary(state => {
        const key = ({body, notes}) => JSON.stringify([body, notes]);
        const keys = new Set(state.entries.map(key));
        const restored = [];
        for (const entry of values) {
          const identity = key(entry);
          if (keys.has(identity)) continue;
          keys.add(identity);
          restored.push({id: state.nextId++, ...entry});
        }
        added = restored.length;
        if (state.entries.length + added > maxEntries) throw new Error('导入后将超过 500 条，请先整理当前素材库。');
        state.entries.unshift(...restored);
      });
      render();
      status.textContent = '导入 ' + added + ' 条，跳过 ' + (values.length - added) + ' 条重复素材。';
    });
  });

  async function start() {
    try {
      db = await openDatabase();
      entries = await readLibrary();
      render();
      status.textContent = '';
      editor.disabled = backup.disabled = false;
    } catch {
      status.textContent = '无法打开本地素材库。请确认当前浏览器允许网站存储数据。';
    }
  }
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !db || busy) return;
    try {
      entries = await readLibrary();
      render();
    } catch {
      status.textContent = '无法刷新素材库。';
    }
  });
  start();
})();
