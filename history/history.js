(() => {
  const history = document.querySelector('#history');
  const controls = history.querySelector('.history-views');
  const masthead = history.querySelector('.history-masthead');
  const counter = history.querySelector('[data-history-egg-count]');
  const dialog = history.querySelector('.history-dialog');
  const buttons = [...controls.querySelectorAll('[data-history-view]')];
  const sharedEggs = [...history.querySelectorAll('[data-history-egg]')];
  const destinations = {
    genshin: 'https://ys.mihoyo.com/main/',
    senren: 'https://www.yuzu-soft.com/products/senren/',
  };
  const views = {
    vertical: {
      eggs: [
        { date: '2006-08-24', label: '补记', note: '冥王星的申诉已收悉。按流程，需补齐其余八大行星的签名。' },
        { date: '2018-03-30', label: '附件一', link: 'senren' },
        { date: '2020-09-25', label: '查阅签收', note: '学生会长签收人只有一位。抽签抽到的那位正在找代签。' },
        { date: '2024-08-28', label: '返程车票', link: 'genshin' },
      ],
    },
    alternating: {
      eggs: [
        { date: '2018-09-28', label: '核对左右', note: '左边按时间走，右边也按时间走。双方对此没有达成一致。' },
        { date: '2016-09-15', label: '另一侧日历', link: 'genshin' },
        { date: '2019-12-20', label: '对面还有一席', note: '预约表把你排到了另一条时间线。咖啡照常上，杯子留在本线。' },
        { date: '2025-04-25', label: '上一位主角', link: 'senren' },
      ],
    },
    gallery: {
      eggs: [
        { date: '2024-07-26', label: '背面题注', note: '邀请函背面只有一行字。凭本函可到前台领取一张邀请函。' },
        { date: '2018-09-28', label: '邻展展品', link: 'senren' },
        { date: '2022-07-11', label: '原图坐标', link: 'genshin' },
        { date: '2025-09-26', label: '借展记录', note: '借出一张图，归还两张。第二张称自己是第一张的修改稿，拒绝登记。' },
      ],
    },
    newspaper: {
      masthead: ['本站创刊之前已连续出版二十年', '本报登载的事情，大多发生在本报成立之前。'],
      eggs: [
        { date: '2006-08-24', label: '刊登勘误', note: '本报昨日误称太阳系共有九颗行星。经编辑部复核，今天的九字可以继续用于日期。' },
        { date: '2016-07-29', label: '失物招领', link: 'senren' },
        { date: '2020-09-28', label: '看次版', link: 'genshin' },
        { date: '2024-07-26', label: '给本报回信', note: '来信地址填了「其他」。邮递员查完地图，建议本报也把那一栏改成可手填。' },
      ],
    },
    arcade: {
      masthead: ['继续游戏？', '投币槽只接受柠檬。年表从 2006 年开始记分。'],
      eggs: [
        { date: '2016-07-29', label: '领取武器', link: 'senren' },
        { date: '2020-06-13', label: '读取存档', note: '找到 2012 年的存档，一共 0 小时。你的游戏时间全在购物车里。' },
        { date: '2021-07-21', label: '确认过关', link: 'genshin' },
        { date: '2025-10-22', label: '领取代币', note: '你投入了一个柠檬。机器找回半个。另半个已用于支付读取本说明的费用。' },
      ],
    },
    terminal: {
      masthead: ['> read history', '读取完毕。史料全部通过验证，关联本站的结果为 0 条。'],
      eggs: [
        { date: '2006-08-24', label: 'pluto.log', note: '行星数组少了一项，太阳仍正常启动。请勿回退轨道。' },
        { date: '2016-09-15', label: 'open calendar', link: 'genshin' },
        { date: '2022-11-25', label: 'open fallback', link: 'senren' },
        { date: '2024-07-26', label: 'git blame', note: '查询到地址选项由教务处提交。提交说明是「所有地址已录入」，最后一个选项叫「其他」。' },
      ],
    },
  };

  const viewKey = 'lemon-syrup-history-view';
  const eggKey = 'lemon-syrup-history-eggs';
  function readPreference(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  }
  function savePreference(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Preferences still work for the current visit.
    }
  }

  const savedView = readPreference(viewKey);
  const savedEggs = readPreference(eggKey);
  const found = new Set(Array.isArray(savedEggs) ? savedEggs : []);
  let current = Object.hasOwn(views, savedView) ? savedView : 'vertical';
  const sourcesByDate = new Map();
  for (const [index, entry] of history.querySelectorAll('.history-entry').entries()) {
    entry.toggleAttribute('data-history-right', index % 2 === 1);
    sourcesByDate.set(entry.querySelector('time').dateTime, entry.querySelector('.history-sources'));
  }
  const notes = new Map();
  const eggsByView = new Map();

  for (const [style, view] of Object.entries(views)) {
    const eggs = [];
    for (const egg of view.eggs) {
      const sources = sourcesByDate.get(egg.date);
      if (!sources) continue;
      const id = `${style}-${egg.date}`;
      const control = document.createElement(egg.link ? 'a' : 'button');
      control.className = 'history-annotation';
      control.dataset.historyEgg = id;
      control.dataset.styleEgg = style;
      control.textContent = egg.label;
      if (egg.link) {
        control.href = destinations[egg.link];
        control.target = '_blank';
        control.rel = 'noreferrer';
      } else {
        control.type = 'button';
        control.setAttribute('aria-haspopup', 'dialog');
        notes.set(id, egg);
      }
      sources.append(control);
      eggs.push(control);
    }
    eggsByView.set(style, eggs);
  }

  function updateCounter() {
    const eggs = sharedEggs.concat(eggsByView.get(current));
    const discovered = eggs.filter(egg => found.has(egg.dataset.historyEgg)).length;
    counter.textContent = `本样式彩蛋 ${discovered} / ${eggs.length}`;
  }

  function applyView() {
    history.dataset.historyStyle = current;
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.historyView === current));
    }
    for (const [style, eggs] of eggsByView) {
      for (const egg of eggs) egg.hidden = style !== current;
    }
    const headline = views[current].masthead;
    masthead.hidden = !headline;
    if (headline) {
      masthead.querySelector('strong').textContent = headline[0];
      masthead.querySelector('p').textContent = headline[1];
    }
    updateCounter();
  }

  controls.addEventListener('click', event => {
    const button = event.target.closest('[data-history-view]');
    if (!button) return;
    current = button.dataset.historyView;
    savePreference(viewKey, current);
    applyView();
  });

  history.addEventListener('click', event => {
    const control = event.target.closest('[data-history-egg]');
    if (!control) return;
    const id = control.dataset.historyEgg;
    if (!found.has(id)) {
      found.add(id);
      savePreference(eggKey, [...found]);
      updateCounter();
    }
    const egg = notes.get(id);
    if (egg) {
      dialog.querySelector('h3').textContent = egg.label;
      dialog.querySelector('p').textContent = egg.note;
      dialog.showModal();
    }
  });

  applyView();
  controls.hidden = false;
})();
