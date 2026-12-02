(() => {
  const filesInput = document.getElementById('frame-files');
  const gifInput = document.getElementById('gif-file');
  const sheetInput = document.getElementById('sheet-file');
  const columnsInput = document.getElementById('sheet-columns');
  const rowsInput = document.getElementById('sheet-rows');
  const imports = document.getElementById('import-fields');
  const importSheet = document.getElementById('import-sheet');
  const preview = document.getElementById('preview');
  const dimensions = document.getElementById('dimensions');
  const trim = document.getElementById('trim');
  const frameList = document.getElementById('frame-list');
  const play = document.getElementById('play');
  const downloadGif = document.getElementById('download-gif');
  const downloadPng = document.getElementById('download-png');
  const status = document.getElementById('status');
  const byFilename = new Intl.Collator('zh-CN', { numeric: true });
  const alphaThreshold = 128;
  const frameLimit = 60;
  const pixelLimit = 8000000;
  const canDecodeGif = typeof ImageDecoder !== 'undefined';
  let frames = [];
  let current = 0;
  let timer;
  let playing = false;
  let busy = false;
  let scaled = false;

  function syncControls() {
    imports.disabled = busy;
    gifInput.disabled = !canDecodeGif;
    for (const control of [trim, play, downloadGif, downloadPng]) control.disabled = busy || !frames.length;
    for (const row of frameList.children) {
      const index = Number(row.dataset.index);
      for (const control of row.querySelectorAll('button,input')) {
        control.disabled = busy ||
          (control.dataset.action === 'up' && index === 0) ||
          (control.dataset.action === 'down' && index === frames.length - 1);
      }
    }
  }

  function fullBounds(canvas) {
    return {x: 0, y: 0, width: canvas.width, height: canvas.height};
  }

  function visibleBounds(canvas, ctx) {
    const {width, height} = canvas;
    const {data} = ctx.getImageData(0, 0, width, height);
    let left = width, right = -1, top = height, bottom = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] === 0) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = y;
      }
    }
    if (right < 0) return null;
    return {x: left, y: top, width: right - left + 1, height: bottom - top + 1};
  }

  async function readBitmap(file) {
    if (!/\.(?:png|jpe?g|webp)$/i.test(file.name)) throw new Error(`请选择 PNG、JPG 或 WebP 图片：${file.name}`);
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error(`无法读取图片：${file.name}`);
    }
    if (bitmap.width > 8192 || bitmap.height > 8192 || bitmap.width * bitmap.height > 20000000) {
      bitmap.close();
      throw new Error(`图片尺寸过大：${file.name}。请先缩小到 2000 万像素以内，且两边均不超过 8192 像素。`);
    }
    return bitmap;
  }

  function sampleImage(bitmap, source, width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    ctx.drawImage(bitmap, source.x, source.y, source.width, source.height, 0, 0, width, height);
    return canvas;
  }

  function scaleFor(width, height, count) {
    return Math.min(1, 640 / Math.max(width, height), Math.sqrt(pixelLimit / (width * height * count)));
  }

  function renderSources(sources, wasScaled = false) {
    const width = Math.max(...sources.map(source => source.width));
    const height = Math.max(...sources.map(source => source.height));
    const factor = scaleFor(width, height, sources.length);
    const result = sources.map(source => {
      const targetWidth = Math.max(1, Math.floor(source.width * factor));
      const targetHeight = Math.max(1, Math.floor(source.height * factor));
      let canvas = source.canvas;
      if (!canvas) {
        canvas = sampleImage(source.bitmap, source, targetWidth, targetHeight);
      } else if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas = sampleImage(canvas, fullBounds(canvas), targetWidth, targetHeight);
      }
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      return {name: source.name, canvas, delay: source.delay ?? '120', full: fullBounds(canvas), bounds: visibleBounds(canvas, ctx)};
    });
    scaled = wasScaled || factor < 1;
    return result;
  }

  async function loadGif(file) {
    if (!file || busy || !canDecodeGif) return;
    if (file.size > 30000000) {
      status.textContent = 'GIF 超过 30 MB。';
      return;
    }
    stop();
    busy = true;
    syncControls();
    status.textContent = '正在读取 GIF…';
    let decoder;
    try {
      const bytes = await file.arrayBuffer();
      const header = new DataView(bytes);
      const signature = new TextDecoder().decode(bytes.slice(0, 6));
      if (header.byteLength < 13 || !/^GIF8[79]a$/.test(signature)) throw new Error('无法读取 GIF 文件。');
      const width = header.getUint16(6, true);
      const height = header.getUint16(8, true);
      if (!width || !height || width > 4096 || height > 4096 || width * height > 4000000) {
        throw new Error('GIF 的原始画布最多 400 万像素，每边不超过 4096 像素。');
      }
      decoder = new ImageDecoder({type: 'image/gif', data: bytes});
      await decoder.tracks.ready;
      const count = decoder.tracks.selectedTrack?.frameCount;
      if (!count) throw new Error('无法读取 GIF 帧。');
      if (count > frameLimit) throw new Error('GIF 超过 60 帧。');
      const factor = scaleFor(width, height, count);
      const targetWidth = Math.max(1, Math.floor(width * factor));
      const targetHeight = Math.max(1, Math.floor(height * factor));
      const sources = [];
      let adjusted = false;
      for (let index = 0; index < count; index++) {
        const {image, complete} = await decoder.decode({frameIndex: index});
        try {
          if (!complete) throw new Error('无法读取完整的 GIF 帧。');
          const rawDelay = (image.duration ?? 120000) / 1000;
          const delay = Math.min(10000, Math.max(20, Math.round(rawDelay / 10) * 10));
          adjusted ||= rawDelay !== delay;
          const rect = {x: 0, y: 0, width: image.displayWidth, height: image.displayHeight};
          const canvas = sampleImage(image, rect, targetWidth, targetHeight);
          sources.push({name: `${file.name} · ${index + 1}`, delay: String(delay), canvas, ...fullBounds(canvas)});
        } finally {
          image.close();
        }
      }
      frames = renderSources(sources, factor < 1);
      current = 0;
      renderList();
      renderPreview();
      status.textContent = `已打开 GIF，共 ${frames.length} 帧。${adjusted ? '超出范围的帧时长已调整到 20–10000 毫秒。' : ''}`;
    } catch (error) {
      status.textContent = error instanceof DOMException ? '无法读取 GIF 文件。' : error.message;
    } finally {
      decoder?.close();
      busy = false;
      syncControls();
    }
  }

  async function load(files, grid) {
    if (!files.length || busy) return;
    if (files.length > frameLimit || files.reduce((sum, file) => sum + file.size, 0) > 30000000) {
      status.textContent = '请减少到 60 帧和 30 MB 以内。';
      return;
    }
    stop();
    busy = true;
    syncControls();
    status.textContent = '正在读取图片…';
    const bitmaps = [];
    try {
      const sources = [];
      for (const file of files) {
        const bitmap = await readBitmap(file);
        bitmaps.push(bitmap);
        if (!grid) {
          const bounds = fullBounds(bitmap);
          const factor = Math.min(1, 640 / Math.max(bounds.width, bounds.height));
          try {
            const canvas = sampleImage(bitmap, bounds,
              Math.max(1, Math.floor(bounds.width * factor)), Math.max(1, Math.floor(bounds.height * factor)));
            sources.push({...bounds, name: file.name, canvas});
          } finally {
            bitmap.close();
            bitmaps.pop();
          }
          continue;
        }
        const {columns, rows} = grid;
        if (bitmap.width < columns || bitmap.height < rows) throw new Error('图片像素数小于网格尺寸。');
        for (let row = 0; row < rows; row++) {
          for (let column = 0; column < columns; column++) {
            const x = Math.floor(column * bitmap.width / columns);
            const y = Math.floor(row * bitmap.height / rows);
            const width = Math.floor((column + 1) * bitmap.width / columns) - x;
            const height = Math.floor((row + 1) * bitmap.height / rows) - y;
            sources.push({bitmap, name: `${file.name} · ${row * columns + column + 1}`, x, y, width, height});
          }
        }
      }
      frames = renderSources(sources);
      current = 0;
      renderList();
      renderPreview();
      status.textContent = `已导入 ${frames.length} 帧。`;
    } catch (error) {
      status.textContent = error.message || '导入失败。';
    } finally {
      bitmaps.forEach(bitmap => bitmap.close());
      busy = false;
      syncControls();
    }
  }

  filesInput.addEventListener('change', () => {
    const files = [...filesInput.files].sort((first, second) => byFilename.compare(first.name, second.name));
    filesInput.value = '';
    load(files);
  });
  gifInput.addEventListener('change', () => {
    const file = gifInput.files[0];
    gifInput.value = '';
    loadGif(file);
  });
  importSheet.addEventListener('click', () => {
    const file = sheetInput.files[0];
    const columns = columnsInput.valueAsNumber;
    const rows = rowsInput.valueAsNumber;
    if (!file) {
      status.textContent = '请先选择网格图。';
      return;
    }
    if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 1 || rows < 1 || columns * rows > frameLimit) {
      status.textContent = '请填写正整数行列数，合计最多 60 帧。';
      return;
    }
    load([file], {columns, rows});
  });

  function boundsFor(frame) {
    return trim.checked ? frame.bounds : frame.full;
  }

  function renderFrame(canvas, frame) {
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const bounds = boundsFor(frame);
    if (!bounds) return;
    const {x, y, width, height} = bounds;
    const left = Math.floor((canvas.width - width) / 2);
    const top = trim.checked ? canvas.height - height : Math.floor((canvas.height - height) / 2);
    ctx.drawImage(frame.canvas, x, y, width, height, left, top, width, height);
  }

  function renderPreview() {
    preview.hidden = !frames.length;
    if (!frames.length) {
      dimensions.textContent = '先导入图片。';
      return;
    }
    const boxes = frames.map(boundsFor).filter(Boolean);
    const width = Math.max(1, ...boxes.map(bounds => bounds.width));
    const height = Math.max(1, ...boxes.map(bounds => bounds.height));
    if (preview.width !== width) preview.width = width;
    if (preview.height !== height) preview.height = height;
    renderFrame(preview, frames[current]);
    dimensions.textContent = `第 ${current + 1} / ${frames.length} 帧 · ${width} × ${height} 像素${scaled ? ' · 已按比例缩小' : ''}`;
    for (const [index, row] of Array.from(frameList.children).entries()) {
      row.querySelector('.frame-name').setAttribute('aria-current', String(index === current));
    }
  }

  function rowButton(label, action, run) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button secondary';
    button.textContent = label;
    button.dataset.action = action;
    button.addEventListener('click', run);
    return button;
  }

  function editOrder(index, action) {
    stop();
    const selected = frames[current];
    if (action === 'remove') {
      frames.splice(index, 1);
    } else {
      const next = index + (action === 'up' ? -1 : 1);
      [frames[index], frames[next]] = [frames[next], frames[index]];
      index = next;
    }
    const remaining = frames.indexOf(selected);
    current = remaining < 0 ? Math.max(0, Math.min(index, frames.length - 1)) : remaining;
    renderList();
    renderPreview();
    syncControls();
    const movedRow = frameList.children[Math.min(index, frames.length - 1)];
    if (!movedRow) {
      filesInput.focus();
    } else {
      const button = movedRow.querySelector(`[data-action="${action}"]:not(:disabled)`) || movedRow.querySelector('.frame-name');
      button.focus();
    }
  }

  function renderList() {
    frameList.replaceChildren(...frames.map((frame, index) => {
      const row = document.createElement('li');
      row.dataset.index = index;
      const select = rowButton(frame.name, 'select', () => {
        stop();
        current = index;
        renderPreview();
      });
      select.classList.add('frame-name');
      const label = document.createElement('label');
      label.className = 'frame-delay';
      label.append('毫秒');
      const delay = document.createElement('input');
      delay.type = 'number';
      delay.min = '20';
      delay.max = '10000';
      delay.step = '10';
      delay.required = true;
      delay.value = frame.delay;
      delay.setAttribute('aria-label', `第 ${index + 1} 帧停留时间（毫秒）`);
      delay.addEventListener('input', () => {
        stop();
        frame.delay = delay.value;
      });
      label.append(delay);
      row.append(
        select, label,
        rowButton('上移', 'up', () => editOrder(index, 'up')),
        rowButton('下移', 'down', () => editOrder(index, 'down')),
        rowButton('删除', 'remove', () => editOrder(index, 'remove')),
      );
      return row;
    }));
  }

  function getDelays() {
    const fields = [...frameList.querySelectorAll('input')];
    const invalid = fields.findIndex(field => !field.validity.valid);
    if (invalid < 0) return frames.map(frame => Number(frame.delay));
    status.textContent = `第 ${invalid + 1} 帧停留时间需要 20–10000 毫秒，按 10 递增。`;
    fields[invalid].focus();
    return null;
  }

  function stop() {
    playing = false;
    clearTimeout(timer);
    play.textContent = '播放';
  }

  trim.addEventListener('change', renderPreview);
  play.addEventListener('click', () => {
    if (playing) {
      stop();
      return;
    }
    const delays = getDelays();
    if (!delays) return;
    status.textContent = '';
    playing = true;
    play.textContent = '暂停';
    function next() {
      timer = setTimeout(() => {
        current = (current + 1) % frames.length;
        renderPreview();
        next();
      }, delays[current]);
    }
    next();
  });

  downloadPng.addEventListener('click', () => {
    stop();
    window.toolExport.savePng(preview, `第 ${current + 1} 帧.png`);
  });

  downloadGif.addEventListener('click', async () => {
    const delays = getDelays();
    if (!delays) return;
    stop();
    busy = true;
    syncControls();
    status.textContent = '正在编码 GIF…';
    try {
      await new Promise(resolve => setTimeout(resolve, 30));
      const canvas = document.createElement('canvas');
      canvas.width = preview.width;
      canvas.height = preview.height;
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      const rgba = frames.map(frame => {
        renderFrame(canvas, frame);
        return ctx.getImageData(0, 0, canvas.width, canvas.height);
      });
      const {framesIndexed, globalPalette} = window.gifCodec.quantizeFrames(rgba, null, alphaThreshold);
      const bytes = window.gifCodec.encodeGIF89a(canvas.width, canvas.height, framesIndexed, delays, globalPalette);
      window.toolExport.downloadBlob(new Blob([bytes], {type: 'image/gif'}), '逐帧动画.gif');
      status.textContent = 'GIF 已生成。';
    } catch (error) {
      status.textContent = error.message || 'GIF 编码失败。';
    } finally {
      busy = false;
      syncControls();
    }
  });

  if (!canDecodeGif) {
    document.getElementById('gif-import-hint').textContent = '当前浏览器不支持直接拆分 GIF，可以导入静态图片或网格图。';
  }
  status.textContent = '';
  syncControls();
})();
