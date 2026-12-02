(() => {
  function initReportTool(filename, calculate, extraButton) {
    const form = document.getElementById('report-form');
    const output = document.getElementById('result');
    const status = document.getElementById('result-status');
    const copy = document.getElementById('copy-result');
    const download = document.getElementById('download-result');
    const actions = [copy, download, extraButton].filter(Boolean);

    function setResult(text, message) {
      output.value = text;
      status.textContent = message;
      for (const button of actions) button.disabled = !text;
    }

    form.addEventListener('submit', event => {
      event.preventDefault();
      try {
        setResult(calculate(), '结果已生成。');
      } catch (error) {
        setResult('', error.message);
      }
    });
    form.addEventListener('input', () => setResult('', '输入已修改，请重新生成。'));
    form.addEventListener('invalid', () => setResult('', '请检查输入。'), true);

    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(output.value);
        status.textContent = '已复制结果。';
      } catch {
        output.focus();
        output.select();
        status.textContent = '已选中结果，可以手动复制。';
      }
    });
    download.addEventListener('click', () => {
      const blob = new Blob([output.value], { type: 'text/plain;charset=utf-8' });
      window.toolExport.downloadBlob(blob, filename + '.txt');
    });

    form.querySelector('fieldset').disabled = false;
    status.textContent = '';
    return { status, setResult };
  }

  window.initReportTool = initReportTool;
})();
