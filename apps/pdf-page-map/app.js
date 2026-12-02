(() => {
  const form = document.getElementById('report-form');
  const fileInput = document.getElementById('pdf-file');
  const builtin = document.getElementById('builtin-labels');
  const fileStatus = document.getElementById('pdf-status');
  const totalInput = document.getElementById('pdf-total');
  const segmentsInput = document.getElementById('segments');
  const direction = document.getElementById('direction');
  const queryInput = document.getElementById('query');
  const romanDigits = [
    ['M', 1000], ['CM', 900], ['D', 500], ['CD', 400], ['C', 100],
    ['XC', 90], ['L', 50], ['XL', 40], ['X', 10], ['IX', 9],
    ['V', 5], ['IV', 4], ['I', 1],
  ];
  let pdfLibrary;
  let metadata;
  let requestId = 0;
  let importedTotal = '';

  function toRoman(value) {
    let label = '';
    for (const [digit, amount] of romanDigits) {
      label += digit.repeat(Math.floor(value / amount));
      value %= amount;
    }
    return label;
  }

  function parseLabel(label) {
    if (/^\d{1,7}$/.test(label) && Number(label) <= 1000000) {
      return {value: Number(label), style: 'number', padding: label.startsWith('0') ? label.length : 0};
    }
    if (!/^(?:[ivxlcdm]+|[IVXLCDM]+)$/.test(label) || label.length > 15) return null;
    const upper = label.toUpperCase();
    let offset = 0;
    let value = 0;
    for (const [digit, amount] of romanDigits) {
      while (upper.startsWith(digit, offset)) {
        offset += digit.length;
        value += amount;
      }
    }
    if (value < 1 || value > 3999 || toRoman(value) !== upper) return null;
    return {value, style: label === upper ? 'upper' : 'lower'};
  }

  function formatLabel(segment, page) {
    const {value, style, padding} = segment.label;
    const number = value + page - segment.start;
    if (style === 'number') return String(number).padStart(padding, '0');
    const roman = toRoman(number);
    return style === 'lower' ? roman.toLowerCase() : roman;
  }

  function parseSegments(total) {
    if (segmentsInput.value.length > 20000) throw new Error('分段校准超过 20000 个字符。请缩短分段名或删去空白。');
    const segments = [];
    segmentsInput.value.split(/\r?\n/).forEach((line, index) => {
      if (!line.trim()) return;
      const fields = line.split(/[|｜\t]/).map(value => value.trim());
      const [pdfStart, pdfEnd, firstLabel, section = ''] = fields;
      const fail = message => { throw new Error(`第 ${index + 1} 行：${message}`); };
      const start = Number(pdfStart);
      const end = Number(pdfEnd);
      if (fields.length < 3 || fields.length > 4 || !/^\d{1,7}$/.test(pdfStart) || !/^\d{1,7}$/.test(pdfEnd)
        || start < 1 || end < start || end > total) fail('请检查 PDF 起始页和结束页，两者须在 PDF 总页数内。');
      const label = parseLabel(firstLabel);
      if (!label) fail('印刷起始页须为阿拉伯数字或标准罗马数字。');
      const maxLabel = label.style === 'number' ? 1000000 : 3999;
      if (label.value + end - start > maxLabel) fail('此分段超出了该编号支持的范围。');
      segments.push({start, end, label, section, fail});
    });
    if (!segments.length || segments.length > 100) throw new Error('请填写 1–100 个校准分段。');
    segments.sort((left, right) => left.start - right.start);
    for (let index = 1; index < segments.length; index++) {
      if (segments[index].start <= segments[index - 1].end) segments[index].fail('PDF 页序与另一段重叠。');
    }
    return segments;
  }

  function describe(segment, page) {
    return [segment.section, `印刷页 ${formatLabel(segment, page)} ↔ PDF 第 ${page} 页`].filter(Boolean).join(' · ');
  }

  function loadPdfLibrary() {
    if (!pdfLibrary) {
      pdfLibrary = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'vendor/pdf-lib.min.js';
        script.onload = () => resolve(window.PDFLib);
        script.onerror = () => {
          script.remove();
          pdfLibrary = undefined;
          reject(new Error('PDF 读取组件加载失败。'));
        };
        document.head.append(script);
      });
    }
    return pdfLibrary;
  }

  function readLabelRanges(pdf, library, count) {
    const {PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFString} = library;
    const name = PDFName.of;
    const root = pdf.catalog.lookupMaybe(name('PageLabels'), PDFDict);
    if (!root) return null;
    const ranges = new Map();
    const visited = new Set();

    function visit(node, depth) {
      if (depth > 32 || visited.has(node) || visited.size > count * 2 + 32) {
        throw new Error('页码索引结构无效。');
      }
      visited.add(node);
      const children = node.lookupMaybe(name('Kids'), PDFArray);
      if (children) {
        if (children.size() > count) throw new Error('页码索引分支过多。');
        for (let index = 0; index < children.size(); index++) visit(children.lookup(index, PDFDict), depth + 1);
      }
      const items = node.lookupMaybe(name('Nums'), PDFArray);
      if (!items) return;
      if (items.size() % 2 || items.size() > count * 2) throw new Error('页码索引数量无效。');
      for (let index = 0; index < items.size(); index += 2) {
        const page = items.lookup(index, PDFNumber).asNumber();
        if (!Number.isInteger(page) || page < 0 || page >= count || ranges.has(page)) {
          throw new Error('页码索引重复或越界。');
        }
        const item = items.lookup(index + 1, PDFDict);
        const style = item.lookupMaybe(name('S'), PDFName)?.decodeText() ?? '';
        const prefix = item.lookupMaybe(name('P'), PDFString, PDFHexString)?.decodeText() ?? '';
        const start = item.lookupMaybe(name('St'), PDFNumber)?.asNumber() ?? 1;
        const maxStart = style === 'R' || style === 'r' ? 3999 : style === 'A' || style === 'a' ? 20000 : 1000000;
        if (!['D', 'R', 'r', 'A', 'a', ''].includes(style) || prefix.length > 128 ||
          !Number.isInteger(start) || start < 1 || start > maxStart) throw new Error('页码编号格式超出支持范围。');
        ranges.set(page, {style, prefix, start});
      }
    }

    visit(root, 0);
    if (!ranges.size) return null;
    return ranges;
  }

  function embeddedLabel({style, prefix, start}, offset) {
    const value = start + offset;
    if (style === 'D') return prefix + value;
    if (style === 'R' || style === 'r') {
      const text = toRoman(value);
      return prefix + (style === 'r' ? text.toLowerCase() : text);
    }
    if (style === 'A' || style === 'a') {
      const letter = String.fromCharCode((style === 'A' ? 65 : 97) + (value - 1) % 26);
      return prefix + letter.repeat(Math.ceil(value / 26));
    }
    return prefix;
  }

  function syncSource() {
    segmentsInput.disabled = totalInput.disabled = builtin.checked;
    form.dispatchEvent(new Event('input'));
  }

  builtin.addEventListener('change', syncSource);
  fileInput.addEventListener('change', async () => {
    const id = ++requestId;
    const file = fileInput.files[0];
    metadata = undefined;
    builtin.checked = false;
    builtin.disabled = true;
    if (totalInput.value === importedTotal) totalInput.value = '';
    importedTotal = '';
    syncSource();
    if (!file) {
      fileStatus.textContent = '未选择 PDF，可以手动校准。';
      return;
    }
    if (file.size > 30000000) {
      fileStatus.textContent = 'PDF 超过 30 MB，可以手动校准。';
      return;
    }
    fileStatus.textContent = '正在读取 PDF 页码…';
    try {
      const [library, data] = await Promise.all([loadPdfLibrary(), file.arrayBuffer()]);
      if (id !== requestId) return;
      const pdf = await library.PDFDocument.load(data, {updateMetadata: false});
      if (id !== requestId) return;
      const count = pdf.getPageCount();
      if (count < 1 || count > 20000) throw new Error('PDF 页数超出支持范围。');
      totalInput.value = importedTotal = String(count);
      try {
        const ranges = readLabelRanges(pdf, library, count);
        if (ranges) {
          const labels = [];
          let rule = {style: 'D', prefix: '', start: 1};
          let first = 0;
          for (let index = 0; index < count; index++) {
            if (ranges.has(index)) {
              rule = ranges.get(index);
              first = index;
            }
            const label = embeddedLabel(rule, index - first);
            if (label.length > 128) throw new Error('页码标签过长。');
            labels.push(label);
          }
          metadata = {count, labels};
          builtin.checked = true;
          builtin.disabled = false;
          fileStatus.textContent = `已读取 ${count} 页和内嵌页码。显示与纸面不一致时，可取消勾选后手动校准。`;
        } else {
          fileStatus.textContent = `已读取 ${count} 页。文件没有内嵌页码，请按印刷页码手动校准。`;
        }
      } catch {
        fileStatus.textContent = `已读取 ${count} 页。内嵌页码格式异常，请手动校准。`;
      }
      syncSource();
    } catch (error) {
      if (id !== requestId) return;
      fileStatus.textContent = /encrypt/i.test(error.message)
        ? 'PDF 已加密，请手动校准，或选择未加密的副本。'
        : '无法读取此 PDF，可以手动校准。';
    }
  });

  function describeEmbedded(index) {
    return `内嵌页码 ${metadata.labels[index] || '（空标签）'} ↔ PDF 第 ${index + 1} 页`;
  }

  window.initReportTool('PDF 页码对照', () => {
    if (queryInput.value.length > 128) throw new Error('查询页码最多 128 个字符。');
    const useBuiltin = builtin.checked && metadata;
    const total = useBuiltin ? metadata.count : totalInput.valueAsNumber || 1000000;
    const query = queryInput.value.trim();

    if (direction.value === 'pdf') {
      const page = Number(query);
      if (!/^\d{1,7}$/.test(query) || page < 1 || page > total) throw new Error('请输入 PDF 的有效页序，从 1 开始。');
      if (useBuiltin) return describeEmbedded(page - 1);
      const segment = parseSegments(total).find(({start, end}) => start <= page && page <= end);
      return segment ? describe(segment, page) : `PDF 第 ${page} 页未映射。可以为它补一个分段。`;
    }

    if (useBuiltin) {
      const label = queryInput.value;
      const matches = metadata.labels.flatMap((item, index) => item === label ? [describeEmbedded(index)] : []);
      return matches.length ? matches.join('\n') : `PDF 中没有这个内嵌页码：${label}。`;
    }

    const segments = parseSegments(total);
    const label = parseLabel(query);
    if (!label) throw new Error('请输入阿拉伯数字或标准罗马数字。');
    const matches = [];
    for (const segment of segments) {
      if ((segment.label.style === 'number') !== (label.style === 'number')) continue;
      const page = segment.start + label.value - segment.label.value;
      if (page >= segment.start && page <= segment.end && formatLabel(segment, page) === query) {
        matches.push(describe(segment, page));
      }
    }
    return matches.length ? matches.join('\n') : `印刷页 ${query} 未映射。请检查校准分段或印刷编号。`;
  });
})();
