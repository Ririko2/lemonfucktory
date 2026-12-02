(() => {
  const input = document.getElementById('image-file');
  const mode = document.getElementById('edit-mode');
  const canvas = document.getElementById('image-canvas');
  const ctx = canvas.getContext('2d');
  const undo = document.getElementById('undo');
  const download = document.getElementById('download');
  const status = document.getElementById('image-status');
  const edits = [];
  let bitmap = null;
  let drag = null;
  let loadVersion = 0;

  function rectangle(start, end) {
    return {
      type: 'cover',
      x: Math.floor(Math.min(start.x, end.x)),
      y: Math.floor(Math.min(start.y, end.y)),
      right: Math.ceil(Math.max(start.x, end.x)),
      bottom: Math.ceil(Math.max(start.y, end.y)),
    };
  }

  function applyMark(mark, number) {
    if (mark.type === 'cover') {
      ctx.fillStyle = '#1d1724';
      ctx.fillRect(mark.x, mark.y, mark.right - mark.x, mark.bottom - mark.y);
      return;
    }
    const radius = Math.min(Math.max(10, Math.round(Math.min(canvas.width, canvas.height) / 25)), 36);
    const inset = (point, edge) => Math.min(Math.max(radius, point), edge - radius);
    const x = canvas.width < 2 * radius ? canvas.width / 2 : inset(mark.x, canvas.width);
    const y = canvas.height < 2 * radius ? canvas.height / 2 : inset(mark.y, canvas.height);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fillStyle = '#ae2524';
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${radius}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(number, x, y, radius * 1.7);
  }

  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    let numbered = 0;
    for (const mark of edits) {
      if (mark.type === 'number') numbered++;
      applyMark(mark, numbered);
    }
    if (drag) applyMark(rectangle(drag.start, drag.point));

    undo.disabled = !edits.length || Boolean(drag);
    download.disabled = undo.disabled;
    const summary = `图片 ${canvas.width} × ${canvas.height} · 遮盖 ${edits.length - numbered} 处 · 编号 ${numbered} 处`;
    if (status.textContent !== summary) status.textContent = summary;
  }

  function showReadError(message) {
    status.textContent = bitmap ? `${message} 上一张图片及标记已保留。` : message;
  }

  async function load(file) {
    const version = ++loadVersion;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
      showReadError('请选择不超过 20 MiB 的 PNG、JPEG 或 WebP 图片。');
      return;
    }

    status.textContent = '正在读取图片…';
    let image;
    try {
      image = await createImageBitmap(file);
    } catch {
      if (version === loadVersion) showReadError('图片无法读取，请换一张 PNG、JPEG 或 WebP 图片。');
      return;
    }
    if (version !== loadVersion) {
      image.close();
      return;
    }
    if (image.width > 8192 || image.height > 8192 || image.width * image.height > 16_000_000) {
      image.close();
      showReadError('图片尺寸过大。单边最多 8192 像素，总像素最多 1,600 万。');
      return;
    }

    if (drag && canvas.hasPointerCapture(drag.pointerId)) canvas.releasePointerCapture(drag.pointerId);
    drag = null;
    edits.length = 0;
    bitmap?.close();
    bitmap = image;
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.hidden = false;
    render();
  }

  function imagePoint(event) {
    const box = canvas.getBoundingClientRect();
    const scale = (point, edge, length) => Math.min(Math.max(0, point / edge * length), length);
    return {
      x: scale(event.clientX - box.left, box.width, canvas.width),
      y: scale(event.clientY - box.top, box.height, canvas.height),
    };
  }

  input.addEventListener('change', () => {
    if (input.files.length) load(input.files[0]);
    input.value = '';
  });

  document.addEventListener('paste', event => {
    const image = Array.from(event.clipboardData?.files || []).find(file => file.type.startsWith('image/'));
    if (!image) return;
    event.preventDefault();
    load(image);
  });

  canvas.addEventListener('pointerdown', event => {
    if (!bitmap || drag || event.button !== 0) return;
    const point = imagePoint(event);
    if (mode.value === 'number') {
      edits.push({ type: 'number', ...point });
    } else {
      canvas.setPointerCapture(event.pointerId);
      drag = { pointerId: event.pointerId, start: point, point };
    }
    render();
  });

  canvas.addEventListener('pointermove', event => {
    if (drag?.pointerId !== event.pointerId) return;
    drag.point = imagePoint(event);
    render();
  });

  canvas.addEventListener('pointerup', event => {
    if (drag?.pointerId !== event.pointerId) return;
    const end = imagePoint(event);
    if (Math.abs(drag.start.x - end.x) >= 1 && Math.abs(drag.start.y - end.y) >= 1) {
      edits.push(rectangle(drag.start, end));
    }
    drag = null;
    render();
  });

  canvas.addEventListener('lostpointercapture', event => {
    if (drag?.pointerId !== event.pointerId) return;
    drag = null;
    render();
  });

  undo.addEventListener('click', () => {
    edits.pop();
    render();
  });
  download.addEventListener('click', () => {
    window.toolExport.savePng(canvas, '已标注截图.png');
  });

  document.querySelector('fieldset').disabled = false;
  status.textContent = '请选择或粘贴一张截图。';
})();
