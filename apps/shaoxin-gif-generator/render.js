(() => {
  "use strict";

  const { encodeGIF89a, quantizeFrames } = window.gifCodec;

  const FONT_FAMILY = '"Noto Sans CJK SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", "Heiti SC", "WenQuanYi Zen Hei", sans-serif';

  function hexToRgb(hex) {
    const s = hex.replace("#", "").trim();
    return [
      parseInt(s.slice(0, 2), 16),
      parseInt(s.slice(2, 4), 16),
      parseInt(s.slice(4, 6), 16),
    ];
  }

  function autoWrapText(raw, maxCols = 4) {
    const s = raw.replace(/\\n/g, "\n").trim();
    if (s.includes("\n")) {
      return s.split("\n").map((x) => x.trim()).filter(Boolean);
    }
    const chars = Array.from(s);
    if (chars.length <= maxCols) return [s];
    const n = chars.length;
    if (n <= 8) {
      const mid = Math.ceil(n / 2);
      return [chars.slice(0, mid).join(""), chars.slice(mid).join("")];
    }
    const rows = Math.ceil(n / (n <= 12 ? 3 : Math.ceil(n / 5)));
    const perLine = Math.ceil(n / rows);
    const out = [];
    for (let i = 0; i < n; i += perLine) out.push(chars.slice(i, i + perLine).join(""));
    return out;
  }

  function measureLineWidth(ctx, line, fontSize, letterSpacingRatio) {
    const chars = Array.from(line);
    if (chars.length === 0) return 0;
    const gap = fontSize * letterSpacingRatio;
    let total = 0;
    for (let i = 0; i < chars.length; i++) {
      total += ctx.measureText(chars[i]).width;
      if (i < chars.length - 1) total += gap;
    }
    return total;
  }

  function fitFontSize(ctx, lines, targetW, targetH, letterSpacingRatio, canvasSize) {
    const maxLen = Math.max(...lines.map((l) => Array.from(l).length));
    let hi = targetH;
    if (lines.length === 1 && maxLen === 1) hi = Math.floor(canvasSize * 0.44);
    else if (lines.length === 1 && maxLen === 2) hi = Math.floor(canvasSize * 0.34);
    else if (lines.length === 2) hi = Math.floor(canvasSize * 0.25);
    else if (lines.length >= 3) hi = Math.floor(canvasSize * 0.19);

    let lo = 12, best = lo;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      ctx.font = `700 ${mid}px ${FONT_FAMILY}`;
      let maxW = 0;
      for (const l of lines) maxW = Math.max(maxW, measureLineWidth(ctx, l, mid, letterSpacingRatio));
      const totalH = lines.length * mid + (lines.length - 1) * mid * 0.16;
      if (maxW <= targetW && totalH <= targetH) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best;
  }

  function drawCharsPass(ctx, lines, fontSize, centerX, centerY, letterSpacingRatio, drawFn) {
    ctx.font = `700 ${fontSize}px ${FONT_FAMILY}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const lineStep = fontSize * 1.16;
    const totalH = (lines.length - 1) * lineStep;
    const startY = centerY - totalH / 2;
    const gap = fontSize * letterSpacingRatio;

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const chars = Array.from(line);
      const lw = measureLineWidth(ctx, line, fontSize, letterSpacingRatio);
      let x = centerX - lw / 2;
      const y = startY + li * lineStep;
      for (let ci = 0; ci < chars.length; ci++) {
        drawFn(chars[ci], x, y);
        x += ctx.measureText(chars[ci]).width + gap;
      }
    }
  }

  const spatialStops = [[0, '#75aff3'], [0.37, '#ae88e9'], [0.70, '#ea92bd'], [1, '#edbc70']];

  function spatialFill(ctx, left, right, phase) {
    const width = Math.max(1, right - left);
    if (phase === null) {
      const gradient = ctx.createLinearGradient(left, 0, left + width, 0);
      for (const [position, color] of spatialStops) gradient.addColorStop(position, color);
      return gradient;
    }

    // 镜像色带连续两次，移动一个完整周期后自然回到首帧。
    const start = left - phase * width * 2;
    const gradient = ctx.createLinearGradient(start, 0, start + width * 4, 0);
    for (const [position, color] of spatialStops) {
      gradient.addColorStop(position / 4, color);
      gradient.addColorStop((2 - position) / 4, color);
      gradient.addColorStop((2 + position) / 4, color);
      gradient.addColorStop((4 - position) / 4, color);
    }
    return gradient;
  }

  function renderFrameCanvas(opts) {
    const {
      lines, baseFontSize, size, fill, outlineHex, colorMode, phase,
      scale, boldSwell, jitterX, jitterY,
      outlinePx, shadowDx, shadowDy, letterSpacingRatio, ss = 3,
    } = opts;

    const W = size * ss;
    const H = size * ss;
    const hiCanvas = document.createElement("canvas");
    hiCanvas.width = W;
    hiCanvas.height = H;
    const ctx = hiCanvas.getContext("2d");

    const fs = baseFontSize * scale * ss;
    const cx = W / 2 + jitterX * ss;
    const cy = H / 2 + jitterY * ss;
    const sDx = shadowDx * ss;
    const sDy = shadowDy * ss;
    const swellW = boldSwell * 2 * ss;
    const whiteW = (outlinePx + boldSwell) * 2 * ss;

    let fillStyle = fill;
    if (colorMode === 'static' || colorMode === 'flow') {
      let left = cx, right = cx;
      drawCharsPass(ctx, lines, fs, cx, cy, letterSpacingRatio, (ch, x) => {
        const {actualBoundingBoxLeft, actualBoundingBoxRight} = ctx.measureText(ch);
        left = Math.min(left, x - actualBoundingBoxLeft);
        right = Math.max(right, x + actualBoundingBoxRight);
      });
      fillStyle = spatialFill(ctx, left, right, colorMode === 'flow' ? phase : null);
    }

    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // 1) 最外层纯白实心描边（同时包裹主字与投影区域）
    ctx.strokeStyle = outlineHex;
    ctx.fillStyle = outlineHex;
    ctx.lineWidth = whiteW;
    drawCharsPass(ctx, lines, fs, cx, cy, letterSpacingRatio, (ch, x, y) => {
      ctx.strokeText(ch, x, y);
      ctx.fillText(ch, x, y);
      ctx.strokeText(ch, x + sDx, y + sDy);
      ctx.fillText(ch, x + sDx, y + sDy);
    });

    // 2) 中层：右下极细半透明暗黑投影（原版压边立体质感）
    ctx.save();
    ctx.fillStyle = "rgba(20, 0, 0, 0.62)";
    ctx.strokeStyle = "rgba(20, 0, 0, 0.62)";
    ctx.lineWidth = swellW;
    ctx.filter = `blur(${(0.28 * ss).toFixed(2)}px)`;
    drawCharsPass(ctx, lines, fs, cx + sDx, cy + sDy, letterSpacingRatio, (ch, x, y) => {
      if (swellW > 0.1) ctx.strokeText(ch, x, y);
      ctx.fillText(ch, x, y);
    });
    ctx.restore();

    // 3) 顶层：文字填色
    ctx.fillStyle = fillStyle;
    ctx.strokeStyle = fillStyle;
    ctx.lineWidth = swellW;
    drawCharsPass(ctx, lines, fs, cx, cy, letterSpacingRatio, (ch, x, y) => {
      if (swellW > 0.1) ctx.strokeText(ch, x, y);
      ctx.fillText(ch, x, y);
    });

    // 下采样至目标尺寸（保持边缘清晰平滑）
    const outCanvas = document.createElement("canvas");
    outCanvas.width = size;
    outCanvas.height = size;
    const octx = outCanvas.getContext("2d");
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = "high";
    octx.drawImage(hiCanvas, 0, 0, size, size);
    return outCanvas;
  }

  function generateOneGif(text, cfg) {
    const size = 240;
    const lines = autoWrapText(text, 4);
    const letterSpacingRatio = 0.045;

    const probe = document.createElement("canvas").getContext("2d");
    const baseFontSize = fitFontSize(
      probe, lines, Math.floor(size * 0.88), Math.floor(size * 0.78), letterSpacingRatio, size
    );

    const fillRgb = hexToRgb(cfg.fillHex);
    const outlineRgb = hexToRgb(cfg.outlineHex);
    const brightHex = fillRgb[0] > 180 ? "#ff4400" : "#ffe600";

    let specs;
    if (cfg.mode === "classic") {
      specs = [
        { scale: 1.0, swell: 0.0, jx: 0, jy: 0, fill: cfg.fillHex },
        { scale: cfg.pulse, swell: 0.45, jx: 0, jy: 0, fill: cfg.fillHex },
      ];
    } else if (cfg.mode === "flash") {
      specs = [
        { scale: 1.0, swell: 0.0, jx: 0, jy: 0, fill: cfg.fillHex },
        { scale: cfg.pulse + 0.015, swell: 0.55, jx: 0, jy: 0, fill: brightHex },
      ];
    } else {
      const j = 2.2;
      specs = [
        { scale: 1.0, swell: 0.0, jx: -j, jy: -j * 0.5, fill: cfg.fillHex },
        { scale: cfg.pulse + 0.01, swell: 0.45, jx: j, jy: j * 0.5, fill: cfg.fillHex },
        { scale: 1.0, swell: 0.0, jx: j * 0.8, jy: -j * 0.6, fill: cfg.fillHex },
        { scale: cfg.pulse + 0.01, swell: 0.45, jx: -j * 0.8, jy: j * 0.6, fill: cfg.fillHex },
      ];
    }

    const endRgb = hexToRgb(cfg.endHex);
    const frameCount = cfg.colorMode === 'flow'
      ? specs.length * Math.max(4, Math.round(1200 / cfg.intervalMs / specs.length))
      : cfg.colorMode === 'time' ? 8 : specs.length;
    const canvases = Array.from({length: frameCount}, (_, index) => {
      const sp = specs[index % specs.length];
      const phase = index / frameCount;
      let fill = sp.fill;
      if (cfg.colorMode === 'time') {
        const amount = (1 - Math.cos(phase * Math.PI * 2)) / 2;
        const channels = fillRgb.map((value, channel) => Math.round(value + (endRgb[channel] - value) * amount));
        fill = `rgb(${channels.join(', ')})`;
      }
      return renderFrameCanvas({
        lines,
        baseFontSize,
        size,
        fill,
        outlineHex: cfg.outlineHex,
        colorMode: cfg.colorMode,
        phase,
        outlinePx: 2.5,
        shadowDx: 1.0,
        shadowDy: 1.15,
        letterSpacingRatio,
        scale: sp.scale,
        boldSwell: sp.swell,
        jitterX: sp.jx,
        jitterY: sp.jy,
      });
    });

    let outW = size, outH = size, cropY0 = 0;
    if (cfg.tight) {
      let minY = size, maxY = 0;
      for (const cv of canvases) {
        const d = cv.getContext("2d").getImageData(0, 0, size, size).data;
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            if (d[(y * size + x) * 4 + 3] >= 32) {
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
              break;
            }
          }
        }
      }
      if (maxY >= minY) {
        const pad = 12;
        cropY0 = Math.max(0, minY - pad);
        const cropY1 = Math.min(size, maxY + pad + 1);
        outH = cropY1 - cropY0;
      }
    }

    const imageDatas = canvases.map((cv) =>
      cv.getContext("2d").getImageData(0, cropY0, outW, outH)
    );
    const { framesIndexed, globalPalette } = quantizeFrames(imageDatas, outlineRgb, 115);
    const gifBytes = encodeGIF89a(outW, outH, framesIndexed, cfg.intervalMs, globalPalette);
    const blob = new Blob([gifBytes], { type: "image/gif" });
    return { blob, sizeKB: (gifBytes.length / 1024).toFixed(1), width: outW, height: outH };
  }

  function safeFilename(text) {
    return text.replace(/\\n/g, "_").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 40) || "shaoxin";
  }

  function gifFilename(text, cfg) {
    const suffix = [cfg.mode === 'classic' ? '' : cfg.mode, cfg.colorMode === 'solid' ? '' : cfg.colorMode]
      .filter(Boolean).map(value => `_${value}`).join('');
    return `${safeFilename(text)}${suffix}.gif`;
  }

  window.gifRender = { generateOneGif, gifFilename, spatialStops };
})();
