(() => {
  const sticker = document.getElementById('sticker-link');
  const image = sticker.querySelector('img');
  const stillImage = sticker.querySelector('source');
  const hint = sticker.querySelector('span');
  const save = document.getElementById('sticker-download');
  const message = document.getElementById('share-message');
  const eggs = document.getElementById('sticker-eggs');
  const eggLinks = [...document.querySelectorAll('[data-egg]')];
  const progress = document.querySelector('#egg-progress summary');
  const eggCount = document.getElementById('egg-count');
  const sampleSource = image.getAttribute('src');
  const sampleStill = stillImage.getAttribute('srcset');
  const sampleName = image.alt;
  const { genshin, clickLabel, readShare } = window.gifShareLink;
  const progressKey = 'shaoxin-sticker-egg-progress';
  const found = new Set();
  let generatedUrl;

  try {
    const saved = JSON.parse(sessionStorage.getItem(progressKey));
    if (Array.isArray(saved)) {
      for (const { id } of eggLinks) {
        if (saved.includes(id)) found.add(id);
      }
    }
  } catch {
    // The current page can still keep score when storage is unavailable.
  }

  function renderProgress() {
    const genshinCount = eggLinks.filter(link => link.dataset.egg === 'genshin' && found.has(link.id)).length;
    const complete = found.size === eggLinks.length ? '已找齐。' : '';
    progress.textContent = found.size ? `彩蛋 ${found.size} 个` : '查找彩蛋';
    eggCount.textContent = found.size
      ? `《原神》${genshinCount} 个，《千恋＊万花》${found.size - genshinCount} 个。${complete}`
      : '';
  }

  for (const link of eggLinks) {
    link.addEventListener('click', () => {
      if (eggs.hidden || found.has(link.id)) return;
      found.add(link.id);
      renderProgress();
      try {
        sessionStorage.setItem(progressKey, JSON.stringify([...found]));
      } catch {
        // The current page already has the updated score.
      }
    });
  }

  function showSticker(source, title, filename, target, stillSource) {
    stillImage.srcset = stillSource || '';
    image.src = source;
    image.alt = title;
    sticker.href = target.href;
    hint.textContent = clickLabel(target);
    sticker.hidden = false;
    save.href = source;
    save.download = filename;
    save.hidden = false;
    message.textContent = '';
  }

  function renderShare() {
    if (generatedUrl) {
      URL.revokeObjectURL(generatedUrl);
      generatedUrl = undefined;
    }
    if (!location.hash) {
      showSticker(sampleSource, sampleName, `${sampleName}.gif`, new URL(genshin), sampleStill);
      eggs.hidden = false;
      sticker.target = '_blank';
      renderProgress();
      return;
    }
    eggs.hidden = true;
    sticker.removeAttribute('target');
    try {
      const { text, settings, url } = readShare(location.hash);
      const { generateOneGif, gifFilename } = window.gifRender;
      generatedUrl = URL.createObjectURL(generateOneGif(text, settings).blob);
      showSticker(generatedUrl, text, gifFilename(text, settings), url);
    } catch {
      sticker.hidden = true;
      sticker.removeAttribute('href');
      save.hidden = true;
      save.removeAttribute('href');
      message.textContent = '分享网址无效。';
    }
  }

  window.addEventListener('hashchange', renderShare);
  renderShare();
})();
