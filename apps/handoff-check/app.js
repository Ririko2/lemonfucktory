(() => {
  const form = document.getElementById('report-form');

  function parseItems(value) {
    const items = new Map();
    for (const line of value.split(/\r?\n/)) {
      const text = line.trim().replace(/^\p{Decimal_Number}+\s*[.．、)）:：]\s+/u, '');
      const separator = text.search(/[|｜]/u);
      const name = (separator === -1 ? text : text.slice(0, separator)).trim();
      if (!name) continue;
      const note = separator === -1 ? '' : text.slice(separator + 1).trim();
      const key = name.normalize('NFC');
      if (!items.has(key)) items.set(key, { name, notes: new Set() });
      if (note) items.get(key).notes.add(note);
    }
    return items;
  }

  function describe({ name, notes }) {
    return notes.size ? `${name} · ${Array.from(notes).join('；')}` : name;
  }

  function checkHandoff() {
    const subject = form.elements.subject.value.trim();
    const expected = parseItems(form.elements['required-items'].value);
    const ready = parseItems(form.elements['ready-items'].value);
    if (!expected.size) throw new Error('请在应交清单里填写至少一项。');

    const checklist = [];
    const missing = [];
    const extra = [];
    for (const [key, item] of expected) {
      const delivery = ready.get(key);
      if (delivery) checklist.push(`- [x] ${describe({ name: item.name, notes: delivery.notes })}`);
      else {
        checklist.push(`- [ ] ${item.name}`);
        missing.push(item.name);
      }
    }
    for (const [key, item] of ready) {
      if (!expected.has(key)) extra.push(`- ${describe(item)}`);
    }

    const lines = [
      subject ? `【交付核对单】${subject}` : '【交付核对单】',
      `已齐 ${expected.size - missing.length}/${expected.size}`,
      `缺件：${missing.join('、') || '无'}`,
      '', ...checklist,
    ];
    if (extra.length) lines.push('', '清单外已交项目（请确认是否纳入）', ...extra);
    return lines.join('\n');
  }

  window.initReportTool('交付核对单', checkHandoff);
})();
