(() => {
  function namesFrom(id) {
    return document.getElementById(id).value.split(/\r?\n/).map(line =>
      line.trim()
        .replace(/^\s*\d+\s*[.．、)）:：]\s*/u, '')
        .split(/[|｜]/u, 1)[0]
        .trim()
    ).filter(name => name && !name.startsWith('#'));
  }

  const key = name => name.normalize('NFKC').replace(/\s+/gu, ' ');

  function calculate() {
    const expected = new Map();
    for (const name of namesFrom('roster')) {
      const id = key(name);
      if (!expected.has(id)) expected.set(id, name);
    }
    if (!expected.size) throw new Error('应到名单里至少需要一位成员。');

    const replies = new Map();
    for (const name of namesFrom('replies')) {
      const id = key(name);
      if (!replies.has(id)) replies.set(id, { name, count: 0 });
      replies.get(id).count++;
    }
    const missing = [];
    const duplicates = [];
    const unexpected = [];
    for (const [id, name] of expected) {
      if (!replies.has(id)) missing.push(name);
    }
    for (const [id, { name, count }] of replies) {
      if (count > 1) duplicates.push(`${name} ×${count}`);
      if (!expected.has(id)) unexpected.push(name);
    }
    return [
      `已到 ${expected.size - missing.length}/${expected.size}`,
      `未到（${missing.length}）：${missing.join('、') || '无'}`,
      `重复接龙（${duplicates.length}）：${duplicates.join('、') || '无'}`,
      `名单外（${unexpected.length}）：${unexpected.join('、') || '无'}`,
    ].join('\n');
  }

  window.initReportTool('接龙名单核对', calculate);
})();
