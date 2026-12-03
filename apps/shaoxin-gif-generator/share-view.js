(() => {
  const sticker = document.getElementById('sticker-link');
  const image = sticker.querySelector('img');
  const stillImage = sticker.querySelector('source');
  const hint = sticker.querySelector('span');
  const save = document.getElementById('sticker-download');
  const message = document.getElementById('share-message');
  const sampleSource = image.getAttribute('src');
  const sampleStill = stillImage.getAttribute('srcset');
  const sampleName = image.alt;
  const { genshin, clickLabel, readShare } = window.gifShareLink;
  let generatedUrl;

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
      return;
    }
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
