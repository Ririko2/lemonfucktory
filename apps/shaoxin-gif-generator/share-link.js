(() => {
  const genshin = 'https://ys.mihoyo.com/main/';
  const publicPage = 'https://ririkofucktheburningheartworld.edgeone.dev/apps/shaoxin-gif-generator/share-example.html';
  const maxHashLength = 2000;

  function webAddress(value) {
    if (typeof value !== 'string') throw new Error();
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new Error();
    }
    return url;
  }

  function clickLabel(url) {
    return url.href === genshin ? '点图打开链接' : `点图打开 ${url.host}`;
  }

  function readShare(hash) {
    if (hash.length > maxHashLength) throw new Error();
    const { text, settings, destination = genshin } = JSON.parse(decodeURIComponent(hash.slice(1)));
    const color = /^#[0-9a-f]{6}$/i;
    if (typeof text !== 'string' || !text.trim() || !settings ||
        !['classic', 'flash', 'shake'].includes(settings.mode) ||
        !['solid', 'time', 'static', 'flow'].includes(settings.colorMode) ||
        !Number.isInteger(settings.intervalMs) || settings.intervalMs < 30 || settings.intervalMs > 120 ||
        !Number.isFinite(settings.pulse) || settings.pulse < 1.02 || settings.pulse > 1.12 ||
        ![settings.fillHex, settings.outlineHex, settings.endHex].every(value =>
          typeof value === 'string' && color.test(value)) ||
        typeof settings.tight !== 'boolean') {
      throw new Error();
    }
    return { text, settings, url: webAddress(destination) };
  }

  function createShare(text, settings, url) {
    const page = location.protocol === 'file:' ? new URL(publicPage) : new URL('share-example.html', location.href);
    const destination = url.href === genshin ? undefined : url.href;
    page.hash = encodeURIComponent(JSON.stringify({ text, settings, destination }));
    return page.hash.length <= maxHashLength ? page.href : '';
  }

  window.gifShareLink = { genshin, webAddress, clickLabel, readShare, createShare };
})();
