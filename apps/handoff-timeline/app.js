(() => {
  const form = document.getElementById('report-form');
  const title = document.getElementById('task');
  const input = document.getElementById('events');
  const summary = document.getElementById('summary');
  const timeline = document.getElementById('timeline');
  const png = document.getElementById('download-png');
  let report;

  function parseEvents() {
    if (input.value.length > 18000) throw new Error('事件记录超过 18000 个字符。请缩短备注或分开整理。');
    const events = [];
    input.value.split(/\r?\n/).forEach((line, index) => {
      if (!line.trim()) return;
      const [time, actor, action, ...details] = line.split(/[|｜\t]/).map(value => value.trim());
      const fail = message => { throw new Error(`第 ${index + 1} 行：${message}`); };
      const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})$/.exec(time);
      if (!match) fail('请填写日期和 24 小时制时间。');
      const iso = `${match[1]}T${match[2]}:00.000Z`;
      const date = new Date(iso);
      if (!Number.isFinite(date.getTime()) || date.toISOString() !== iso) fail('日期或时间无效。');
      if (!actor || actor.length > 40) fail('处理人须为 1–40 个字符。');
      if (!['创建', '转交', '接收', '完成', '备注'].includes(action)) fail('动作须为创建、转交、接收、完成或备注。');
      const recipient = action === '转交' ? details.shift() : '';
      if (action === '转交' && (!recipient || recipient === actor || recipient.length > 40)) {
        fail('转交时请填写另一位接收人，最多 40 个字符。');
      }
      events.push({time: `${match[1]} ${match[2]}`, minute: date.getTime() / 60000,
        actor, action, recipient, note: details.join(' | ').trim(), fail});
    });
    if (!events.length || events.length > 60) throw new Error('请填写 1–60 条事件。');
    return events.sort((first, second) => first.minute - second.minute);
  }

  function calculate() {
    const name = title.value.trim();
    if (!name) throw new Error('请填写任务名称。');
    const events = parseEvents();
    const first = events[0];
    if (first.action !== '创建') first.fail('最早的事件须为创建。');
    let owner = first.actor;
    let pending;
    let done = false;
    let transfers = 0;
    let returned = 0;
    let waiting = 0;
    const owners = new Set([owner]);

    for (const event of events.slice(1)) {
      const {actor, action, recipient, fail} = event;
      if (action === '备注') continue;
      if (action === '创建') fail('同一任务只需一条创建事件。');
      if (done) fail('任务已经完成，之后只可追加备注。');
      if (action === '接收') {
        if (!pending) fail('当前没有待接收的转交。');
        if (actor !== pending.recipient) fail(`当前待${pending.recipient}接收。`);
        const duration = event.minute - pending.minute;
        event.wait = duration;
        waiting += duration;
        if (owners.has(actor)) returned++;
        owners.add(actor);
        owner = actor;
        pending = undefined;
        continue;
      }
      if (pending) fail(`请先记录${pending.recipient}接收。`);
      if (actor !== owner) fail(`当前处理人是${owner}。`);
      if (action === '转交') {
        transfers++;
        pending = event;
      } else {
        done = true;
      }
    }

    const current = done ? `已完成 · ${owner}` : pending ? `待${pending.recipient}接收 · 转出人 ${owner}` : `处理中 · ${owner}`;
    const stats = `转交 ${transfers} 次，转回 ${returned} 次，已接收的转交等待合计 ${waiting} 分钟`;
    const rows = events.map(({time, actor, action, recipient, note, wait}) => ({
      head: [time, actor, action + (recipient ? `给${recipient}` : ''), wait === undefined ? '' : `等待 ${wait} 分钟`].filter(Boolean).join('　'),
      note,
    }));
    report = {name, current, stats, rows};
    summary.textContent = `${current}。 ${stats}。`;
    timeline.replaceChildren(...rows.map(row => {
      const item = document.createElement('li');
      item.textContent = row.head;
      if (row.note) {
        const note = document.createElement('span');
        note.textContent = row.note;
        item.append(note);
      }
      return item;
    }));
    summary.hidden = timeline.hidden = false;
    return [name, current, stats, '', ...rows.map(row => row.note ? `${row.head}\n  ${row.note}` : row.head)].join('\n');
  }

  function clearPreview() {
    report = undefined;
    summary.hidden = timeline.hidden = true;
    timeline.replaceChildren();
  }

  form.addEventListener('submit', clearPreview);
  form.addEventListener('input', clearPreview);
  form.addEventListener('invalid', clearPreview, true);
  window.initReportTool('任务转交时间线', calculate, png);

  png.addEventListener('click', () => {
    if (!report) return;
    const {drawText, roundedBox, savePng, wrapText} = window.toolExport;
    const canvas = document.createElement('canvas');
    canvas.width = 860;
    const ctx = canvas.getContext('2d');
    const header = wrapText(ctx, report.name, 796, 3, 25, 700);
    const current = wrapText(ctx, report.current, 796, 3, 18, 500);
    const rows = report.rows.map(({head, note}) => ({
      head: wrapText(ctx, head, 768, 3, 16, 700),
      note: note ? wrapText(ctx, note, 768, 2, 15, 500) : [],
    }));
    const headerHeight = 100 + header.length * 30 + current.length * 24;
    function rowHeight(row) {
      return 28 + row.head.length * 22 + row.note.length * 20;
    }
    canvas.height = headerHeight + rows.reduce((height, row) => height + rowHeight(row) + 8, 0) + 24;
    ctx.fillStyle = '#282136';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawText(ctx, '任务转交时间线', 32, 38, 17, '#ffe4a2');
    header.forEach((line, index) => drawText(ctx, line, 32, 72 + index * 30, 25, '#fff6e9'));
    current.forEach((line, index) => drawText(ctx, line, 32, 77 + header.length * 30 + index * 24, 18, '#fff6e9', 500));
    drawText(ctx, report.stats, 32, headerHeight - 12, 16, '#ffe4a2', 500);
    let y = headerHeight;
    for (const row of rows) {
      const height = rowHeight(row);
      roundedBox(ctx, 32, y, 796, height, 10, '#f9eace');
      row.head.forEach((line, index) => drawText(ctx, line, 46, y + 23 + index * 22, 16, '#30243e'));
      row.note.forEach((line, index) => drawText(ctx, line, 46, y + 24 + row.head.length * 22 + index * 20, 15, '#493754', 500));
      y += height + 8;
    }
    savePng(canvas, '任务转交时间线.png');
  });
})();
