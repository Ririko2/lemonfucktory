(() => {
  const input = document.getElementById('grades');
  const fileInput = document.getElementById('grade-file');
  const importStatus = document.getElementById('grade-import-status');
  const targetCourse = document.getElementById('target-course');
  const targetGrade = document.getElementById('target-gpa');
  const maxCourseText = 24000;
  function format(value) {
    const magnitude = Math.abs(value);
    const scaled = magnitude * 16;
    const down = Math.floor(magnitude * 1000);
    // Exact halfway values are odd multiples of 1/16. Match Python's ties-to-even.
    if (Number.isInteger(scaled) && scaled % 2 === 1 && down % 2 === 0) {
      return ((value < 0 ? -down : down) / 1000).toFixed(3);
    }
    return value.toFixed(3);
  }
  const signed = value => format(value) === '-0.000' ? '+0.000' : (value >= 0 ? '+' : '') + format(value);
  const points = score => Number(format(Math.max(0, 4 - 3 * (100 - score) ** 2 / 1600)));
  const weightedPoints = (course, score) => points(score) * course.credit * course.weight;

  function parseGrades() {
    if (input.value.length > maxCourseText) throw new Error(`课程表超过 ${maxCourseText} 个字符。请删掉多余的列或空白。`);
    const courses = [];
    input.value.split(/\r?\n/).forEach((line, index) => {
      if (!line.trim()) return;
      const quoted = /^\s*("(?:[^"\\]|\\.)*")\s*[|｜\t]/.exec(line);
      const fields = (quoted ? line.slice(quoted[0].length) : line).split(/[|｜\t]/).map(value => value.trim());
      if (quoted) {
        try {
          fields.unshift(JSON.parse(quoted[1]));
        } catch {
          throw new Error(`第 ${index + 1} 行：课程名称中的引号或转义格式无效。`);
        }
      }
      const [name, oldScore, credit, weight = '', newScore = ''] = fields;
      const fail = message => { throw new Error(`第 ${index + 1} 行：${message}`); };

      function parseNumber(text, label, max, allowZero) {
        const value = Number(text);
        if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(text) || value > max || (!allowZero && value === 0)) {
          fail(`${label}须为${allowZero ? ' 0 到 ' : '大于 0 且不超过 '}${max} 的数字。`);
        }
        return value;
      }

      if (fields.length < 3 || fields.length > 5 || !name || name.length > 80) fail('请填写课程名、原分数和学分。');
      const original = parseNumber(oldScore, '原分数', 100, true);
      const planned = newScore ? parseNumber(newScore, '模拟分数', 100, true) : original;
      const credits = parseNumber(credit, '学分', 100, false);
      const multiplier = weight ? parseNumber(weight, '权重', 100, false) : 1;
      const factor = credits * multiplier;
      if (!factor) fail('学分或权重过小。');
      courses.push({name, original, planned, credit: credits, weight: multiplier, factor});
    });
    if (!courses.length || courses.length > 200) throw new Error('请填写 1–200 门课。');
    return courses;
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    if (file.size > 1000000) {
      importStatus.textContent = '成绩文件超过 1 MB。';
      return;
    }
    fileInput.disabled = true;
    const previous = input.value;
    const previousTarget = targetCourse.value;
    const previousGpa = targetGrade.value;
    importStatus.textContent = '正在读取成绩…';
    try {
      const courses = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
      if (!Array.isArray(courses) || !courses.length || courses.length > 200) {
        throw new Error('成绩文件须包含 1–200 门课。');
      }
      const next = courses.map((course, index) => {
        const fail = () => { throw new Error(`第 ${index + 1} 门课的数据无效，请检查课程名、分数、学分和权重。`); };
        if (!course || typeof course !== 'object' || Array.isArray(course) || typeof course.subj !== 'string') fail();
        const name = course.subj.trim().replace(/[\r\n]/g, ' ');
        const numbers = [course.score, course.credit, course.weight ?? 1];
        if (!name || name.length > 80 || numbers.some((value, i) => !Number.isFinite(value)
          || value < 0 || value > 100 || (i > 0 && value === 0) || !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(String(value)))) fail();
        return [JSON.stringify(name), ...numbers].join(' | ');
      }).join('\n');
      if (next.length > maxCourseText) throw new Error(`导入后课程表超过 ${maxCourseText} 个字符。`);
      if (input.value !== previous || targetCourse.value !== previousTarget || targetGrade.value !== previousGpa) {
        throw new Error('读取期间修改了课程表或目标，请重新选择文件。');
      }
      input.value = next;
      targetCourse.value = '';
      targetGrade.value = '';
      input.dispatchEvent(new Event('input', {bubbles: true}));
      importStatus.textContent = `已导入 ${courses.length} 门课。`;
    } catch (error) {
      importStatus.textContent = error instanceof SyntaxError ? '无法解析成绩 JSON。' : error.message;
    } finally {
      fileInput.disabled = false;
    }
  });

  function targetResult(courses, totalWeight) {
    const name = targetCourse.value.trim();
    const desired = targetGrade.value;
    if (!name && !desired) return '';
    if (!name || !desired) throw new Error('请同时填写目标课程名称和目标总绩点。');
    const matches = courses.filter(course => course.name === name);
    if (matches.length !== 1) throw new Error('课程表里需要有一门同名的目标课程。若课程重名，请先区分名称。');
    const target = matches[0];
    const projected = score => courses.reduce(
      (sum, course) => sum + weightedPoints(course, course === target ? score : course.planned), 0,
    ) / totalWeight;
    for (let score = 0; score <= 100; score++) {
      if (projected(score) >= Number(desired)) {
        return `目标总绩点 ${desired}：${name}至少 ${score} 分（整数），此时总绩点 ${format(projected(score))}。`;
      }
    }
    return `目标总绩点 ${desired}：只调整${name}无法达到，考到 100 分时总绩点为 ${format(projected(100))}。`;
  }

  window.initReportTool('成绩变动模拟', () => {
    const courses = parseGrades();
    const totalWeight = courses.reduce((sum, course) => sum + course.factor, 0);
    const average = field => courses.reduce((sum, course) => sum + weightedPoints(course, course[field]), 0) / totalWeight;
    const before = average('original');
    const after = average('planned');
    const target = targetResult(courses, totalWeight);
    const lines = courses.map(course => {
      const {name, original, planned} = course;
      const delta = (weightedPoints(course, planned) - weightedPoints(course, original)) / totalWeight;
      return `${name}：${original} → ${planned} 分，单科绩点 ${format(points(original))} → ${format(points(planned))}，总绩点贡献 ${signed(delta)}`;
    });
    return [
      `原总绩点 ${format(before)}`,
      `模拟总绩点 ${format(after)}（${signed(after - before)}）`,
      `${courses.length} 门课，加权学分合计 ${Number(totalWeight.toPrecision(8))}`,
      ...(target ? ['', target] : []), '', ...lines,
    ].join('\n');
  });
})();
