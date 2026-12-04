(() => {
  const maxImage = 5 * 1024 * 1024;
  const maxImages = 32 * 1024 * 1024;
  const maxBackup = 96 * 1024 * 1024;
  const normalizeText = text => text.replace(/[\uD800-\uDFFF]/gu, '\uFFFD');

  async function readImage(blob, name) {
    if (!blob.size || blob.size > maxImage) throw new Error('图片须小于或等于 5 MiB。');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const starts = (...header) => header.every((byte, index) => bytes[index] === byte);
    const text = (start, end) => String.fromCharCode(...bytes.subarray(start, end));
    let mime;
    if (starts(137, 80, 78, 71, 13, 10, 26, 10)) mime = 'image/png';
    else if (starts(255, 216, 255)) mime = 'image/jpeg';
    else if (['GIF87a', 'GIF89a'].includes(text(0, 6))) mime = 'image/gif';
    else if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') mime = 'image/webp';
    if (!mime) throw new Error('请选择有效的 PNG、JPG、WebP 或 GIF 图片。');
    const safeBlob = new Blob([bytes], {type: mime});
    const preview = new Image();
    const url = URL.createObjectURL(safeBlob);
    try {
      preview.src = url;
      await preview.decode();
      if (preview.naturalWidth * preview.naturalHeight > 25000000) {
        throw new Error('图片像素超过 2500 万，请缩小后再添加。');
      }
    } catch (error) {
      if (error.name === 'EncodingError') throw new Error('无法读取图片，请检查文件是否损坏。');
      throw error;
    } finally {
      URL.revokeObjectURL(url);
    }
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return {
      name: normalizeText((name.split(/[\\/]/).pop() || '图片').slice(0, 180)),
      mime, blob: safeBlob,
      hash: Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join(''),
    };
  }

  async function unpackImage(image) {
    if (!image || typeof image.name !== 'string' || !image.name || image.name.length > 180
      || typeof image.data !== 'string' || !image.data || image.data.length > 4 * Math.ceil(maxImage / 3)) {
      throw new Error('图片数据无效。');
    }
    const bytes = Uint8Array.from(atob(image.data), char => char.charCodeAt(0));
    const decoded = await readImage(new Blob([bytes]), image.name);
    if (image.mime !== decoded.mime) throw new Error('图片格式与数据不一致。');
    return decoded;
  }

  function packImage({name, mime, blob}) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({name, mime, data: reader.result.split(',')[1]});
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function exportArchive(entries) {
    const materials = [];
    for (const {id, body, notes, image, collection = 'unclassified'} of entries) {
      materials.push({id, body: normalizeText(body), notes: normalizeText(notes),
        collection,
        ...(image ? {image: await packImage(image)} : {})});
    }
    return JSON.stringify({version: 2, materials}, null, 2);
  }

  function checkImageTotal(entries) {
    const size = entries.reduce((sum, entry) => sum + (entry.image?.blob.size ?? 0), 0);
    if (size > maxImages) throw new Error('素材库原图合计最多 32 MiB。请整理图片后再试。');
  }

  function exportMarkdown(entries, collectionNames) {
    const literal = text => text.replace(/\r\n?/g, '\n').split('\n').map(line => '    ' + line).join('\n');
    const sections = entries.map(({id, body, notes, image, collection = 'unclassified'}) => [
      '## 素材 #' + id, '', '所属子库：' + collectionNames.get(collection), '',
      '本体', '', literal(image ? image.name : body), '',
      '说明', '', literal(notes || '未填写'),
    ].join('\n'));
    return ['# 逆天素材库', '', '图片条目列出文件名和说明，原图随 JSON 备份保存。', '', sections.join('\n\n'), ''].join('\n');
  }

  window.materialMedia = {checkImageTotal, exportArchive, exportMarkdown, maxBackup, normalizeText, readImage, unpackImage};
})();
