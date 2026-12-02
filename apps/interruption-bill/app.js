(() => {
  const entries = document.getElementById('entries');
  const recovery = document.getElementById('recovery');
  const format = new Intl.NumberFormat('zh-CN', { useGrouping: false, maximumFractionDigits: 1 });

  function calculate() {
    const groups = new Map();
    let count = 0;
    let actual = 0;
    for (const [index, line] of entries.value.split(/\r?\n/).entries()) {
      if (!line.trim()) continue;
      const parts = line.split(/[|｜]/u).map(part => part.trim());
      const [name, duration] = parts;
      if (parts.length !== 2 || !name || !/^\d+(?:\.\d)?$/u.test(duration) || Number(duration) <= 0 || Number(duration) > 1440) {
        throw new Error(`第 ${index + 1} 行请填「事项 | 分钟」，分钟数须大于 0 且最多一位小数。`);
      }
      if (!groups.has(name)) groups.set(name, { count: 0, minutes: 0 });
      const group = groups.get(name);
      group.count++;
      group.minutes += Number(duration);
      count++;
      actual += Number(duration);
    }
    if (!count) throw new Error('请填至少一条打断记录。');
    const estimatedRecovery = count * recovery.valueAsNumber;
    return [
      `打断次数：${count} 次`,
      `直接耗时：${format.format(actual)} 分钟`,
      `预估恢复：${format.format(estimatedRecovery)} 分钟（每次按 ${recovery.valueAsNumber} 分钟计）`,
      `合计：${format.format(actual + estimatedRecovery)} 分钟`,
      '',
      '按事项汇总',
      ...Array.from(groups, ([name, group]) => `${name}：${group.count} 次 / ${format.format(group.minutes)} 分钟`),
    ].join('\n');
  }

  window.initReportTool('打断时间账单', calculate);
})();
