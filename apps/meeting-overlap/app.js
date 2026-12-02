(() => {
  const availability = document.getElementById('availability');
  const minutes = document.getElementById('minutes');

  function parseTime(text) {
    const match = /^(\d{1,2})[:：]([0-5]\d)$/u.exec(text.trim());
    if (!match) return NaN;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    return hour < 24 || (hour === 24 && minute === 0) ? hour * 60 + minute : NaN;
  }

  function merge(ranges) {
    const merged = [];
    for (const [start, end] of ranges.sort((a, b) => a[0] - b[0])) {
      const last = merged.at(-1);
      if (last && start <= last[1]) last[1] = Math.max(last[1], end);
      else merged.push([start, end]);
    }
    return merged;
  }

  function intersect(left, right) {
    const shared = [];
    let i = 0;
    let j = 0;
    while (i < left.length && j < right.length) {
      const start = Math.max(left[i][0], right[j][0]);
      const end = Math.min(left[i][1], right[j][1]);
      if (start < end) shared.push([start, end]);
      if (left[i][1] < right[j][1]) i++;
      else j++;
    }
    return shared;
  }

  const format = value => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;

  function calculate() {
    const people = new Map();
    for (const [index, line] of availability.value.split(/\r?\n/).entries()) {
      if (!line.trim()) continue;
      const parts = line.split(/[|｜]/u).map(part => part.trim());
      const [name, times] = parts;
      if (parts.length !== 2 || !name || !times) throw new Error(`第 ${index + 1} 行请填「姓名 | 时段」。`);
      if (!people.has(name)) people.set(name, []);
      for (const range of times.split(/[,，、]/u)) {
        const ends = range.split(/[-–—~～至]/u);
        const [start, end] = ends.map(parseTime);
        if (ends.length !== 2 || !(start < end)) throw new Error(`第 ${index + 1} 行有无效时段，请使用同一天内的开始和结束时间。`);
        people.get(name).push([start, end]);
      }
    }
    if (people.size < 2) throw new Error('至少需要两个人的时间。');
    const duration = minutes.valueAsNumber;
    let shared = [[0, 1440]];
    for (const ranges of people.values()) shared = intersect(shared, merge(ranges));
    const suitable = shared.filter(([start, end]) => end - start >= duration);
    if (!suitable.length) return `${people.size} 人没有共同的 ${duration} 分钟。`;
    const first = suitable[0][0];
    return [
      `${people.size} 人 · 会议 ${duration} 分钟`,
      `第一场可约：${format(first)}–${format(first + duration)}`,
      '',
      '所有可用时段',
      ...suitable.map(([start, end]) => `${format(start)}–${format(end)}（${end - start} 分钟）`),
    ].join('\n');
  }

  window.initReportTool('开会时间交集', calculate);
})();
