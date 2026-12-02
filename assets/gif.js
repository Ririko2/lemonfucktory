(() => {
  "use strict";

    function encodeGIF89a(width, height, framesIndexed, delayMs, globalPalette) {
      // globalPalette: Uint8Array(768), index 0 = transparent
      const out = [];
      const pushByte = (b) => out.push(b & 0xff);
      const pushWord = (w) => { out.push(w & 0xff, (w >> 8) & 0xff); };
      const pushStr = (s) => { for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i)); };

      // Header: GIF89a
      pushStr("GIF89a");

      // Logical Screen Descriptor
      pushWord(width);
      pushWord(height);
      pushByte(0xf7); // GCT flag=1, color res=7 (8-bit), sort=0, GCT size=7 (256 colors)
      pushByte(0);    // Background color index = 0 (transparent)
      pushByte(0);    // Pixel aspect ratio

      // Global Color Table (256 * 3 bytes)
      for (let i = 0; i < 768; i++) pushByte(globalPalette[i] || 0);

      // Netscape 2.0 Application Extension (infinite loop)
      pushByte(0x21);
      pushByte(0xff);
      pushByte(11);
      pushStr("NETSCAPE2.0");
      pushByte(3);
      pushByte(1);
      pushWord(0); // loop forever
      pushByte(0);

      for (let f = 0; f < framesIndexed.length; f++) {
        const pixels = framesIndexed[f];
        const frameDelay = Array.isArray(delayMs) ? delayMs[f] : delayMs;
        const delayCs = Math.max(2, Math.round(frameDelay / 10));

        // Graphic Control Extension
        pushByte(0x21);
        pushByte(0xf9);
        pushByte(4);
        // packed: disposal=2 (restore to background/transparent) -> 0b000_010_0_1 = 0x09
        pushByte(0x09);
        pushWord(delayCs);
        pushByte(0); // transparent color index = 0
        pushByte(0);

        // Image Descriptor
        pushByte(0x2c);
        pushWord(0);
        pushWord(0);
        pushWord(width);
        pushWord(height);
        pushByte(0x00); // no local color table, not interlaced

        // LZW Image Data (minCodeSize = 8)
        const minCodeSize = 8;
        pushByte(minCodeSize);
        const lzwBytes = lzwEncode(pixels, minCodeSize);
        let offset = 0;
        while (offset < lzwBytes.length) {
          const chunk = Math.min(255, lzwBytes.length - offset);
          pushByte(chunk);
          for (let i = 0; i < chunk; i++) pushByte(lzwBytes[offset + i]);
          offset += chunk;
        }
        pushByte(0); // Block terminator
      }

      // Trailer
      pushByte(0x3b);
      return new Uint8Array(out);
    }

    function lzwEncode(pixels, minCodeSize) {
      const clearCode = 1 << minCodeSize; // 256
      const eoiCode = clearCode + 1;      // 257
      const bytes = [];
      let bitBuf = 0;
      let bitCount = 0;

      function emit(code, size) {
        bitBuf |= (code << bitCount);
        bitCount += size;
        while (bitCount >= 8) {
          bytes.push(bitBuf & 0xff);
          bitBuf >>>= 8;
          bitCount -= 8;
        }
      }

      let codeSize = minCodeSize + 1; // 9
      let nextCode = eoiCode + 1;     // 258
      let dict = new Map();

      emit(clearCode, codeSize);
      if (pixels.length === 0) {
        emit(eoiCode, codeSize);
        if (bitCount > 0) bytes.push(bitBuf & 0xff);
        return bytes;
      }

      let prefix = pixels[0];
      for (let i = 1; i < pixels.length; i++) {
        const k = pixels[i];
        const key = (prefix << 8) | k;
        const found = dict.get(key);
        if (found !== undefined) {
          prefix = found;
        } else {
          emit(prefix, codeSize);
          if (nextCode < 4096) {
            dict.set(key, nextCode);
            if (nextCode === (1 << codeSize) && codeSize < 12) {
              codeSize++;
            }
            nextCode++;
          } else {
            emit(clearCode, codeSize);
            dict.clear();
            codeSize = minCodeSize + 1;
            nextCode = eoiCode + 1;
          }
          prefix = k;
        }
      }

      emit(prefix, codeSize);
      emit(eoiCode, codeSize);
      if (bitCount > 0) bytes.push(bitBuf & 0xff);
      return bytes;
    }

    // =========================================================================
    // 2. 色彩量化（所有帧共享 255 色调色板 + index 0 透明，边缘干净无抖动噪点）
    // =========================================================================
    function quantizeFrames(rgbaImageDataList, outlineRgb, alphaThreshold = 115) {
      // 将半透明外沿与描边色预混并统计精确颜色直方图（5-bit 量化桶用于中位切分）
      const colorCounts = new Map();
      const processedFrames = [];

      for (const imgData of rgbaImageDataList) {
        const d = imgData.data;
        const n = d.length >>> 2;
        const blended = new Uint8Array(n * 3);
        const opaque = new Uint8Array(n);

        for (let i = 0; i < n; i++) {
          const p = i << 2;
          const a = d[p + 3];
          if (a >= alphaThreshold) {
            opaque[i] = 1;
            const af = a / 255;
            const inv = 1 - af;
            const r = Math.min(255, Math.round(d[p] * af + outlineRgb[0] * inv));
            const g = Math.min(255, Math.round(d[p + 1] * af + outlineRgb[1] * inv));
            const b = Math.min(255, Math.round(d[p + 2] * af + outlineRgb[2] * inv));
            const o = i * 3;
            blended[o] = r;
            blended[o + 1] = g;
            blended[o + 2] = b;
            const key = (r << 16) | (g << 8) | b;
            colorCounts.set(key, (colorCounts.get(key) || 0) + 1);
          }
        }
        processedFrames.push({ blended, opaque, n });
      }

      // 构建最多 255 个实体色（如独立颜色 <= 255 直接无损保留）
      const uniqueColors = [];
      for (const [key, count] of colorCounts.entries()) {
        uniqueColors.push({
          r: (key >> 16) & 255,
          g: (key >> 8) & 255,
          b: key & 255,
          count,
        });
      }

      let paletteColors;
      if (uniqueColors.length <= 255) {
        paletteColors = uniqueColors;
      } else {
        paletteColors = medianCut(uniqueColors, 255);
      }

      const globalPalette = new Uint8Array(768);
      // index 0 留作透明
      for (let i = 0; i < paletteColors.length; i++) {
        const base = (i + 1) * 3;
        globalPalette[base] = paletteColors[i].r;
        globalPalette[base + 1] = paletteColors[i].g;
        globalPalette[base + 2] = paletteColors[i].b;
      }

      // 映射到调色板索引（带缓存，极快）
      const nearestCache = new Map();
      const mapColor = (r, g, b) => {
        const key = (r << 16) | (g << 8) | b;
        const cached = nearestCache.get(key);
        if (cached !== undefined) return cached;
        let bestIdx = 1;
        let bestDist = Infinity;
        for (let i = 0; i < paletteColors.length; i++) {
          const c = paletteColors[i];
          const dr = r - c.r;
          const dg = g - c.g;
          const db = b - c.b;
          const dist = dr * dr + dg * dg + db * db;
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = i + 1;
            if (dist === 0) break;
          }
        }
        nearestCache.set(key, bestIdx);
        return bestIdx;
      };

      const framesIndexed = processedFrames.map(({ blended, opaque, n }) => {
        const idxArr = new Uint8Array(n);
        for (let i = 0; i < n; i++) {
          if (opaque[i]) {
            const o = i * 3;
            idxArr[i] = mapColor(blended[o], blended[o + 1], blended[o + 2]);
          } else {
            idxArr[i] = 0;
          }
        }
        return idxArr;
      });

      return { framesIndexed, globalPalette };
    }

    function medianCut(colors, maxColors) {
      const boxes = [colors];
      while (boxes.length < maxColors) {
        let splitIdx = -1;
        let maxRange = -1;
        let splitAxis = "r";
        for (let i = 0; i < boxes.length; i++) {
          const box = boxes[i];
          if (box.length <= 1) continue;
          let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0;
          for (const c of box) {
            if (c.r < rMin) rMin = c.r; if (c.r > rMax) rMax = c.r;
            if (c.g < gMin) gMin = c.g; if (c.g > gMax) gMax = c.g;
            if (c.b < bMin) bMin = c.b; if (c.b > bMax) bMax = c.b;
          }
          const rr = rMax - rMin, gr = gMax - gMin, br = bMax - bMin;
          const m = Math.max(rr, gr, br);
          if (m > maxRange) {
            maxRange = m;
            splitIdx = i;
            splitAxis = (m === rr) ? "r" : (m === gr ? "g" : "b");
          }
        }
        if (splitIdx === -1 || maxRange === 0) break;
        const box = boxes.splice(splitIdx, 1)[0];
        box.sort((a, b) => a[splitAxis] - b[splitAxis]);
        let total = 0;
        for (const c of box) total += c.count;
        let acc = 0, mid = 1;
        for (let i = 0; i < box.length - 1; i++) {
          acc += box[i].count;
          if (acc >= total / 2) { mid = i + 1; break; }
        }
        boxes.push(box.slice(0, mid), box.slice(mid));
      }
      return boxes.map((box) => {
        let rs = 0, gs = 0, bs = 0, tot = 0;
        for (const c of box) {
          rs += c.r * c.count;
          gs += c.g * c.count;
          bs += c.b * c.count;
          tot += c.count;
        }
        return {
          r: Math.round(rs / tot),
          g: Math.round(gs / tot),
          b: Math.round(bs / tot),
        };
      });
    }

  window.gifCodec = { encodeGIF89a, quantizeFrames };
})();
