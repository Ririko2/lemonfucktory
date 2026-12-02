(() => {
  const scenarios = {
    progress: [
      '我已经在聊天框门口坐了很久。群里说「快了」的时候我还穿短袖。昨天我把羽绒服也搬过来了，门卫以为我要在这儿过冬。',
      '麻烦给个现在的进度。哪怕写「在等上游」，我都能把椅子搬到上游门口。继续喊「快了」的话，我这把椅子明天就得交物业费。',
    ],
    scope: [
      '收到「就改一个字」。我叫来整个项目，问这个字在哪。设计说在标题，开发说在接口字段，客服已经问那个字改完以后旧订单找谁。',
      '请确认这次改动具体到哪儿为止。我想在那儿插块牌子，写上「本次施工终点」。凌晨如果有别的需求从这里经过，请它去前台重新登记。',
    ],
    version: [
      '我在共享盘找终版。门口站着终版、真终版和终版改二，三位都说自己最后一个来的，只有名为「上一版勿用」的文件带了今天的修改时间。',
      '请给我一个现在可以交出去的文件地址。我想把它设成书签。下次再叫我看「刚刚那个」，我会打开地图，看看刚刚那个究竟在哪个行政区。',
    ],
    meeting: [
      '散会时八个人都点了头。出了门一问，三个人准备干活，两个人准备等通知，一个人已经把下次会议约好了。剩下两个问我们今天什么时候开会。',
      '请在群里留一下定下的事项、负责人和时间。我已经把这三个格子画好了。谁再只发一个「好的」，我就只能把「好的」填进负责人那一栏。',
    ],
    bug: [
      '我对着「它又坏了」坐了半小时。它可能是按钮，可能是网页，也可能是我打开这条消息以后逐渐失去作用的脑子。',
      '请把出错前点了哪几下、看到什么、原本期待什么发过来。能录屏更好。我只想沿着你走过的路走一遍，看看这口井到底在马路的哪一边。',
    ],
    delay: [
      '原来的截止时间已经坐在门口等交付了。签名还在排队，验收拿着号码牌，打包说它马上到。现在门口最守时的是截止时间本人。',
      '我把新的安排写在下面。看完请回一句哪里受影响，我好挨个通知。否则到了明天又得在旧地址贴一张纸，说这次交付已随截止时间搬走。',
    ],
    roster: [
      '群接龙已经传到第三张截图。有人替室友报了名，有人给自己报了两次，还有人只回了「收到」，负责点数的人已经准备给「收到」单办一张工牌。',
      '麻烦按同一个格式报一次。我会按名字核对。头像换了三次的朋友也请写名字，我这里没有开通从小猫照片识别真人的业务。',
    ],
    review: [
      '文档已经从「等审阅」养到了「已读」，目前仍然一口意见都没吃到。我给它喂了两个批注示例，它把示例里的「请删除」当成了自己的遗言。',
      '请直接说能过、要改哪几处，或者这周排不到。我可以按具体意见改。要是又只回一个「看看」，那它和我就只能坐在这儿互相看看。',
    ],
  };

  const examples = {
    progress: ['周五上线的安装包', '回一下目前做到哪一步、哪里卡住了，预计什么时候能给测试包。', '今天 18:00 前'],
    scope: ['首页报名按钮改动', '确认是只改按钮文案，还是也改报名流程。', '开始修改前'],
    version: ['最终交付链接', '请发可提交的文件地址，并标一下版本号。', '提交前半小时'],
    meeting: ['今天的内测安排', '确认开放时间、发包人和反馈收集人。', '今天下班前'],
    bug: ['上传文件失败', '发一下浏览器版本、报错截图和从打开页面到失败的操作。', '下次复现时'],
    delay: ['内测安装包顺延', '发布从周四 17:00 改到周五 10:30。有排期受影响的请在群里说一声。', '周四 16:00 前'],
    roster: ['参加周五内测', '请按「姓名 | 手机系统」接龙，每人一行。', '周四 20:00 前'],
    review: ['发布说明审阅', '请回「可以发布」，或指出要改的段落。', '正式发布前'],
  };

  const form = document.getElementById('report-form');
  function composeEssay() {
    const { scenario, tone, subject, request, due } = form.elements;
    const topic = subject.value.trim();
    const action = request.value.trim();
    const deadline = due.value.trim();
    if (!topic || !action) throw new Error('请填写事项和希望对方做什么。');

    const heading = `【${scenario.selectedOptions[0].textContent}】${topic}`;
    const details = [`请处理：${action}`];
    if (deadline) details.push(`希望回复时间：${deadline}`);
    const paragraphs = tone.value === 'chaotic' ? scenarios[scenario.value] : [];
    return [heading, ...paragraphs, details.join('\n')].join('\n\n');
  }

  const { setResult } = window.initReportTool('小作文', composeEssay);
  document.getElementById('load-example').addEventListener('click', () => {
    const { scenario, subject, request, due } = form.elements;
    const [topic, action, deadline] = examples[scenario.value];
    subject.value = topic;
    request.value = action;
    due.value = deadline;
    setResult('', '已填入场景示例。');
  });
})();
