(() => {
  const field = document.getElementById('share-url');
  const status = document.getElementById('share-status');
  const output = document.getElementById('share-link-output');
  const { genshin, webAddress, clickLabel, createShare } = window.gifShareLink;

  const escape = value => value.replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);

  function dataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  document.getElementById('share-genshin').addEventListener('click', () => {
    field.value = genshin;
    output.hidden = true;
    status.textContent = '已填入《原神》官网。打开官网后可选择平台下载。';
  });
  field.addEventListener('input', () => {
    status.textContent = '';
    output.hidden = true;
  });

  function destinationFromField() {
    output.hidden = true;
    try {
      return webAddress(field.value);
    } catch {
      status.textContent = '请填写完整的 http:// 或 https:// 地址。';
      field.focus();
      return null;
    }
  }

  function makeButton(label, listener) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-secondary';
    button.textContent = label;
    button.addEventListener('click', listener);
    return button;
  }

  function makeActions(blob, filename, caption, settings) {
    const actions = document.createElement('div');
    actions.className = 'share-actions';
    const copy = makeButton('复制分享网址', async () => {
      const destination = destinationFromField();
      if (!destination) return;
      const link = createShare(caption, settings, destination);
      if (!link) {
        status.textContent = '分享网址太长。可以缩短文案或地址，也可以下载 HTML。';
        return;
      }
      try {
        await navigator.clipboard.writeText(link);
        status.textContent = '已复制分享网址，可以直接转发。';
      } catch {
        output.value = link;
        output.hidden = false;
        output.select();
        status.textContent = '请复制下方的分享网址。';
      }
    });
    const download = makeButton('下载点击跳转页', async () => {
      const destination = destinationFromField();
      if (!destination) return;
      download.disabled = true;
      try {
        const source = await dataUrl(blob);
        const title = escape(caption);
        const href = escape(destination.href);
        const label = escape(clickLabel(destination));
        const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>${title} · 柠檬糖水烧心曲</title>
  <style>
    html { color-scheme: light dark; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 16px/1.6 system-ui, sans-serif; }
    main { margin: 20px; padding: 24px; text-align: center; border: 1px solid GrayText; border-radius: 12px; }
    a { display: inline-grid; justify-items: center; gap: 12px; overflow-wrap: anywhere; }
    img { display: block; max-width: min(100%, 240px); height: auto; }
  </style>
</head>
<body>
  <main><a href="${href}" rel="noreferrer"><img src="${source}" alt="${title}">${label ? `<span>${label}</span>` : ''}</a></main>
</body>
</html>`;
        window.toolExport.downloadBlob(new Blob([html], {type: 'text/html;charset=utf-8'}),
          filename.replace(/\.gif$/i, '-跳转页.html'));
        status.textContent = '已下载 HTML。用浏览器打开，点击动图即可跳转。';
      } catch {
        status.textContent = '无法导出跳转页。请重新生成动图后再试。';
      } finally {
        download.disabled = false;
      }
    });
    actions.append(copy, download);
    return actions;
  }

  window.gifShare = { makeActions };
})();
