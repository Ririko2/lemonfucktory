(() => {
  const before = document.getElementById('before');
  const after = document.getElementById('after');
  const maxLines = 600;
  const maxLength = 40000;

  function calculate() {
    const oldText = before.value;
    const newText = after.value;
    if (oldText.length > maxLength || newText.length > maxLength) {
      throw new Error('每版最多比较 40,000 字符，请分段粘贴后再比较。');
    }
    const oldLines = oldText === '' ? [] : oldText.split('\n');
    const newLines = newText === '' ? [] : newText.split('\n');
    if (oldLines.length > maxLines || newLines.length > maxLines) {
      throw new Error(`每版最多比较 ${maxLines} 行，请分段粘贴后再比较。`);
    }
    if (oldText === newText) return '两版文本无差异。';

    // lengths[i][j] is the longest common subsequence of the two remaining texts.
    const lengths = Array.from({ length: oldLines.length + 1 }, () => new Uint16Array(newLines.length + 1));
    for (let i = oldLines.length - 1; i >= 0; i--) {
      for (let j = newLines.length - 1; j >= 0; j--) {
        lengths[i][j] = oldLines[i] === newLines[j]
          ? 1 + lengths[i + 1][j + 1]
          : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
      }
    }

    let i = 0;
    let j = 0;
    let removed = 0;
    let added = 0;
    let previousWasChange = false;
    const changes = [];
    while (i < oldLines.length || j < newLines.length) {
      if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
        previousWasChange = false;
        i++;
        j++;
        continue;
      }
      if (!previousWasChange && changes.length) changes.push('');
      previousWasChange = true;
      if (i < oldLines.length && (j === newLines.length || lengths[i + 1][j] >= lengths[i][j + 1])) {
        changes.push(`- 第 ${i + 1} 行 | ${oldLines[i] || '（空行）'}`);
        removed++;
        i++;
      } else {
        changes.push(`+ 第 ${j + 1} 行 | ${newLines[j] || '（空行）'}`);
        added++;
        j++;
      }
    }
    return [`删除 ${removed} 行 · 新增 ${added} 行`, '', ...changes].join('\n');
  }

  window.initReportTool('终版文本对比', calculate);
})();
