(() => {
  const { encodeGIF89a, quantizeFrames } = window.gifCodec;
  const { downloadBlob, savePng } = window.toolExport;

  function readRows(value, parseRow) {
    const lines = value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (!lines.length || lines.length > 8) throw new Error('请输入 1 到 8 行。');
    return lines.map((line, index) => {
      const parts = line.split(/[|｜]/).map(part => part.trim());
      if (parts.length !== 3 || parts.some(part => !part)) {
        throw new Error(`第 ${index + 1} 行需要用竖线分隔三项。`);
      }
      const delay = Number(parts[2]);
      if (!Number.isInteger(delay) || delay < 100 || delay > 5000) {
        throw new Error(`第 ${index + 1} 行的停留时间须为 100 到 5000 毫秒。`);
      }
      return { ...parseRow(parts[0], parts[1], index), delay };
    });
  }

  function initAnimationTool({ read, draw, name, examples }) {
    const form = document.getElementById('script-form');
    const input = document.getElementById('script');
    const status = document.getElementById('script-status');
    const canvas = document.querySelector('canvas');
    const label = document.getElementById('frame-label');
    const play = document.getElementById('play');
    const next = document.getElementById('next');
    const gif = document.getElementById('download-gif');
    const png = document.getElementById('download-png');
    const ctx = canvas.getContext('2d');
    let frames = [];
    let index = 0;
    let timer;

    function paint() {
      const frame = frames[index];
      draw(ctx, canvas, frame, index);
      label.textContent = `${index + 1}/${frames.length} · ${frame.label}`;
    }

    function stop() {
      clearTimeout(timer);
      timer = undefined;
      play.textContent = '播放';
    }

    function advance() {
      index = (index + 1) % frames.length;
      paint();
    }

    function scheduleFrame() {
      timer = setTimeout(() => {
        advance();
        scheduleFrame();
      }, frames[index].delay);
    }

    function apply() {
      stop();
      const controls = [play, next, gif, png].filter(Boolean);
      try {
        frames = read(input.value);
        index = 0;
        paint();
        input.removeAttribute('aria-invalid');
        status.textContent = `已应用 ${frames.length} 帧。`;
        for (const control of controls) control.disabled = false;
      } catch (error) {
        frames = [];
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        input.setAttribute('aria-invalid', 'true');
        status.textContent = error.message;
        label.textContent = '暂无可播放画面。';
        for (const control of controls) control.disabled = true;
      }
    }

    form.addEventListener('submit', event => {
      event.preventDefault();
      apply();
    });
    input.addEventListener('input', () => {
      stop();
      status.textContent = '脚本已编辑，应用后更新预览和下载。';
    });
    for (const button of document.querySelectorAll('[data-example]')) {
      button.addEventListener('click', () => {
        input.value = examples[button.dataset.example];
        apply();
      });
    }
    play.addEventListener('click', () => {
      if (timer !== undefined) {
        stop();
        return;
      }
      play.textContent = '暂停';
      scheduleFrame();
    });
    next.addEventListener('click', () => {
      stop();
      advance();
    });
    png?.addEventListener('click', () => savePng(canvas, `${name}-${index + 1}.png`));
    gif.addEventListener('click', () => {
      stop();
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = canvas.width;
      exportCanvas.height = canvas.height;
      const exportCtx = exportCanvas.getContext('2d', { willReadFrequently: true });
      const images = frames.map((frame, frameIndex) => {
        draw(exportCtx, exportCanvas, frame, frameIndex);
        return exportCtx.getImageData(0, 0, canvas.width, canvas.height);
      });
      const { framesIndexed, globalPalette } = quantizeFrames(images, [255, 255, 255]);
      const bytes = encodeGIF89a(canvas.width, canvas.height, framesIndexed, frames.map(frame => frame.delay), globalPalette);
      downloadBlob(new Blob([bytes], { type: 'image/gif' }), `${name}.gif`);
      status.textContent = 'GIF 已生成。';
    });

    input.value = examples.default;
    apply();
    for (const control of form.querySelectorAll('textarea, button')) control.disabled = false;
  }

  window.animationTool = { initAnimationTool, readRows };
})();
