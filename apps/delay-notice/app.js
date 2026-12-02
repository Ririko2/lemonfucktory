(() => {
  const form = document.getElementById('report-form');

  function duration(minutes) {
    const parts = [];
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor(minutes % 1440 / 60);
    const remaining = minutes % 60;
    if (days) parts.push(`${days} 天`);
    if (hours) parts.push(`${hours} 小时`);
    if (remaining) parts.push(`${remaining} 分钟`);
    return parts.join(' ');
  }

  function calculate() {
    const subject = form.elements.subject.value.trim();
    const oldDeadline = form.elements['old-deadline'];
    const newDeadline = form.elements['new-deadline'];
    const reason = form.elements.reason.value.trim();
    const nextStep = form.elements['next-step'].value.trim();
    const minutes = (newDeadline.valueAsNumber - oldDeadline.valueAsNumber) / 60000;
    if (!subject) throw new Error('请填写延期事项。');
    if (!(minutes > 0)) throw new Error('新截止时间必须晚于原截止时间。');

    const lines = [
      `【延期通知】${subject}`,
      `原截止时间：${oldDeadline.value.replace('T', ' ')}`,
      `新截止时间：${newDeadline.value.replace('T', ' ')}`,
      `顺延：${duration(minutes)}`,
    ];
    if (reason) lines.push(`延期原因：${reason}`);
    if (nextStep) lines.push(`后续安排：${nextStep}`);
    return lines.join('\n');
  }

  window.initReportTool('延期通知', calculate);
})();
