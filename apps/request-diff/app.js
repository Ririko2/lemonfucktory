(() => {
  const { drawText, roundedBox, savePng, wrapText } = window.toolExport;
  const labels = ['原要求', '新要求', '影响'];
  const fields = ['old-request', 'new-request', 'request-impact'].map(id => document.getElementById(id));
  const markdown = document.getElementById('markdown');
  const status = document.getElementById('copy-status');
  const download = document.getElementById('download-png');
  const copy = document.getElementById('copy-markdown');
  const canvas = document.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const panels = [
    { x: 24, y: 75, width: 288, height: 197, color: '#fbecce' },
    { x: 328, y: 75, width: 288, height: 197, color: '#f9dce7' },
    { x: 24, y: 288, width: 592, height: 108, color: '#e8e1f7' },
  ];

  function render() {
    const values = fields.map(field => field.value.trim() || '未填写');
    markdown.value = ['## 需求变更', ...values.map((value, index) =>
      `### ${labels[index]}\n${value}`)].join('\n\n');
    ctx.fillStyle = '#282136';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawText(ctx, '需求变更对照卡', 24, 51, 28, '#ffe4a2');

    panels.forEach(({ x, y, width, height, color }, index) => {
      roundedBox(ctx, x, y, width, height, 11, color);
      drawText(ctx, labels[index], x + 16, y + 29, 17, '#58395b');
      const textY = y + 55;
      const lines = wrapText(ctx, values[index], width - 32, Math.floor((height - 48) / 22), 17, 500);
      lines.forEach((line, i) => drawText(ctx, line, x + 16, textY + i * 22, 17, '#2e2337', 500));
    });
  }

  for (const field of fields) field.addEventListener('input', render);
  download.addEventListener('click', () => savePng(canvas, '需求变更对照卡.png'));
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(markdown.value);
      status.textContent = '已复制 Markdown。';
    } catch {
      markdown.focus();
      markdown.select();
      status.textContent = '已选中 Markdown，可以按 Ctrl+C 或在手机上长按复制。';
    }
  });

  render();
  status.textContent = '';
  for (const control of [...fields, download, copy]) control.disabled = false;
})();
