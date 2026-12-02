(() => {
  const { readRows, initAnimationTool } = window.animationTool;
  const { drawText, roundedBox, wrapText } = window.toolExport;
  const examples = {
    default: '甲 | 这版就定了 | 1000\n撤回 | 甲 | 900\n甲 | 还是用第一版 | 1200\n乙 | 第一版是上周删的那版吗 | 1550\n撤回 | 甲 | 1600',
    alternate: '同事 | 今天能早点走吗 | 1000\n我 | 马上，剩最后一处 | 1100\n撤回 | 我 | 750\n我 | 前面几句也需要重写 | 1400',
  };

  function read(script) {
    let messages = [];
    return readRows(script, (name, text, index) => {
      if (name === '撤回') {
        const position = messages.findLastIndex(message => message.name === text && !message.withdrawn);
        if (position < 0) throw new Error(`第 ${index + 1} 行找不到「${text}」可撤回的消息。`);
        messages = messages.map((message, i) => i === position ? { ...message, withdrawn: true } : message);
        return { messages: messages.slice(-4), label: `${text} 撤回了一条消息` };
      }
      if (Array.from(name).length > 12) throw new Error(`第 ${index + 1} 行的人物名最多 12 个字。`);
      messages = [...messages, { name, text, withdrawn: false }];
      return { messages: messages.slice(-4), label: `${name}：${text}` };
    });
  }

  function draw(ctx, canvas, frame) {
    ctx.fillStyle = '#252235';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawText(ctx, '消息记录', 24, 39, 22, '#fff1d3');
    let y = 57;
    for (const message of frame.messages) {
      if (message.withdrawn) {
        roundedBox(ctx, 24, y, 432, 37, 7, '#362f45');
        drawText(ctx, `${message.name} 撤回了一条消息`, 38, y + 24, 16, '#dfc7e6', 500);
        y += 47;
        continue;
      }
      drawText(ctx, message.name, 24, y + 15, 14, '#ffe092', 600);
      const lines = wrapText(ctx, message.text, 395, 2, 17, 500);
      const height = 16 + lines.length * 20;
      roundedBox(ctx, 24, y + 20, 432, height, 8, '#fff3d8');
      lines.forEach((line, index) => drawText(ctx, line, 38, y + 43 + index * 20, 17, '#30253d', 500));
      y += height + 25;
    }
  }

  initAnimationTool({ read, draw, name: '撤回消息短剧', examples });
})();
