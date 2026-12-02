(() => {
  const { readRows, initAnimationTool } = window.animationTool;
  const { drawText, roundedBox, wrapText } = window.toolExport;
  const examples = {
    default: '正在打包 | 72 | 900\n马上就好 | 99 | 1600\n正在重新计算 | 3 | 950\n恢复到离成功还差一点 | 98 | 1300',
    alternate: '正在提交 | 97 | 900\n服务器说再想想 | 0 | 1500\n正在重新提交 | 99 | 1250\n失败得很完整 | 100 | 1800',
  };

  function read(script) {
    const frames = readRows(script, (stage, input, row) => {
      const progress = Number(input.replace(/%$/, ''));
      if (!/^\d{1,3}%?$/.test(input) || progress < 0 || progress > 100) {
        throw new Error(`第 ${row + 1} 行的进度须为 0 到 100 的整数。`);
      }
      return { stage, progress, label: `${stage} · ${progress}%` };
    });
    return frames.map((frame, index) => ({
      ...frame,
      rollback: index > 0 && frame.progress < frames[index - 1].progress,
    }));
  }

  function draw(ctx, canvas, frame) {
    ctx.fillStyle = '#211c2e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    roundedBox(ctx, 20, 20, 440, 232, 17, '#322a40');
    drawText(ctx, '任务进度', 43, 57, 17, '#f9d784', 600);
    drawText(ctx, `${frame.progress}%`, 41, 120, 54, frame.rollback ? '#ff9abb' : '#fff2d1');
    roundedBox(ctx, 43, 147, 394, 17, 8, '#4e425b');
    if (frame.progress > 0) {
      roundedBox(ctx, 43, 147, 394 * frame.progress / 100, 17, 8, frame.rollback ? '#ff83a8' : '#f6d37e');
    }
    const lines = wrapText(ctx, frame.stage, 394, 2, 18, 700);
    lines.forEach((line, index) => drawText(ctx, line, 43, 199 + index * 24, 18, '#f4e9fb'));
  }

  initAnimationTool({ read, draw, name: '进度条回退', examples });
})();
