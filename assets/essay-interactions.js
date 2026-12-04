(() => {
  const section = document.getElementById('essays');
  const note = section.querySelector('.essay-interaction-note');
  const template = document.getElementById('essay-interaction-template');
  const unavailable = '浏览器无法保存部分互动。';
  const avatarNames = ['ena', 'ririko', 'tsukimi', 'anju', 'miku', 'nayuka'];
  let storage;
  try {
    storage = window.localStorage;
  } catch {
    note.textContent = unavailable;
  }
  note.hidden = false;

  function bindRecord(key, initial, parse, serialize, render) {
    let value = initial;
    let canSave = Boolean(storage);

    function disableStorage() {
      canSave = false;
      note.textContent = unavailable;
    }

    function read() {
      if (!canSave) return value;
      try {
        return parse(storage.getItem(key));
      } catch {
        disableStorage();
        return value;
      }
    }

    function update(transform) {
      const commit = () => {
        value = transform(read());
        if (canSave) {
          try {
            storage.setItem(key, serialize(value));
          } catch {
            disableStorage();
          }
        }
        render(value);
      };
      if (canSave && navigator.locks) {
        navigator.locks.request(key, commit).catch(commit);
      } else {
        commit();
      }
    }

    value = read();
    render(value);
    window.addEventListener('storage', (event) => {
      if (!canSave || event.storageArea !== storage) return;
      if (event.key === key || event.key === null) {
        value = read();
        render(value);
      }
    });
    return update;
  }

  function parseCount(value) {
    return /^[0-9]+$/.test(value ?? '') ? BigInt(value) : 0n;
  }

  function parseComments(value) {
    try {
      const comments = JSON.parse(value);
      return Array.isArray(comments) ? comments.filter(comment => typeof comment === 'string') : [];
    } catch {
      return [];
    }
  }

  function getCountLabel(button, id) {
    const label = button.querySelector('.essay-action-count');
    label.id = id;
    button.setAttribute('aria-describedby', id);
    return label;
  }

  function bindCounter(button, key, labelId) {
    const label = getCountLabel(button, labelId);
    const update = bindRecord(key, 0n, parseCount, String, count => {
      label.textContent = String(count);
    });
    button.addEventListener('click', () => update(count => count + 1n));
  }

  function commentAvatar(articleId, text, oldestFirstIndex) {
    const seed = `${articleId}:${oldestFirstIndex}:${text}`;
    let hash = 2166136261;
    for (let index = 0; index < seed.length; index++) {
      hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619);
    }
    return avatarNames[(hash >>> 0) % avatarNames.length];
  }

  function bindComments(controls, articleId) {
    const toggle = controls.querySelector('[data-comment-toggle]');
    const countLabel = getCountLabel(toggle, 'essay-comment-count-' + articleId);
    const panel = controls.querySelector('.essay-comments');
    const form = panel.querySelector('form');
    const input = form.elements.comment;
    const status = form.querySelector('.essay-comment-status');
    const list = panel.querySelector('.essay-comment-list');
    const empty = panel.querySelector('.essay-comment-empty');
    panel.id = 'essay-comments-' + articleId;
    toggle.setAttribute('aria-controls', panel.id);
    let manuallyToggled = false;

    function setExpanded(expanded) {
      panel.hidden = !expanded;
      toggle.setAttribute('aria-expanded', String(expanded));
    }

    toggle.addEventListener('click', () => {
      manuallyToggled = true;
      setExpanded(panel.hidden);
    });

    const addComment = bindRecord('lemon-syrup-essay-comments:' + articleId, [], parseComments, JSON.stringify, comments => {
      countLabel.textContent = String(comments.length);
      const items = comments.map((text, index) => {
        const item = document.createElement('li');
        // Comments are newest first, so count from the end for a stable avatar.
        const avatarName = commentAvatar(articleId, text, comments.length - 1 - index);
        const avatar = document.createElement('img');
        avatar.src = `assets/lllj/comment-avatar-${avatarName}.webp`;
        avatar.className = 'essay-comment-avatar';
        avatar.alt = '';
        avatar.width = avatar.height = 40;
        const body = document.createElement('span');
        body.textContent = text;
        item.append(avatar, body);
        return item;
      });
      list.replaceChildren(...items);
      empty.hidden = comments.length > 0;
      if (!manuallyToggled) setExpanded(comments.length > 0);
    });

    for (const shortcut of form.querySelectorAll('.essay-comment-shortcuts button')) {
      shortcut.addEventListener('click', () => {
        input.value = shortcut.textContent;
        status.textContent = '';
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      });
    }

    input.addEventListener('input', () => { status.textContent = ''; });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text || text.length > input.maxLength) {
        status.textContent = '请输入 1–500 字的评论。';
        input.focus();
        return;
      }
      form.reset();
      status.textContent = '';
      addComment(comments => [text, ...comments]);
    });
  }

  for (const article of section.querySelectorAll('[data-essay]')) {
    const articleId = article.dataset.essay;
    const controls = template.content.firstElementChild.cloneNode(true);
    bindCounter(controls.querySelector('[data-downvote]'), 'lemon-syrup-essay-downvote:' + articleId, 'essay-vote-count-' + articleId);
    bindCounter(controls.querySelector('[data-report]'), 'lemon-syrup-essay-report:' + articleId, 'essay-report-count-' + articleId);
    bindComments(controls, articleId);
    article.append(controls);
  }
})();
