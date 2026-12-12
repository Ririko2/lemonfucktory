import {emptyProgress, grade, mergeProgress, questionAlias, restoreResponse, summarize, validateBank} from './core.mjs?v=4';
import {loadBanks, loadFileHandle, storeBanks, storeFileHandle} from './storage.mjs';
import {connectCloud} from './cloud.mjs?v=8';

const $ = id => document.getElementById(id);
const RECORD_KEY = 'lemon-quiz-progress-v1';
const OWNER_RECORD_KEY = 'lemon-quiz-owner-progress-v1';
const VIEW_KEY = 'lemon-quiz-view-v1';
const GUEST_VIEW_KEY = 'lemon-quiz-guest-view-v1';
const OWNER_VIEW_KEY = 'lemon-quiz-owner-view-v1';
const LIMIT = 12 * 1024 * 1024;
const types = {single: '单选', multiple: '多选', boolean: '判断', recall: '背诵'};
const banks = new Map();
const accountBanks = new Map();
const reactions = {
  ready: ['ena', '阳见惠凪', '看清题目，再选。'],
  correct: ['ririko', '二见原莉莉子', '答对了。看看这题考的是哪一点。'],
  wrong: ['anju', '隐杏珠', '这题记进错题了。先看看漏在哪儿。'],
  reveal: ['ena', '阳见惠凪', '对照参考答案，看看你记住了多少。'],
  solution: ['ena', '阳见惠凪', '对照步骤，看看是从哪一步算出来的。'],
  finish: ['ena', '阳见惠凪', '这轮到这里。要不要回头看一眼错题？'],
  empty: ['ena', '阳见惠凪', '这个范围里暂时没有题。']
};
const avatarBase = '../../assets/lllj/comment-avatar-';
let progress = emptyProgress();
let savedView = {};
let bank;
let stats = new Map();
let queue = [];
let index = 0;
let responses = new Map();
let revealed = false;
let busy = false;
let done = false;
let handle;
let connected = false;
let syncRequested = false;
let syncInFlight;
let configuringFile = false;
let account = null;
let accountAccess;
let cloud;
let cloudTimer;
let cloudSync;
let cloudController;
let bankController;
let registrationController;
let accountBusy = false;
let restoringAccount = false;
let accountBanksReady = false;
let accountProgressReady = false;
const fileOptions = [{description: '刷题记录 JSON', accept: {'application/json': ['.json']}}];
const accessLabels = {
  pending: '注册申请待审批。通过后可使用账号题库。',
  rejected: '注册申请未通过。',
  unavailable: '该账号没有共享题库权限。'
};

function setStatus(message) {
  $('file-status').textContent = message;
}

function withLock(name, operation) {
  return navigator.locks ? navigator.locks.request(name, operation) : operation();
}

function recordKey() {
  if (!account) return RECORD_KEY;
  return account.role === 'owner' ? OWNER_RECORD_KEY : 'lemon-quiz-progress-v1-' + memberStorageId();
}

function viewKey() {
  if (!account) return GUEST_VIEW_KEY;
  return account.role === 'owner' ? OWNER_VIEW_KEY : 'lemon-quiz-view-v1-' + memberStorageId();
}

function memberStorageId() {
  return account.username === 'tsukimi' ? account.username : account.id;
}

function readProgress(key = recordKey()) {
  const raw = localStorage.getItem(key);
  return raw ? mergeProgress(JSON.parse(raw)) : emptyProgress();
}

async function saveProgress(incoming, key = recordKey()) {
  return withLock(key, () => {
    try {
      const current = key === recordKey();
      const stored = readProgress(key);
      const updated = mergeProgress(current ? progress : stored, stored, incoming);
      const serialized = JSON.stringify(updated);
      if (localStorage.getItem(key) !== serialized) localStorage.setItem(key, serialized);
      if (current) {
        progress = updated;
        updateStats();
      }
      return updated;
    } catch (error) {
      setStatus('浏览器未能保存这次更新。' + (error.message || '请检查存储权限。'));
      throw error;
    }
  });
}

function readView(key) {
  try {
    const view = JSON.parse(localStorage.getItem(key));
    if (view && typeof view === 'object' && !Array.isArray(view)) return view;
  } catch { /* Use the default view if preferences are unreadable. */ }
  return null;
}

function saveView() {
  if (!bank) return;
  restoringAccount = false;
  const question = queue[index];
  const previous = savedView.banks?.[bank.id] ?? {};
  const key = viewKey();
  savedView = {
    selectedBank: bank.id,
    banks: {...savedView.banks, ...readView(key)?.banks, [bank.id]: {
      edition: $('edition').value, chapter: $('chapter').value, topic: $('topic').value,
      scope: $('scope').value, question: question?.id ?? previous.question,
      response: question ? responses.get(question.id) : previous.response
    }}
  };
  try { localStorage.setItem(key, JSON.stringify(savedView)); }
  catch { /* A failed view preference does not affect the answer record. */ }
}

function addEvent(kind, value, question) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  const latest = progress.events.at(-1)?.[1] ?? 0;
  return saveProgress({...emptyProgress(), events: [[id, Math.max(Date.now(), latest + 1), bank.id, question.id, kind, value]]});
}

function fillSelect(select, values, first = '全部', selected = '') {
  select.replaceChildren();
  if (first !== null) select.add(new Option(first, ''));
  for (const item of values) {
    const [value, label] = Array.isArray(item) ? item : [item, item];
    select.add(new Option(label, value));
  }
  if ([...select.options].some(item => item.value === selected)) select.value = selected;
  select.disabled = select.options.length <= 1 && first !== null;
}

function bankById(id) {
  const local = banks.get(id);
  const remote = accountBanks.get(id);
  return remote && (!local || remote.revision > local.revision) ? remote : local;
}

function showBanks(selected, view) {
  const ids = new Set([...banks.keys(), ...accountBanks.keys()]);
  fillSelect($('bank'), [...ids].map(id => [id, bankById(id).title]), null, selected);
  $('bank').disabled = !ids.size;
  if (view || bank !== bankById($('bank').value) || !bank) {
    selectBank($('bank').value, {view, persist: false});
  }
}

function selectBank(id, {view = savedView.banks?.[id] ?? {}, persist = true} = {}) {
  bank = bankById(id);
  if (!bank) {
    queue = [];
    responses = new Map();
    index = 0;
    revealed = false;
    done = false;
    $('stats').textContent = '';
    $('shuffle').disabled = true;
    renderQuestion();
    $('question-title').textContent = '请选择题库文件';
    return;
  }
  fillSelect($('edition'), new Set(bank.questions.flatMap(question => question.editions ?? [])), '全部', view.edition);
  updateChapters(view.chapter, view.topic);
  $('scope').value = [...$('scope').options].some(item => item.value === view.scope) ? view.scope : 'all';
  updateStats();
  const alias = questionAlias(bank.questionAliases, view.question);
  const resume = alias?.question ?? view.question;
  const question = bank.questions.find(item => item.id === resume);
  buildQueue({resume, response: restoreResponse(question, view.response, alias), persist});
}

function editionQuestions() {
  const edition = $('edition').value;
  return bank.questions.filter(question => !edition || question.editions?.includes(edition));
}

function questionChapter(question) {
  const edition = $('edition').value;
  const chapters = question.chaptersByEdition;
  return chapters && Object.hasOwn(chapters, edition) ? chapters[edition] : question.chapter;
}

function updateChapters(chapter = '', topic = '') {
  fillSelect($('chapter'), new Set(editionQuestions().map(questionChapter)), '全部', chapter);
  updateTopics(topic);
}

function updateTopics(topic = '') {
  const chapter = $('chapter').value;
  const available = editionQuestions().filter(question => !chapter || questionChapter(question) === chapter);
  fillSelect($('topic'), new Set(available.map(question => question.topic)), '全部', topic);
}

function matchesScope(question, scope) {
  const entry = stats.get(question.id);
  switch (scope) {
    case 'unanswered': return !entry?.attempts && !entry?.viewed;
    case 'wrong': return entry?.lastCorrect === false;
    case 'star': return entry?.star === true;
    case 'due': return entry?.due != null && entry.due <= Date.now();
    case 'solutions': return question.solutionOnly === true;
    default: return true;
  }
}

function buildQueue({random = false, resume, response, persist = true} = {}) {
  const chapter = $('chapter').value;
  const topic = $('topic').value;
  const scope = $('scope').value;
  queue = editionQuestions().filter(question =>
    (!chapter || chapter === questionChapter(question)) && (!topic || topic === question.topic) &&
    (matchesScope(question, scope) || (response && question.id === resume)));
  if (random) {
    for (let cursor = queue.length - 1; cursor > 0; cursor--) {
      const other = Math.floor(Math.random() * (cursor + 1));
      [queue[cursor], queue[other]] = [queue[other], queue[cursor]];
    }
  }
  index = Math.max(0, queue.findIndex(question => question.id === resume));
  responses = new Map();
  if (response && queue[index]?.id === resume) responses.set(resume, response);
  revealed = false;
  done = false;
  $('shuffle').disabled = queue.length < 2;
  renderQuestion();
  if (persist) saveView();
}

function updateStats() {
  if (!bank) return;
  stats = summarize(progress, bank);
  const active = bank.questions.map(question => stats.get(question.id)).filter(Boolean);
  const tried = active.filter(entry => entry.attempts).length;
  const viewed = active.filter(entry => entry.viewed && !entry.attempts).length;
  const wrong = active.filter(entry => entry.lastCorrect === false).length;
  const stars = active.filter(entry => entry.star).length;
  const due = active.filter(entry => entry.due != null && entry.due <= Date.now()).length;
  const attempts = active.reduce((total, entry) => total + entry.attempts, 0);
  const correct = active.reduce((total, entry) => total + entry.correct, 0);
  $('stats').textContent = '已做 ' + tried + ' · 未做 ' + (bank.questions.length - tried - viewed) +
    (viewed ? ' · 已看解析 ' + viewed : '') + ' · 错题 ' + wrong + ' · 星标 ' + stars +
    ' · 到期 ' + due + (attempts ? ' · 历史正确率 ' + Math.round(100 * correct / attempts) + '%' : '');
  updateStar();
  updateQuestionProgress();
}

function updateStar() {
  const starred = stats.get(queue[index]?.id)?.star === true;
  $('star').setAttribute('aria-pressed', String(starred));
  $('star').textContent = starred ? '★ 已星标' : '☆ 星标';
}

function updateQuestionProgress() {
  const entry = stats.get(queue[index]?.id);
  $('question-progress').textContent = !queue[index] || done ? '' :
    entry?.attempts ? ' · 已做过' : entry?.viewed ? ' · 已看解析' : ' · 未做';
}

function react(state) {
  const [avatar, name, text] = reactions[state];
  $('companion').dataset.state = state;
  const source = avatarBase + avatar + '.webp';
  if ($('character').getAttribute('src') !== source) $('character').src = source;
  $('character-name').textContent = name;
  $('reaction').textContent = text;
}

function renderQuestion(moveFocus = false) {
  const question = queue[index];
  const showing = Boolean(question && !done);
  $('feedback').hidden = true;
  $('question-image').hidden = true;
  $('answer-form').hidden = true;
  $('recall-actions').hidden = true;
  $('star').hidden = !showing;
  $('question-nav').hidden = !queue.length;
  $('start-unanswered').hidden = $('scope').value === 'unanswered';
  $('position').textContent = showing ? '第 ' + (index + 1) + ' / ' + queue.length + ' 题' : '';
  updateQuestionProgress();
  $('question-context').textContent = showing ? (question.solutionOnly ? '大题与计算' : types[question.type]) +
    ' · ' + questionChapter(question) + ' · ' + question.topic : '';
  $('previous').disabled = !done && index === 0;
  $('next').textContent = done ? '重新筛选' : index === queue.length - 1 ? '结束本轮' : '下一题';
  if (!showing) {
    const answers = [...responses.values()];
    $('question-title').textContent = done
      ? '本轮已答 ' + answers.length + ' 题，答对 ' + answers.filter(response => response.correct).length + ' 题'
      : '当前范围没有题目';
    react(done ? 'finish' : 'empty');
  } else {
    const response = responses.get(question.id);
    $('question-title').textContent = question.prompt;
    updateStar();
    if (question.image) {
      $('question-image').src = question.image.src;
      $('question-image').alt = question.image.alt;
      $('question-image').hidden = false;
    } else {
      $('question-image').removeAttribute('src');
    }
    if (question.type === 'recall') {
      $('recall-actions').hidden = Boolean(response);
      $('reveal-answer').hidden = revealed;
      $('reveal-answer').textContent = question.solutionOnly ? '查看解析' : '查看参考答案';
      $('self-grade').hidden = !revealed || question.solutionOnly;
    } else {
      renderOptions(question, response);
      $('answer-form').hidden = false;
    }
    if (response || revealed) showFeedback(question, response);
    else react('ready');
  }
  if (moveFocus) $('question-title').focus({preventScroll: false});
}

function renderOptions(question, response) {
  const list = $('answer-options');
  const legend = document.createElement('legend');
  legend.className = 'visually-hidden';
  legend.textContent = types[question.type] + '选项';
  list.replaceChildren(legend);
  for (const [number, option] of question.options.entries()) {
    const label = document.createElement('label');
    label.className = 'quiz-option';
    const field = document.createElement('input');
    field.type = question.type === 'multiple' ? 'checkbox' : 'radio';
    field.name = 'answer';
    field.value = option.id;
    field.disabled = Boolean(response);
    field.checked = response?.selected.includes(option.id) ?? false;
    if (response && question.answer.includes(option.id)) label.dataset.state = 'correct';
    else if (field.checked) label.dataset.state = 'wrong';
    const text = document.createElement('span');
    text.textContent = String.fromCharCode(65 + number) + '. ' + option.text;
    label.append(field, text);
    list.append(label);
  }
  $('submit-answer').hidden = Boolean(response);
  $('submit-answer').disabled = true;
}

function showFeedback(question, response) {
  $('feedback').hidden = false;
  $('feedback-title').textContent = response ? (response.correct ? '答对了' : '列入错题') :
    question.solutionOnly ? '解析' : '参考答案';
  $('answer-summary').hidden = question.type === 'recall';
  if (question.answer) {
    const display = ids => question.options.map((option, position) =>
      ids.includes(option.id) ? String.fromCharCode(65 + position) + ' ' + option.text : '').filter(Boolean).join('；');
    $('answer-summary').textContent = '你的答案：' + display(response.selected) + '。参考答案：' + display(question.answer) + '。';
  }
  $('explanation-meta').replaceChildren();
  for (const [label, value] of [['章节', questionChapter(question)], ['知识点', question.topic], ['来源', question.source], ['参考', question.reference]]) {
    if (!value) continue;
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    $('explanation-meta').append(term, description);
  }
  $('explanation').textContent = (question.explanationStatus === 'answer-only' ? '原题库只提供答案，详细解析待补。\n' : '') + question.explanation;
  react(response ? (response.correct ? 'correct' : 'wrong') : question.solutionOnly ? 'solution' : 'reveal');
}

async function submitAnswer(question, correct, selected) {
  if (busy || !question || done || responses.has(question.id)) return;
  busy = true;
  const currentRound = responses;
  $('submit-answer').disabled = true;
  try {
    await addEvent('answer', [correct, selected], question);
    if (responses === currentRound) {
      responses.set(question.id, {correct, selected});
      renderQuestion();
      saveView();
      $('feedback-title').focus({preventScroll: true});
    }
    requestSync();
  } catch {
    $('submit-answer').disabled = false;
  } finally {
    busy = false;
  }
}

async function readJSON(file) {
  if (file.size > LIMIT) throw new Error('文件超过 12 MB。请拆成较小的文件。');
  const bytes = await file.arrayBuffer();
  try {
    return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
  } catch {
    throw new Error('文件不是有效的 UTF-8 JSON。');
  }
}

function downloadProgress() {
  const latest = JSON.stringify(progress);
  const file = URL.createObjectURL(new Blob([latest], {type: 'application/json'}));
  const link = document.createElement('a');
  link.href = file;
  link.download = '刷题记录-' + new Intl.DateTimeFormat('sv-SE').format(new Date()) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(file), 30000);
}

function showConnection() {
  $('sync-progress').hidden = !handle;
  $('disconnect-progress').hidden = !handle;
}

async function syncFile(fileHandle, allowEmpty) {
  return withLock('lemon-quiz-file-sync', async () => {
    const file = await fileHandle.getFile();
    const incoming = allowEmpty && !file.size ? emptyProgress() : await readJSON(file);
    const combined = await saveProgress(incoming, RECORD_KEY);
    const serialized = JSON.stringify(combined);
    if (file.size && serialized === JSON.stringify(incoming)) return;
    const current = await fileHandle.getFile();
    if (current.size !== file.size || current.lastModified !== file.lastModified) {
      throw new Error('文件在同步期间被修改，请重新同步');
    }
    const writable = await fileHandle.createWritable({mode: 'exclusive'});
    try {
      await writable.write(serialized);
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => {});
      throw error;
    }
  });
}

function requestSync() {
  if (account) {
    scheduleCloud();
    return;
  }
  if (!connected || !handle) return;
  syncRequested = true;
  if (syncInFlight) return syncInFlight;
  syncInFlight = (async () => {
    while (connected && syncRequested && !account) {
      syncRequested = false;
      try {
        await syncFile(handle, false);
        $('sync-status').textContent = '已同步：' + handle.name;
      } catch (error) {
        connected = false;
        $('sync-status').textContent = '同步失败：' + error.message + '。可重试或下载记录。';
      }
    }
  })().finally(() => { syncInFlight = undefined; });
  return syncInFlight;
}

async function configureFile(mode) {
  if (configuringFile || account) return;
  configuringFile = true;
  try {
    let chosen = handle;
    if (mode === 'open') [chosen] = await showOpenFilePicker({types: fileOptions});
    if (mode === 'create') chosen = await showSaveFilePicker({types: fileOptions, suggestedName: '刷题记录.json'});
    if (!chosen) return;
    if (await chosen.requestPermission({mode: 'readwrite'}) !== 'granted') {
      $('sync-status').textContent = '需要文件读写授权，也可以直接下载记录。';
      return;
    }
    await syncInFlight;
    if (account) return;
    await syncFile(chosen, mode === 'create');
    handle = chosen;
    connected = true;
    showConnection();
    $('sync-status').textContent = '已同步：' + handle.name;
    try { await storeFileHandle(handle); }
    catch { $('sync-status').textContent += '。下次打开时需要重新选文件。'; }
    requestSync();
  } catch (error) {
    if (error.name !== 'AbortError') $('sync-status').textContent = '无法同步：' + error.message;
  } finally {
    configuringFile = false;
  }
}

function accountStatus(message) {
  $('account-status').textContent = message;
}

function showRegistrationForm(show) {
  $('account-register').hidden = !show || Boolean(account);
  $('account-login').hidden = show || Boolean(account);
  if (!account) $('account-title').textContent = show ? '申请注册' : '账号登录';
  accountStatus('');
}

function showAccountAccess(status) {
  accountAccess = status;
  $('account-access').textContent = accessLabels[status] ?? (
    status === 'approved' ? '账号题库和做题记录会在已登录的设备间同步。' : '正在检查题库权限…'
  );
  $('cloud-sync').textContent = status === 'approved' ? '立即同步' : '刷新审批状态';
}

function restoreAccountView() {
  if (!restoringAccount || !accountBanksReady) return;
  const legacy = account?.role === 'owner' ? readView(VIEW_KEY) : null;
  const selected = savedView.selectedBank;
  const previous = legacy?.selectedBank;
  const preferred = bankById(selected) ? selected : accountBanks.has(previous) ? previous : undefined;
  if (!accountProgressReady && !preferred) return;
  const currentId = (bankId, id) => questionAlias(bankById(bankId)?.questionAliases, id)?.question ?? id;
  const latest = progress.events.findLast(([, , bankId, questionId, kind]) =>
    (kind === 'answer' || kind === 'view') &&
    bankById(bankId)?.questions.some(question => question.id === currentId(bankId, questionId)));
  const id = preferred ?? latest?.[2] ?? accountBanks.keys().next().value;
  const saved = savedView.banks?.[id] ?? (accountBanks.has(id) ? legacy?.banks?.[id] : undefined);
  if (saved?.question && bankById(id).questions.some(question => question.id === currentId(id, saved.question))) {
    if (!accountProgressReady && saved.scope && saved.scope !== 'all') return;
    showBanks(id, saved);
    saveView();
  } else if (accountProgressReady && id) {
    restoringAccount = false;
    const questions = bankById(id).questions;
    const answered = summarize(progress, bankById(id));
    const previousIndex = latest?.[2] === id ? questions.findIndex(question => question.id === currentId(id, latest[3])) : -1;
    const isUnanswered = question => {
      const entry = answered.get(question.id);
      return !entry?.attempts && !entry?.viewed;
    };
    const next = questions.slice(previousIndex + 1).find(isUnanswered) ?? questions.find(isUnanswered);
    showBanks(id, {scope: next ? 'unanswered' : 'all', question: (next ?? questions[previousIndex])?.id});
    saveView();
  } else if (accountProgressReady) {
    restoringAccount = false;
  }
}

function changeAccount(next) {
  if (next === account) return;
  account = next;
  const username = account?.username;
  const title = account?.role === 'owner' ? '管理员账号' : '刷题账号';
  showRegistrationForm(false);
  $('account-title').textContent = username ? title + ' · ' + username : '账号登录';
  $('account-label').textContent = username ?? '账号登录';
  const avatar = $('account-avatar');
  if (username) avatar.src = avatarBase + (['ririko', 'tsukimi'].includes(username) ? username : 'ena') + '.webp';
  avatar.hidden = !account;
  $('account-controls').hidden = !account;
  $('account-registrations').hidden = account?.role !== 'owner';
  $('account-registrations').open = false;
  $('registration-requests').replaceChildren();
  $('registration-status').textContent = '';
  $('account-logout').hidden = !account;
  $('local-sync').hidden = Boolean(account) || !window.showOpenFilePicker || !window.showSaveFilePicker;
  showAccountAccess(account?.role === 'owner' ? 'approved' : undefined);

  clearTimeout(cloudTimer);
  cloudController?.abort();
  bankController?.abort();
  registrationController?.abort();
  accountBanks.clear();
  $('account-bank-status').textContent = '';
  $('account-bank-status').hidden = true;
  progress = emptyProgress();
  try { progress = readProgress(); }
  catch (error) { setStatus('无法读取已保存的做题记录：' + error.message); }
  savedView = readView(viewKey()) ?? (!account ? readView(VIEW_KEY) : null) ?? {};
  restoringAccount = Boolean(account);
  accountBanksReady = false;
  accountProgressReady = false;
  const selected = savedView.selectedBank;
  const id = bankById(selected) ? selected : 'demo';
  showBanks(id, savedView.banks?.[id] ?? {});
  if (account) {
    refreshAccountBanks();
    if (accountAccess === 'approved') scheduleCloud(0);
  }
}

async function refreshAccountBanks() {
  if (!account) return;
  bankController?.abort();
  const controller = new AbortController();
  bankController = controller;
  const status = $('account-bank-status');
  status.hidden = false;
  status.textContent = accountAccess === 'approved' ? '正在加载账号题库…' : '正在检查题库权限…';
  try {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    const previousAccess = accountAccess;
    const access = account.role === 'owner' ? 'approved' : await cloud.loadAccess(signal);
    if (controller.signal.aborted) return;
    showAccountAccess(access);
    if (access !== 'approved') {
      accountBanks.clear();
      showBanks(bank?.id);
      status.textContent = accessLabels[access];
      return;
    }
    if (previousAccess !== 'approved') scheduleCloud(0);
    const items = await cloud.loadBanks(signal);
    if (controller.signal.aborted) return;
    const firstLoad = !accountBanks.size;
    const selected = bank?.id;
    const available = new Set(items.map(item => item.id));
    for (const id of accountBanks.keys()) {
      if (!available.has(id)) accountBanks.delete(id);
    }
    for (const item of items) {
      if (JSON.stringify(accountBanks.get(item.id)) !== JSON.stringify(item)) accountBanks.set(item.id, item);
    }
    showBanks(selected);
    accountBanksReady = true;
    restoreAccountView();
    status.textContent = items.length ? '已加载 ' + items.length + ' 份账号题库' : '';
    status.hidden = !items.length;
    if (firstLoad && items.length && !matchMedia('(max-width: 720px)').matches) $('quiz-settings').open = true;
  } catch {
    if (!controller.signal.aborted) status.textContent = '账号题库或审批状态读取失败，请在账号面板重试。';
  } finally {
    if (bankController === controller) bankController = undefined;
  }
}

function scheduleCloud(delay = 450) {
  if (accountAccess !== 'approved') return;
  accountStatus('正在同步做题记录…');
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(syncCloud, delay);
}

async function syncCloud() {
  if (accountAccess !== 'approved') return;
  if (cloudSync) {
    scheduleCloud(800);
    return;
  }
  const controller = new AbortController();
  cloudController = controller;
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]);
  const key = recordKey();
  const before = progress.events.length;
  accountStatus('正在同步做题记录…');
  cloudSync = (async () => {
    try {
      const merged = await cloud.sync(progress, signal);
      signal.throwIfAborted();
      await saveProgress(merged, key);
      if (controller.signal.aborted) return;
      if (!restoringAccount && before !== merged.events.length && bank && !busy && !responses.size && $('scope').value !== 'all') {
        buildQueue({resume: queue[index]?.id, persist: false});
      }
      accountProgressReady = true;
      restoreAccountView();
      accountStatus('已同步 · ' + new Intl.DateTimeFormat('zh-CN', {timeStyle: 'short'}).format(new Date()));
    } catch {
      if (!controller.signal.aborted) accountStatus('云同步失败，记录已保存在本机。连接网络后可重试。');
    } finally {
      cloudSync = undefined;
      cloudController = undefined;
    }
  })();
}

async function runAccountAction(action, errorMessage) {
  if (accountBusy) return;
  accountBusy = true;
  const buttons = [...$('account-dialog').querySelectorAll('button:not(#cloud-sync)')];
  for (const button of buttons) button.disabled = true;
  accountStatus('');
  try { await action(); }
  catch { accountStatus(errorMessage); }
  finally {
    accountBusy = false;
    for (const button of buttons) button.disabled = false;
  }
}

async function refreshRegistrations() {
  if (account?.role !== 'owner') return;
  registrationController?.abort();
  const controller = new AbortController();
  registrationController = controller;
  const status = $('registration-status');
  const list = $('registration-requests');
  list.replaceChildren();
  status.textContent = '正在读取申请…';
  try {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    const requests = await cloud.loadRegistrations(signal);
    if (controller.signal.aborted) return;
    status.textContent = requests.length ? '' : '暂无待审批申请。';
    for (const request of requests) {
      const row = document.createElement('li');
      const label = document.createElement('strong');
      label.textContent = request.username;
      const time = document.createElement('time');
      time.dateTime = request.submitted_at;
      time.textContent = new Date(request.submitted_at).toLocaleString('zh-CN');
      const actions = document.createElement('div');
      actions.className = 'quiz-links';
      for (const [approve, text] of [[true, '通过'], [false, '拒绝']]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = approve ? 'quiz-button' : 'quiz-button secondary';
        button.textContent = text;
        button.setAttribute('aria-label', text + ' ' + request.username + ' 的申请');
        button.addEventListener('click', () => runAccountAction(async () => {
          const changed = await cloud.reviewRegistration(request.user_id, approve);
          await refreshRegistrations();
          accountStatus(changed ? ('已' + text + ' ' + request.username + ' 的申请。') : '这条申请已处理。');
        }, '处理申请失败，请刷新列表后重试。'));
        actions.append(button);
      }
      row.append(label, time, actions);
      list.append(row);
    }
  } catch {
    if (!controller.signal.aborted) status.textContent = '读取申请失败，请重试。';
  }
}

function initAccount() {
  if (!globalThis.supabase) return;
  try { cloud = connectCloud(changeAccount); }
  catch { return; }
  $('account-open').hidden = false;
  $('account-open').addEventListener('click', () => {
    if (!account) showRegistrationForm(false);
    else if (accountAccess !== 'approved') refreshAccountBanks();
    $('account-dialog').showModal();
  });
  $('account-dialog').addEventListener('close', () => {
    $('account-register').reset();
    $('account-login').elements.password.value = '';
  });
  $('account-register-open').addEventListener('click', () => {
    showRegistrationForm(true);
    $('account-register').elements.username.focus();
  });
  $('account-register-cancel').addEventListener('click', () => {
    $('account-register').reset();
    showRegistrationForm(false);
    $('account-login').elements.username.focus();
  });
  $('account-register').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    runAccountAction(async () => {
      try {
        await cloud.register(data.get('username'), data.get('password'));
        form.reset();
      } catch (error) {
        accountStatus(error.message);
      }
    }, '提交失败，请稍后再试。');
  });
  $('account-login').addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    runAccountAction(async () => {
      await cloud.signIn(data.get('username').trim(), data.get('password'));
      $('account-login').elements.password.value = '';
      if (['ririko', 'tsukimi'].includes(account?.username)) $('account-dialog').close();
    }, '登录失败。请检查用户名、密码和网络连接。');
  });
  $('account-password').addEventListener('submit', event => {
    event.preventDefault();
    const input = event.currentTarget.elements.password;
    runAccountAction(async () => {
      await cloud.changePassword(input.value);
      input.value = '';
      accountStatus('已更改密码。');
    }, '密码更改失败，请重新登录后重试。');
  });
  $('account-logout').addEventListener('click', () => runAccountAction(async () => {
    await cloud.signOut();
    $('account-password').reset();
    $('account-dialog').close();
  }, '退出登录失败。请重试，或关闭此标签页。'));
  $('cloud-sync').addEventListener('click', () => {
    refreshAccountBanks();
    scheduleCloud(0);
  });
  $('account-registrations').addEventListener('toggle', event => {
    if (event.currentTarget.open) refreshRegistrations();
  });
  $('registration-refresh').addEventListener('click', refreshRegistrations);
  window.addEventListener('online', () => {
    if (!accountBanks.size) refreshAccountBanks();
    scheduleCloud(0);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (account && accountAccess !== 'approved') refreshAccountBanks();
    else scheduleCloud(0);
  });
}

$('bank').addEventListener('change', () => selectBank($('bank').value));
$('edition').addEventListener('change', () => { updateChapters(); buildQueue(); });
$('chapter').addEventListener('change', () => { updateTopics(); buildQueue(); });
for (const id of ['topic', 'scope']) $(id).addEventListener('change', () => { if (bank) buildQueue(); });
$('shuffle').addEventListener('click', () => buildQueue({random: true}));
$('start-unanswered').addEventListener('click', () => {
  if (busy || !bank) return;
  $('scope').value = 'unanswered';
  buildQueue();
  $('question-title').focus();
});
$('previous').addEventListener('click', () => {
  if (busy) return;
  if (!done) index--;
  done = false;
  revealed = false;
  renderQuestion(true);
  saveView();
});
$('next').addEventListener('click', () => {
  if (busy) return;
  if (done) {
    buildQueue();
    $('question-title').focus();
    return;
  }
  if (index < queue.length - 1) index++;
  else done = true;
  revealed = false;
  renderQuestion(true);
  saveView();
});
$('star').addEventListener('click', async () => {
  const question = queue[index];
  if (!question) return;
  const key = recordKey();
  $('star').disabled = true;
  try {
    await addEvent('star', !stats.get(question.id)?.star, question);
    if (key === recordKey() && queue[index] === question) saveView();
    requestSync();
  } catch { /* The failure is shown in the status area. */ }
  finally { $('star').disabled = false; }
});
$('answer-options').addEventListener('change', () => {
  $('submit-answer').disabled = !$('answer-options').querySelector(':checked');
});
$('answer-form').addEventListener('submit', event => {
  event.preventDefault();
  const question = queue[index];
  const selected = new FormData(event.currentTarget).getAll('answer');
  if (question?.answer && selected.length) submitAnswer(question, grade(question, selected), selected);
});
$('reveal-answer').addEventListener('click', async () => {
  const question = queue[index];
  if (!question || busy || revealed) return;
  revealed = true;
  renderQuestion();
  $('feedback-title').focus({preventScroll: true});
  if (!question.solutionOnly || stats.get(question.id)?.viewed) return;
  busy = true;
  try {
    await addEvent('view', true, question);
    if (queue[index] === question) saveView();
    requestSync();
  } catch { /* The failure is shown in the status area. */ }
  finally { busy = false; }
});
for (const button of document.querySelectorAll('[data-recall]')) {
  button.addEventListener('click', () => submitAnswer(queue[index], button.dataset.recall === 'true', []));
}
$('bank-file').addEventListener('change', async event => {
  const input = event.target;
  if (!input.files.length) return;
  input.disabled = true;
  try {
    const imported = await Promise.all([...input.files].map(async file => validateBank(await readJSON(file))));
    if (new Set(imported.map(item => item.id)).size !== imported.length) throw new Error('请每次只导入同一题库的一份修订。');
    for (const item of imported) {
      const current = bankById(item.id);
      if (current && (item.revision < current.revision ||
        (item.revision === current.revision && JSON.stringify(item) !== JSON.stringify(current)) ||
        (item.id === 'demo' && item.revision !== current.revision))) {
        throw new Error(item.title + ' 的题库 ID 或修订号冲突。');
      }
    }
    await storeBanks(imported);
    for (const item of imported) banks.set(item.id, item);
    showBanks(imported[0].id);
    saveView();
    setStatus('已导入 ' + imported.length + ' 份题库。');
  } catch (error) {
    setStatus('导入题库失败：' + error.message);
  } finally {
    input.value = '';
    input.disabled = false;
  }
});
$('export-progress').addEventListener('click', downloadProgress);
$('progress-file').addEventListener('change', async event => {
  const input = event.target;
  if (!input.files.length) return;
  input.disabled = true;
  const key = recordKey();
  try {
    const incoming = await readJSON(input.files[0]);
    let added = 0;
    await withLock('lemon-quiz-progress-import', async () => {
      const before = new Set(readProgress(key).events.map(item => item[0]));
      const result = await saveProgress(incoming, key);
      added = result.events.filter(item => !before.has(item[0])).length;
    });
    const pendingBanks = new Set(incoming.events.map(item => item[2]).filter(id => !bankById(id)));
    setStatus('已合并记录，新增 ' + added + ' 条。' + (pendingBanks.size ? '还有 ' + pendingBanks.size + ' 份题库需要单独导入。' : ''));
    requestSync();
  } catch (error) {
    setStatus('导入记录失败：' + error.message);
  } finally {
    input.value = '';
    input.disabled = false;
  }
});
$('connect-progress').addEventListener('click', () => configureFile('open'));
$('create-progress').addEventListener('click', () => configureFile('create'));
$('sync-progress').addEventListener('click', () => configureFile('sync'));
$('disconnect-progress').addEventListener('click', async () => {
  if (configuringFile || !handle) return;
  configuringFile = true;
  connected = false;
  await syncInFlight;
  handle = undefined;
  showConnection();
  try {
    await storeFileHandle(null);
    $('sync-status').textContent = '已断开文件。';
  } catch {
    $('sync-status').textContent = '已停止本次连接。浏览器未能清除保存的文件授权。';
  } finally {
    configuringFile = false;
  }
});
window.addEventListener('storage', event => {
  if (event.key !== recordKey()) return;
  try {
    progress = mergeProgress(progress, readProgress());
    updateStats();
  } catch (error) {
    setStatus('读取其他标签页的记录失败：' + error.message);
  }
});

async function init() {
  if (matchMedia('(max-width: 720px)').matches) $('quiz-settings').open = false;
  try { progress = readProgress(); }
  catch (error) { setStatus('无法读取已保存的做题记录：' + error.message); }
  savedView = readView(GUEST_VIEW_KEY) ?? readView(VIEW_KEY) ?? {};

  const [demo, imported] = await Promise.allSettled([
    fetch('banks/demo.json').then(response => {
      if (!response.ok) throw new Error('无法下载示例题库。');
      return response.json();
    }).then(validateBank),
    loadBanks()
  ]);
  if (demo.status === 'fulfilled') banks.set(demo.value.id, demo.value);
  else setStatus(demo.reason.message);
  if (imported.status === 'fulfilled') {
    for (const item of imported.value) {
      if (!banks.has(item.id)) banks.set(item.id, item);
    }
  } else setStatus('无法读取已导入的题库：' + imported.reason.message);
  const preferredBank = savedView.selectedBank;
  showBanks(preferredBank);
  if (!bank) $('quiz-files').open = true;
  initAccount();

  if (!window.showOpenFilePicker || !window.showSaveFilePicker) return;
  $('local-sync').hidden = Boolean(account);
  try {
    handle = await loadFileHandle();
    showConnection();
    if (!handle) return;
    connected = await handle.queryPermission({mode: 'readwrite'}) === 'granted';
    if (connected) requestSync();
    else $('sync-status').textContent = '已记住 ' + handle.name + '。点击同步重新授权。';
  } catch {
    $('sync-status').textContent = '无法恢复上次的文件连接。';
  }
}

init();
