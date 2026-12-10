const ID = /^[a-z0-9][a-z0-9_-]{0,79}$/;
const EVENT_ID = /^[a-z0-9]{1,64}$/;
const TYPES = new Set(['single', 'multiple', 'boolean', 'recall']);
const DAY = 86_400_000;

function requireValue(ok, message) {
  if (!ok) throw new Error(message);
}

function isText(value, limit = 12000) {
  return typeof value === 'string' && value.trim() !== '' && value.length <= limit;
}

function isId(value) {
  return typeof value === 'string' && ID.test(value);
}

function checkFields(value, allowed, context) {
  requireValue(value && !Array.isArray(value) && typeof value === 'object' &&
    Object.keys(value).every(key => allowed.includes(key)), context + ' 包含未定义字段。');
}

function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]));
}

export function validateBank(bank) {
  requireValue(bank?.format === 'lemon-quiz-bank' && bank.version === 1, '题库格式应为 lemon-quiz-bank，版本为 1。');
  checkFields(bank, ['format', 'version', 'id', 'title', 'revision', 'questions', 'questionAliases'], '题库');
  requireValue(isId(bank.id) && isText(bank.title, 100) && Number.isSafeInteger(bank.revision) && bank.revision > 0, '题库 ID、标题或修订号有误。');
  requireValue(Array.isArray(bank.questions) && bank.questions.length > 0 && bank.questions.length <= 10000, '每份题库应包含 1 到 10000 道题。');
  const questions = new Map();
  for (const question of bank.questions) {
    requireValue(isId(question?.id) && !questions.has(question.id), '题目 ID 无效或重复。');
    questions.set(question.id, question);
    const context = '题目 ' + question.id;
    checkFields(question, ['id', 'type', 'chapter', 'topic', 'prompt', 'options', 'answer', 'explanation',
      'explanationStatus', 'source', 'reference', 'editions', 'chaptersByEdition', 'image', 'answerCorrected', 'solutionOnly'], context);
    requireValue(TYPES.has(question.type) && isText(question.prompt) && isText(question.chapter, 100) && isText(question.topic, 100), context + ' 缺少有效题型、题干、章节或知识点。');
    requireValue(isText(question.explanation) && [undefined, 'answer-only'].includes(question.explanationStatus), context + ' 缺少解析或解析状态有误。');
    requireValue(question.solutionOnly === undefined || (question.type === 'recall' && question.solutionOnly === true),
      context + ' 的查看解析标记无效。');
    requireValue(question.answerCorrected === undefined || (question.type !== 'recall' && question.answerCorrected === true),
      context + ' 的答案勘误标记无效。');
    for (const key of ['source', 'reference']) {
      requireValue(question[key] === undefined || isText(question[key], 500), context + ' 的来源或参考无效。');
    }
    if (question.editions !== undefined) {
      requireValue(Array.isArray(question.editions) && question.editions.length > 0 &&
        question.editions.every(value => isText(value, 60)) && new Set(question.editions).size === question.editions.length,
      context + ' 的版本有误。');
    }
    if (question.chaptersByEdition !== undefined) {
      checkFields(question.chaptersByEdition, question.editions ?? [], context + ' 的版本章节');
      requireValue(Object.values(question.chaptersByEdition).every(value => isText(value, 100)), context + ' 的版本章节无效。');
    }
    if (question.image !== undefined) {
      const image = question.image;
      checkFields(image, ['src', 'alt'], context + ' 的题图');
      requireValue(image && isText(image.alt, 200) && typeof image.src === 'string' && image.src.length <= 1_500_000 &&
        /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image.src), context + ' 的题图须为带说明的 PNG、JPEG 或 WebP。');
    }
    if (question.type === 'recall') {
      requireValue(question.options === undefined && question.answer === undefined && question.explanationStatus === undefined,
        context + ' 的背诵题只需要参考解析。');
      continue;
    }
    const options = question.options;
    requireValue(Array.isArray(options) && options.length >= 2 && options.length <= 12 &&
      options.every(option => isId(option?.id) && isText(option.text)) &&
      (question.type !== 'boolean' || options.length === 2), context + ' 的选项有误。');
    const optionIds = new Set(options.map(option => option.id));
    for (const option of options) checkFields(option, ['id', 'text'], context + ' 的选项');
    requireValue(optionIds.size === options.length, context + ' 有重复选项 ID。');
    const answer = question.answer;
    requireValue(Array.isArray(answer) && answer.length > 0 && new Set(answer).size === answer.length &&
      answer.every(id => optionIds.has(id)) && (question.type === 'multiple' ? answer.length > 1 : answer.length === 1),
    context + ' 的答案和选项或题型不匹配。');
  }
  if (bank.questionAliases !== undefined) {
    const aliases = bank.questionAliases;
    requireValue(aliases && typeof aliases === 'object' && !Array.isArray(aliases), '旧题号映射有误。');
    for (const [id, alias] of Object.entries(aliases)) {
      checkFields(alias, ['question', 'options'], '旧题号 ' + id);
      const target = questions.get(alias.question);
      requireValue(isId(id) && !questions.has(id) && target, '旧题号 ' + id + ' 或合并后的题号有误。');
      if (alias.options !== undefined) {
        const optionIds = new Set(target.options?.map(option => option.id));
        const options = Object.values(alias.options ?? {});
        requireValue(alias.options && typeof alias.options === 'object' && !Array.isArray(alias.options) &&
          Object.keys(alias.options).every(isId) && options.every(value => optionIds.has(value)) &&
          new Set(options).size === options.length, '旧选项映射有误。');
      }
    }
  }
  return ordered(bank);
}

export function questionAlias(aliases, questionId) {
  return aliases && Object.hasOwn(aliases, questionId) ? aliases[questionId] : undefined;
}

export function grade(question, selected) {
  return selected.length === question.answer.length &&
    new Set(selected).size === selected.length && selected.every(id => question.answer.includes(id));
}

export function restoreResponse(question, response, alias) {
  if (!response || !Array.isArray(response.selected)) return undefined;
  const selected = alias ? response.selected.map(id =>
    Object.hasOwn(alias.options ?? {}, id) ? alias.options[id] : undefined) : response.selected;
  if (selected.includes(undefined)) return undefined;
  const canRegrade = question?.answerCorrected && selected.length > 0 &&
    selected.every(id => question.options.some(option => option.id === id));
  return {selected, correct: canRegrade ? grade(question, selected) : response.correct};
}

export function emptyProgress() {
  return {format: 'lemon-quiz-progress', version: 1, events: []};
}

export function validateProgress(progress) {
  requireValue(progress?.format === 'lemon-quiz-progress' && progress.version === 1 && Array.isArray(progress.events),
    '做题记录格式应为 lemon-quiz-progress，版本为 1。');
  for (const record of progress.events) {
    requireValue(Array.isArray(record) && record.length === 6, '做题记录字段有误。');
    const [id, time, bank, question, kind, value] = record;
    requireValue(typeof id === 'string' && EVENT_ID.test(id) && Number.isSafeInteger(time) && time >= 0 &&
      time < 8.64e15 && isId(bank) && isId(question), '做题记录 ID 或时间有误。');
    if (kind === 'star') {
      requireValue(typeof value === 'boolean', '星标记录有误。');
    } else if (kind === 'view') {
      requireValue(value === true, '查看解析记录有误。');
    } else {
      requireValue(kind === 'answer' && Array.isArray(value) && value.length === 2 &&
        typeof value[0] === 'boolean' && Array.isArray(value[1]) && value[1].length <= 12 &&
        value[1].every(isId) && new Set(value[1]).size === value[1].length, '答题记录有误。');
    }
  }
  return progress;
}

export function mergeProgress(...files) {
  const records = new Map();
  for (const file of files) {
    for (const event of validateProgress(file).events) {
      const existing = records.get(event[0]);
      requireValue(!existing || JSON.stringify(existing) === JSON.stringify(event), '做题记录有冲突的事件 ID。');
      records.set(event[0], event);
    }
  }
  const events = [...records.values()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  return {...emptyProgress(), events};
}

export function summarize(progress, bank) {
  const result = new Map();
  const corrected = new Map(bank.questions.filter(question => question.answerCorrected)
    .map(question => [question.id, question]));
  for (const [, time, bankId, oldId, kind, value] of progress.events) {
    if (bankId !== bank.id) continue;
    const alias = questionAlias(bank.questionAliases, oldId);
    const question = alias?.question ?? oldId;
    const stats = result.get(question) ?? {attempts: 0, correct: 0, lastCorrect: null, streak: 0, star: false, due: null};
    if (kind === 'star') {
      stats.star = value;
    } else if (kind === 'view') {
      stats.viewed = true;
    } else {
      stats.attempts++;
      stats.lastCorrect = corrected.has(question)
        ? restoreResponse(corrected.get(question), {correct: value[0], selected: value[1]}, alias)?.correct ?? value[0]
        : value[0];
      stats.correct += Number(stats.lastCorrect);
      stats.streak = stats.lastCorrect ? stats.streak + 1 : 0;
      stats.due = time + [0, 1, 3, 7, 14][Math.min(stats.streak, 4)] * DAY;
    }
    result.set(question, stats);
  }
  return result;
}
