import {readFile} from 'node:fs/promises';
import {validateBank} from './core.mjs';

const paths = process.argv.slice(2);
if (!paths.length) {
  console.error('用法：node apps/quiz/validate-bank.mjs 题库.json [其他题库.json]');
  process.exitCode = 1;
}
for (const path of paths) {
  try {
    const bytes = await readFile(path);
    if (bytes.length > 12 * 1024 * 1024) throw new Error('文件超过 12 MB。');
    const bank = validateBank(JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes)));
    const counts = {};
    let answerOnly = 0;
    for (const question of bank.questions) {
      counts[question.type] = (counts[question.type] || 0) + 1;
      if (question.explanationStatus === 'answer-only') answerOnly++;
    }
    console.log(path + '：' + bank.title + '，修订 ' + bank.revision + '，' +
      bank.questions.length + ' 题，' + JSON.stringify(counts) + '，待补解析 ' + answerOnly + ' 题');
  } catch (error) {
    console.error(path + '：' + error.message);
    process.exitCode = 1;
  }
}
