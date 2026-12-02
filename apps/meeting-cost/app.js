(() => {
  const form = document.getElementById('report-form');
  const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
  const hours = minutes => `${format.format(minutes / 60)} 人时（${format.format(minutes)} 人分钟）`;
  const money = cents => `¥${format.format(cents / 100)}`;

  function calculate() {
    const { people, planned, actual, rate } = form.elements;
    const count = people.valueAsNumber;
    const scheduled = planned.valueAsNumber;
    const elapsed = actual.valueAsNumber;
    const plannedTotal = scheduled * count;
    const actualTotal = elapsed * count;
    const difference = actualTotal - plannedTotal;
    const lines = [
      `会议用时（${count} 人）`,
      `计划 ${scheduled} 分钟：${hours(plannedTotal)}`,
      `实际 ${elapsed} 分钟：${hours(actualTotal)}`,
    ];
    if (difference > 0) lines.push(`超时 ${elapsed - scheduled} 分钟：多用 ${hours(difference)}`);
    else if (difference < 0) lines.push(`提前结束 ${scheduled - elapsed} 分钟：少用 ${hours(-difference)}`);
    else lines.push('会议时长与计划一致。');

    if (rate.value !== '') {
      const hourlyCents = Math.round(rate.valueAsNumber * 100);
      const plannedCost = Math.round(plannedTotal * hourlyCents / 60);
      const actualCost = Math.round(actualTotal * hourlyCents / 60);
      lines.push('', `按人均每小时 ${money(hourlyCents)} 估算`);
      lines.push(`计划成本：${money(plannedCost)}`);
      lines.push(`实际成本：${money(actualCost)}`);
      if (difference > 0) lines.push(`超时成本：${money(actualCost - plannedCost)}`);
      else if (difference < 0) lines.push(`节省成本：${money(plannedCost - actualCost)}`);
    }
    return lines.join('\n');
  }

  window.initReportTool('会议成本账单', calculate);
})();
