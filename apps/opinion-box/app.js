(() => {
  const storagePrefix = 'lemon-syrup-opinion-box-v1:';
  const categories = {
    suggestion: ['匿名建议', '已列入下次会议。为讨论如何缩短会议，本次会议顺延半小时。'],
    complaint: ['匿名投诉', '情况已记录。请再填一份表，证明您确实填过这份表。'],
    report: ['匿名举报', '已转交当事人调查。对方回复「证据见附件」，目前仍在等附件。'],
  };
  const examples = new Map([
    {
      id: 'example-1', category: 'suggestion', date: '2026-05-17T07:45:25+08:00',
      content: '收手机还是管不住某些人啊，建议把大家平板收了',
      response: '经核查，有人把意见写在了纸上。纸张是否统一保管，将另行征求意见。',
    },
    {
      id: 'example-2', category: 'report', date: '2026-05-17T06:34:12+08:00',
      content: '举报有人早八请假以后在宿舍睡觉。请假是因为起不来，他居然真的一直没起来。',
      response: '举报属实。下次请假后须到教室当面证明自己没起床。',
    },
    {
      id: 'example-3', category: 'complaint', date: '2026-05-16T22:18:04+08:00',
      content: '晚自习下课是十点，宿舍熄灯也是十点。能不能把时间错开两分钟？跑到宿舍以后还要摸黑找拖鞋。',
      response: '已协调。即日起晚自习提前两分钟熄灯。',
    },
    {
      id: 'example-4', category: 'report', date: '2026-05-16T19:52:31+08:00',
      content: '有人在「禁止发送无关消息」下面回了个收到。建议处理一下。他回的是不是跟通知内容无关？',
      response: '收到。',
    },
  ].map(record => [record.id, record]));

  const get = id => document.getElementById(id);
  const form = get('opinion-form');
  const category = form.elements.category;
  const content = form.elements.content;
  const status = get('opinion-status');
  const feedStatus = get('feed-status');
  const feed = get('opinion-records');
  const imageInput = get('opinion-image');
  const imagePreview = get('image-preview');
  const imageButton = get('pick-image');
  const publishButton = get('publish-opinion');
  const cardTemplate = get('opinion-card');
  const cards = new Map();
  const records = new Map(examples);
  const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'medium' });
  let attachment = '';

  function readRecord(id, value) {
    if (value === null) return examples.get(id);
    try {
      const record = JSON.parse(value);
      if (record?.id === id && Object.hasOwn(categories, record.category)
        && typeof record.content === 'string' && Number.isFinite(Date.parse(record.date))) return record;
    } catch {
      feedStatus.textContent = '有一条本地记录无法读取。';
    }
  }

  function updateCard(id, record) {
    if (record) {
      records.set(id, record);
      const card = cards.get(id) ?? addCard(record);
      const replies = card.querySelector('.post-replies');
      replies.replaceChildren();
      for (const text of record.replies ?? []) {
        const item = document.createElement('li');
        item.textContent = `匿名回复：${text}`;
        replies.append(item);
      }
    } else {
      records.delete(id);
      cards.get(id)?.remove();
      cards.delete(id);
    }
    get('records-empty').hidden = cards.size > 0;
  }

  function addCard(record) {
    const { id, category, content, date, response, attachment } = record;
    const item = cardTemplate.content.firstElementChild.cloneNode(true);
    const query = selector => item.querySelector(selector);
    const action = name => query(`[data-action="${name}"]`);
    const postStatus = query('.post-status');
    const example = examples.has(id);
    const [label, autoReply] = categories[category];
    const displayDate = dateFormat.format(new Date(date));
    const verification = query('.post-verification');
    const thread = query('.post-thread');
    const forward = query('.post-forward');
    const replyForm = query('.post-reply-form');
    const shareText = forward.querySelector('textarea');
    item.dataset.date = date;
    query('.post-content').textContent = content;
    query('.post-example').hidden = !example;
    query('time').dateTime = date;
    query('time').textContent = displayDate;
    verification.textContent = example ? `${label} · 示例` : `${label} · 记录编号 ${id}`;
    query('.post-auto-reply').textContent = `自动答复：${response ?? autoReply}`;

    if (typeof attachment === 'string' && attachment.startsWith('data:image/webp;base64,')) {
      const photo = query('.post-photo');
      photo.src = attachment;
      photo.hidden = false;
    }

    for (const [button, panel, suffix] of [[query('.post-verify'), verification, 'verify'], [action('reply'), thread, 'reply']]) {
      panel.id = `opinion-${id}-${suffix}`;
      button.setAttribute('aria-controls', panel.id);
      button.addEventListener('click', () => {
        panel.hidden = !panel.hidden;
        button.setAttribute('aria-expanded', String(!panel.hidden));
      });
    }

    replyForm.addEventListener('submit', async event => {
      event.preventDefault();
      const input = replyForm.querySelector('textarea');
      const reply = input.value.trim();
      if (!reply) {
        postStatus.textContent = '请填写回复内容。';
        return;
      }
      const submit = replyForm.querySelector('button');
      submit.disabled = true;
      try {
        const appendReply = () => {
          const latest = readRecord(id, localStorage.getItem(storagePrefix + id));
          if (!latest) throw new Error('意见已删除。');
          storeRecord({ ...latest, replies: [...(latest.replies ?? []), reply] });
        };
        if (navigator.locks) await navigator.locks.request(storagePrefix + id, appendReply);
        else appendReply();
        input.value = '';
        postStatus.textContent = '已保存匿名回复。';
      } catch {
        postStatus.textContent = '无法保存回复，正文已保留。';
      } finally {
        submit.disabled = false;
      }
    });

    shareText.value = [example ? '【匿名意见箱示例】' : '【匿名意见箱】', content, `匿名 · ${displayDate}`, attachment ? '原意见含图片，请另行发送。' : ''].filter(Boolean).join('\n');
    action('forward').addEventListener('click', async () => {
      forward.hidden = false;
      try {
        await navigator.clipboard.writeText(shareText.value);
        postStatus.textContent = '已复制转发内容。';
      } catch {
        shareText.hidden = false;
        shareText.focus();
        shareText.select();
        postStatus.textContent = '已选中转发内容，可以手动复制。';
      }
    });
    action('download').addEventListener('click', () => {
      const blob = new Blob([shareText.value], { type: 'text/plain;charset=utf-8' });
      window.toolExport.downloadBlob(blob, `意见-${id}.txt`);
    });
    action('delete').addEventListener('click', async () => {
      try {
        const remove = () => {
          if (example) localStorage.setItem(storagePrefix + id, 'null');
          else localStorage.removeItem(storagePrefix + id);
          updateCard(id, undefined);
        };
        if (navigator.locks) await navigator.locks.request(storagePrefix + id, remove);
        else remove();
        feedStatus.textContent = '已删除这条本地记录。';
        (feed.querySelector('[data-action="delete"]') ?? document.querySelector('[href="#write"]')).focus();
      } catch {
        postStatus.textContent = '当前浏览器无法删除记录。';
      }
    });

    const next = [...feed.children].find(other => Date.parse(other.dataset.date) < Date.parse(date));
    feed.insertBefore(item, next ?? null);
    cards.set(id, item);
    return item;
  }

  function storeRecord(record) {
    localStorage.setItem(storagePrefix + record.id, JSON.stringify(record));
    updateCard(record.id, record);
  }

  function showView() {
    const view = location.hash === '#opinions' ? 'opinions' : 'write';
    document.querySelectorAll('[data-view]').forEach(pane => { pane.hidden = pane.dataset.view !== view; });
    document.querySelectorAll('.opinion-nav a').forEach(link => {
      if (link.hash === `#${view}`) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function setImage(source) {
    attachment = source;
    imagePreview.hidden = !source;
    imageButton.hidden = Boolean(source);
    const preview = imagePreview.querySelector('img');
    if (source) preview.src = source;
    else preview.removeAttribute('src');
  }

  imageButton.addEventListener('click', () => imageInput.click());
  get('remove-image').addEventListener('click', () => {
    setImage('');
    imageButton.focus();
  });
  imageInput.addEventListener('change', async () => {
    const file = imageInput.files[0];
    imageInput.value = '';
    if (!file) return;
    imageButton.disabled = true;
    publishButton.disabled = true;
    status.textContent = '正在处理图片…';
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error();
      const image = await createImageBitmap(file);
      const scale = Math.min(1, 840 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const source = canvas.toDataURL('image/webp', .8);
      if (!source.startsWith('data:image/webp;base64,')) throw new Error();
      setImage(source);
      status.textContent = '已添加图片。';
      get('remove-image').focus();
    } catch {
      status.textContent = '图片读取失败，请选择 PNG、JPEG 或 WebP。';
    } finally {
      imageButton.disabled = false;
      publishButton.disabled = false;
    }
  });

  content.addEventListener('input', () => content.setCustomValidity(''));
  form.addEventListener('submit', event => {
    event.preventDefault();
    const message = content.value.trim();
    if (!message) {
      content.setCustomValidity('请填写意见正文。');
      content.reportValidity();
      return;
    }
    const id = Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
    try {
      storeRecord({ id, category: category.value, content: message, date: new Date().toISOString(), attachment });
    } catch {
      status.textContent = '无法保存这条意见，已保留输入和图片。';
      return;
    }
    form.reset();
    setImage('');
    status.textContent = '';
    feedStatus.textContent = '意见已保存。';
    location.hash = 'opinions';
    showView();
    cards.get(id).querySelector('.post-content').focus();
  });

  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key?.startsWith(storagePrefix)) {
        const id = key.slice(storagePrefix.length);
        const record = readRecord(id, localStorage.getItem(key));
        if (record) records.set(id, record);
        else records.delete(id);
      }
    }
  } catch {
    feedStatus.textContent = '无法读取本地记录。';
  }
  for (const [id, record] of records) updateCard(id, record);

  window.addEventListener('storage', event => {
    if (event.storageArea !== localStorage) return;
    if (event.key === null) {
      for (const id of new Set([...records.keys(), ...examples.keys()])) updateCard(id, examples.get(id));
    } else if (event.key.startsWith(storagePrefix)) {
      const id = event.key.slice(storagePrefix.length);
      updateCard(id, readRecord(id, event.newValue));
    }
  });

  window.addEventListener('hashchange', showView);
  showView();
  form.querySelector('fieldset').disabled = false;
})();
