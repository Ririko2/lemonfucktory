(() => {
  const form = document.getElementById('material-form');
  const body = document.getElementById('body');
  const collection = document.getElementById('collection');
  const kind = document.getElementById('body-kind');
  const textFields = document.getElementById('text-fields');
  const imageFields = document.getElementById('image-fields');
  const imageFile = document.getElementById('image-file');
  const imageDraft = document.getElementById('image-draft');
  const imageName = document.getElementById('image-name');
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
  const mcpUpdate = document.getElementById('mcp-update');
  const knowledgeDownload = document.getElementById('knowledge-download');
  const media = window.materialMedia;
  const unclassified = 'unclassified';
  const collectionLinks = [...document.querySelectorAll('.collection-nav [data-collection]')];
  const collectionNames = new Map(collectionLinks.slice(1).map(link => [link.dataset.collection, link.textContent]));
  const requestedCollection = new URLSearchParams(location.search).get('collection');
  const activeCollection = collectionNames.has(requestedCollection) ? requestedCollection : '';
  const maxBody = 12000;
  const maxNotes = 4000;
  const maxEntries = 500;
  const pageSize = 25;
  let visible = pageSize;
  let db;
  let entries = [];
  let editing;
  let draftImage;
  let draftUrl;
  let mcpFile;
  const cardUrls = [];
  let busy = false;

  for (const [id, name] of collectionNames) collection.add(new Option(name, id));
  const currentLink = collectionLinks.find(link => link.dataset.collection === activeCollection);
  currentLink.classList.remove('secondary');
  currentLink.setAttribute('aria-current', 'page');
  if (activeCollection) {
    const title = collectionNames.get(activeCollection);
    document.getElementById('page-title').textContent = title;
    document.title = title + ' · 逆天素材库';
  }
  collection.value = activeCollection || unclassified;

  function collectionOf(entry) {
    return entry?.collection ?? unclassified;
  }

  function validate(bodyText, notesText, image, collectionId = unclassified) {
    if (typeof bodyText !== 'string' || typeof notesText !== 'string') throw new Error('素材格式无效。');
    if (!image && !bodyText.trim()) throw new Error('请填写本体。');
    if (bodyText.length > maxBody) throw new Error('本体最多 12000 个字符。');
    if (notesText.length > maxNotes) throw new Error('说明最多 4000 个字符。');
    if (!collectionNames.has(collectionId)) throw new Error('素材分类无效。');
    return {body: media.normalizeText(bodyText), notes: media.normalizeText(notesText),
      collection: collectionId, ...(image ? {image} : {})};
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('shaoxin-material-library', 2);
      request.onupgradeneeded = event => {
        if (event.oldVersion === 0) request.result.createObjectStore('library');
      };
      request.onblocked = () => {
        status.textContent = '关闭其他仍在打开旧版素材库的标签页，升级会自动继续。';
      };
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
          if (update(state) !== false) store.put(state, 'state');
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(state.entries);
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('本地存储操作中断。'));
    });
  }

  function nextId(state, used) {
    let id = state.nextId;
    if (!Number.isSafeInteger(id)) id = 1;
    while (used.has(id)) id = id === Number.MAX_SAFE_INTEGER ? 1 : id + 1;
    state.nextId = id + 1;
    used.add(id);
    return id;
  }

  function resetEditor() {
    editing = undefined;
    form.reset();
    collection.value = activeCollection || unclassified;
    draftImage = undefined;
    syncEditor();
    heading.textContent = '新增素材';
    save.textContent = '保存素材';
    cancel.hidden = true;
  }

  function syncEditor() {
    const isImage = kind.value === 'image';
    textFields.hidden = isImage;
    imageFields.hidden = !isImage;
    body.required = !isImage;
    if (draftUrl) URL.revokeObjectURL(draftUrl);
    draftUrl = undefined;
    imageDraft.hidden = imageName.hidden = !isImage || !draftImage;
    if (isImage && draftImage) {
      draftUrl = URL.createObjectURL(draftImage.blob);
      imageDraft.src = draftUrl;
      imageName.textContent = draftImage.name;
    } else {
      imageDraft.removeAttribute('src');
      imageName.textContent = '';
    }
  }

  function sameImage(first, second) {
    return first?.hash === second?.hash && first?.name === second?.name;
  }

  function edit(entry) {
    if (busy) return;
    if (editing?.id === entry.id && editing.body === entry.body && editing.notes === entry.notes
      && collectionOf(editing) === collectionOf(entry)
      && sameImage(editing.image, entry.image)) {
      (kind.value === 'image' ? notes : body).focus();
      return;
    }
    const unsaved = body.value !== (editing?.body ?? '') || notes.value !== (editing?.notes ?? '')
      || collection.value !== (editing ? collectionOf(editing) : activeCollection || unclassified)
      || !sameImage(draftImage, editing?.image) || (editing && kind.value !== (editing.image ? 'image' : 'text'));
    if (unsaved && !window.confirm('当前还有未保存的内容。放弃草稿并切换素材？')) return;
    editing = entry;
    collection.value = collectionOf(entry);
    kind.value = entry.image ? 'image' : 'text';
    draftImage = entry.image;
    body.value = entry.body;
    notes.value = entry.notes;
    textFile.value = '';
    imageFile.value = '';
    syncEditor();
    heading.textContent = '编辑素材';
    save.textContent = '保存修改';
    cancel.hidden = false;
    (entry.image ? notes : body).focus();
  }

  function requireCurrent(state, entry) {
    const index = state.entries.findIndex(item => item.id === entry.id);
    const current = state.entries[index];
    if (!current || current.body !== entry.body || current.notes !== entry.notes
      || collectionOf(current) !== collectionOf(entry) || !sameImage(current.image, entry.image)) {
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
    mcpUpdate.disabled = knowledgeDownload.disabled = true;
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
      mcpUpdate.disabled = knowledgeDownload.disabled = false;
    }
  }

  function card(entry) {
    const article = document.createElement('article');
    article.className = 'app-preview';
    const title = document.createElement('h3');
    title.className = 'material-title';
    title.textContent = '素材 #' + entry.id;
    const category = document.createElement('p');
    category.className = 'material-collection';
    category.textContent = collectionNames.get(collectionOf(entry));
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
      if (className === 'material-text' && entry.image) {
        const image = document.createElement('img');
        const url = URL.createObjectURL(entry.image.blob);
        cardUrls.push(url);
        image.className = 'material-image';
        image.loading = 'lazy';
        image.alt = entry.image.name;
        image.src = url;
        description.append(image);
      } else {
        description.textContent = value;
      }
      content.append(term, description);
    }
    const actions = document.createElement('div');
    actions.className = 'app-actions';
    const buttons = [
      entry.image ? ['下载图片', () => window.toolExport.downloadBlob(entry.image.blob, entry.image.name)]
        : ['复制本体', () => run(async () => {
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
    article.append(title, category, content, actions);
    return article;
  }

  function render() {
    const query = search.value.trim().toLocaleLowerCase();
    const matches = entries.filter(entry => {
      const category = collectionOf(entry);
      if (activeCollection && category !== activeCollection) return false;
      return !query || [entry.body, entry.notes, collectionNames.get(category), entry.image?.name]
        .some(value => value?.toLocaleLowerCase().includes(query));
    });
    count.textContent = (query ? '找到 ' : '共 ') + matches.length + ' 条素材。';
    for (const url of cardUrls.splice(0)) URL.revokeObjectURL(url);
    list.replaceChildren(...matches.slice(0, visible).map(card));
    more.hidden = visible >= matches.length;
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
      const isImage = kind.value === 'image';
      if (isImage && !draftImage) throw new Error('请先选择图片。');
      const values = validate(isImage ? '' : body.value, notes.value, isImage ? draftImage : undefined, collection.value);
      const original = editing;
      entries = await readLibrary(state => {
        if (original) {
          const index = requireCurrent(state, original);
          state.entries[index] = {id: original.id, ...values};
        } else {
          if (state.entries.length >= maxEntries) throw new Error('素材库最多可存 500 条。');
          state.entries.unshift({id: nextId(state, new Set(state.entries.map(entry => entry.id))), ...values});
        }
        media.checkImageTotal(state.entries);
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
  kind.addEventListener('change', syncEditor);
  imageFile.addEventListener('change', () => {
    const file = imageFile.files[0];
    imageFile.value = '';
    if (!file) return;
    run(async () => {
      draftImage = await media.readImage(file, file.name);
      syncEditor();
      status.textContent = '图片已选好。点击保存后入库。';
    });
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
    const content = await media.exportArchive(latest);
    window.toolExport.downloadBlob(new Blob([content], {type: 'application/json'}), '逆天素材库备份.json');
    status.textContent = '已导出 ' + latest.length + ' 条素材。';
  }));

  knowledgeDownload.addEventListener('click', () => run(async () => {
    const markdown = media.exportMarkdown(await readLibrary(), collectionNames);
    window.toolExport.downloadBlob(new Blob([markdown], {type: 'text/markdown;charset=utf-8'}), '逆天素材库.md');
    status.textContent = '已导出知识库 Markdown。';
  }));
  mcpUpdate.hidden = typeof window.showSaveFilePicker !== 'function';
  mcpUpdate.addEventListener('click', () => run(async () => {
    try {
      mcpFile ??= await window.showSaveFilePicker({
        suggestedName: 'material-library.json',
        types: [{description: '素材库 JSON', accept: {'application/json': ['.json']}}],
      });
      const write = async () => {
        const content = await media.exportArchive(await readLibrary());
        const writer = await mcpFile.createWritable();
        try {
          await writer.write(content);
          await writer.close();
        } catch (error) {
          await writer.abort().catch(() => {});
          throw error;
        }
      };
      if (navigator.locks) await navigator.locks.request('material-library-mcp-file', write);
      else await write();
      status.textContent = '已更新 ' + mcpFile.name + '。MCP 下次查询时读取新版。';
    } catch (error) {
      if (error.name === 'AbortError') return;
      mcpFile = undefined;
      throw new Error('无法更新 MCP 数据文件。也可以导出 JSON 备份并替换原文件。');
    }
  }));

  backupFile.addEventListener('change', () => {
    const file = backupFile.files[0];
    backupFile.value = '';
    if (!file) return;
    run(async () => {
      if (file.size > media.maxBackup) throw new Error('备份文件过大。');
      let values;
      try {
        const parsed = JSON.parse(await file.text());
        if (![1, 2].includes(parsed?.version) || !Array.isArray(parsed.materials) || parsed.materials.length > maxEntries) {
          throw new Error();
        }
        values = [];
        let imageBytes = 0;
        const ids = new Set();
        for (const entry of parsed.materials) {
          const id = parsed.version === 2 ? entry?.id : undefined;
          if (parsed.version === 2) {
            if (!Number.isSafeInteger(id) || id < 1 || ids.has(id)) throw new Error();
            ids.add(id);
          }
          const image = parsed.version === 2 && entry?.image != null ? await media.unpackImage(entry.image) : undefined;
          if (image && entry.body !== '') throw new Error();
          imageBytes += image?.blob.size ?? 0;
          if (imageBytes > 32 * 1024 * 1024) throw new Error();
          const collectionId = parsed.version === 2 ? entry?.collection : undefined;
          values.push({id, ...validate(entry?.body, entry?.notes, image, collectionId)});
        }
      } catch {
        throw new Error('备份格式无效，请选择由本工具导出的 JSON。');
      }
      let added = 0;
      entries = await readLibrary(state => {
        const key = entry => JSON.stringify([
          collectionOf(entry), entry.body, entry.notes, entry.image?.hash, entry.image?.name,
        ]);
        const keys = new Set(state.entries.map(key));
        const used = new Set(state.entries.map(entry => entry.id));
        const restored = [];
        const pending = [];
        for (const {id, ...entry} of values) {
          const identity = key(entry);
          if (keys.has(identity)) continue;
          // V2 can contain deliberately separate copies. Preserve them when restoring to an empty library.
          if (id === undefined || state.entries.length) keys.add(identity);
          const candidate = {...entry};
          if (id !== undefined && !used.has(id)) {
            candidate.id = id;
            used.add(id);
            state.nextId = Math.max(state.nextId, id + 1);
          } else {
            pending.push(candidate);
          }
          restored.push(candidate);
        }
        for (const entry of pending) entry.id = nextId(state, used);
        added = restored.length;
        if (state.entries.length + added > maxEntries) throw new Error('导入后将超过 500 条，请先整理当前素材库。');
        state.entries.unshift(...restored);
        media.checkImageTotal(state.entries);
      });
      render();
      status.textContent = '导入 ' + added + ' 条，跳过 ' + (values.length - added) + ' 条重复素材。';
    });
  });

  async function addStarterMaterials() {
    // The packed images work on file:// as well as a hosted page.
    const starters = await Promise.all(window.materialStarter.map(async entry => (
      validate('', entry.notes, await media.unpackImage(entry.image), entry.collection)
    )));
    return readLibrary(state => {
      if (state.starterMaterialsAdded) return false;
      const used = new Set(state.entries.map(entry => entry.id));
      const available = starters.filter(starter => !state.entries.some(entry =>
        collectionOf(entry) === starter.collection && entry.image?.hash === starter.image.hash));
      for (const entry of available) {
        if (state.entries.length >= maxEntries) break;
        try {
          media.checkImageTotal([...state.entries, entry]);
        } catch {
          continue;
        }
        state.entries.push({id: nextId(state, used), ...entry});
      }
      state.starterMaterialsAdded = true;
    });
  }

  async function start() {
    try {
      db = await openDatabase();
      db.onversionchange = () => {
        db.close();
        db = undefined;
        editor.disabled = backup.disabled = mcpUpdate.disabled = knowledgeDownload.disabled = true;
        status.textContent = '素材库已更新，请刷新页面。';
      };
      entries = await addStarterMaterials();
      render();
      status.textContent = '';
      editor.disabled = backup.disabled = false;
      mcpUpdate.disabled = knowledgeDownload.disabled = false;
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
