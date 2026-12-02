(() => {
  const files = document.getElementById('files');
  const prefix = document.getElementById('prefix');
  const zip = document.getElementById('zip');
  const fields = document.querySelector('#report-form fieldset');
  const collator = new Intl.Collator('zh-CN', { numeric: true });
  const invalidName = /[<>:"/\\|?*\u0000-\u001f]/u;
  const reservedName = /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[1-9¹²³])$/iu;
  let entries = [];

  function calculate() {
    const basename = prefix.value.trim();
    if (!basename || invalidName.test(basename) || basename.startsWith('.')) {
      throw new Error('请输入可用的文件名前缀。前缀不能以点开头或含有路径字符。');
    }
    const selected = Array.from(files.files);
    if (!selected.length || selected.length > 200 || selected.reduce((sum, file) => sum + file.size, 0) > 64 * 1024 * 1024) {
      throw new Error('请选择 1 到 200 个文件，总大小不超过 64 MiB。');
    }
    const width = Math.max(2, String(selected.length).length);
    const encoder = new TextEncoder();
    selected.sort((a, b) => collator.compare(a.name, b.name));
    entries = selected.map((file, index) => {
      const dot = file.name.lastIndexOf('.');
      const extension = dot > 0 && dot < file.name.length - 1 ? file.name.slice(dot) : '';
      const name = `${basename}-${String(index + 1).padStart(width, '0')}${extension}`;
      const stem = name.split('.', 1)[0].trimEnd();
      if (reservedName.test(stem) || invalidName.test(extension) || /[. ]$/u.test(name)) {
        throw new Error(`「${name}」在 Windows 上无法解压为同名文件。请调整前缀或原文件的扩展名。`);
      }
      if (encoder.encode(name).length > 255) {
        throw new Error(`「${file.name}」生成的文件名过长。请缩短前缀或原文件的扩展名。`);
      }
      return { file, name };
    });
    return [
      `共 ${entries.length} 个文件。下载的 ZIP 内使用新文件名。`,
      '',
      ...entries.map(({ file, name }) => `${file.name} → ${name}`),
    ].join('\n');
  }

  const { status } = window.initReportTool('终版文件改名清单', calculate, zip);
  zip.addEventListener('click', async () => {
    fields.disabled = true;
    zip.disabled = true;
    status.textContent = '正在打包 ZIP…';
    try {
      const blob = await window.makeRenameZip(entries);
      window.toolExport.downloadBlob(blob, '改名后的文件.zip');
      status.textContent = 'ZIP 已生成。';
    } catch {
      status.textContent = '打包失败，请重新选择文件后重试。';
    } finally {
      fields.disabled = false;
      zip.disabled = false;
    }
  });
})();
