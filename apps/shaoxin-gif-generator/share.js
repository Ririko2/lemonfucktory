(() => {
  const field = document.getElementById('share-url');
  const status = document.getElementById('share-status');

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
    field.value = 'https://ys.mihoyo.com/main/';
    status.textContent = '已填入《原神》官网。打开官网后可选择平台下载。';
  });
  field.addEventListener('input', () => { status.textContent = ''; });

  function makeButton(blob, filename, caption) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-secondary share-download';
    button.textContent = '下载点击跳转页';
    button.addEventListener('click', async () => {
      let destination;
      try {
        destination = new URL(field.value.trim());
        if (!['http:', 'https:'].includes(destination.protocol) || destination.username || destination.password) {
          throw new Error();
        }
      } catch {
        status.textContent = '请填写完整的 http:// 或 https:// 地址。';
        field.focus();
        return;
      }
      button.disabled = true;
      try {
        const source = await dataUrl(blob);
        const title = escape(caption);
        const href = escape(destination.href);
        const host = escape(destination.host);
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
  <main><a href="${href}" rel="noreferrer"><img src="${source}" alt="${title}"><span>点击动图打开 ${host}</span></a></main>
</body>
</html>`;
        window.toolExport.downloadBlob(new Blob([html], {type: 'text/html;charset=utf-8'}),
          filename.replace(/\.gif$/i, '-跳转页.html'));
        status.textContent = '已下载 HTML。用浏览器打开，点击动图即可跳转。';
      } catch {
        status.textContent = '无法导出跳转页。请重新生成动图后再试。';
      } finally {
        button.disabled = false;
      }
    });
    return button;
  }

  window.gifShare = {makeButton};
})();
