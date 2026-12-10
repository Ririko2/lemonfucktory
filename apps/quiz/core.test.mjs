import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from './core.mjs';
const {validateBank, grade, validateProgress, mergeProgress, summarize} = core;

const choice = {id:'two',type:'multiple',chapter:'一',topic:'测试',prompt:'选择两项',
  options:[{id:'a',text:'甲'},{id:'b',text:'乙'},{id:'c',text:'丙'}],
  answer:['a','c'],explanation:'选择甲和丙。'};
const bank = {format:'lemon-quiz-bank',version:1,id:'sample',revision:1,title:'测试题库',questions:[choice]};
const event = (id,at,kind,value) => [id,at,'sample','two',kind,value];
const progress = (...events) => ({format:'lemon-quiz-progress',version:1,events});

test('reject unknown option ids, duplicates, and options absent from the prompt', () => {
  assert.doesNotThrow(() => validateBank(bank));
  assert.throws(() => validateBank({...bank,questions:[choice,{...choice}]}), /重复/);
  assert.throws(() => validateBank({...bank,questions:[{...choice,answer:['z']}]}), /答案/);
});
test('multiple choice grades the full set without using option order', () => {
  assert.equal(grade(choice,['c','a']),true);
  assert.equal(grade(choice,['a']),false);
  assert.equal(grade(choice,['a','a','c']),false);
});
test('phone plus desktop merge is repeatable and preserves a later unstar', () => {
  const phone = progress(event('phone1',10,'answer',[false,['b']]),event('phone2',20,'star',true));
  const desktop = progress(event('desk1',30,'answer',[true,['a','c']]),event('desk2',40,'star',false));
  const merged = mergeProgress(phone,desktop);
  assert.deepEqual(mergeProgress(desktop,phone,merged,phone),merged);
  assert.deepEqual(summarize(merged,bank).get('two'), {
    attempts:2,correct:1,lastCorrect:true,streak:1,star:false,due:86400030
  });
});
test('reject malformed imports and equal event IDs with conflicting data', () => {
  assert.throws(() => validateProgress(progress(event('a1',10,'answer',[false,['a','a']]))),/记录/);
  assert.throws(() => mergeProgress(progress(event('a1',10,'star',true)),progress(event('a1',10,'star',false))),/冲突/);
});

test('merged questions inherit old answers and stars without rewriting events', () => {
  const updated = validateBank({...bank, revision: 2, questionAliases: {
    old: {question: 'two', options: {a: 'c', b: 'b', c: 'a'}}
  }});
  const previous = ['phone1', 10, 'sample', 'old', 'answer', [false, ['b']]];
  const merged = mergeProgress(progress(previous, ['phone2', 20, 'sample', 'old', 'star', true]),
    progress(event('desk1', 30, 'answer', [true, ['a', 'c']])));
  assert.deepEqual([...summarize(merged, updated)], [
    ['two', {attempts: 2, correct: 1, lastCorrect: true, streak: 1, star: true, due: 86400030}]
  ]);
  assert.deepEqual(merged.events[0], previous);
  assert.throws(() => validateBank({...bank, questionAliases: {two: {question: 'two'}}}), /旧题号/);
  assert.throws(() => validateBank({...bank, questionAliases: {old: {
    question: 'two', options: {a: 'absent'}
  }}}), /旧选项/);
});

test('corrected keys regrade stored choices and leave sync events intact', () => {
  const changed = {...choice, answer: ['b', 'c'], answerCorrected: true};
  const unchanged = {...choice, id: 'other'};
  const alias = {question: 'two', options: {a: 'b', b: 'c'}};
  const updated = validateBank({...bank, revision: 2, questions: [changed, unchanged],
    questionAliases: {old: alias}});
  const previous = progress(
    event('a1', 10, 'answer', [true, ['a', 'c']]),
    ['a2', 20, 'sample', 'old', 'answer', [false, ['a', 'b']]],
    ['a3', 30, 'sample', 'other', 'answer', [false, ['a', 'c']]],
    ['a4', 40, 'sample', 'old', 'answer', [false, ['a', 'd']]],
    event('a5', 50, 'answer', [false, ['c', 'b']])
  );
  const snapshot = JSON.stringify(previous);
  const stats = summarize(previous, updated);
  assert.deepEqual(stats.get('two'), {attempts: 4, correct: 2, lastCorrect: true,
    streak: 1, star: false, due: 86400050});
  assert.equal(stats.get('other').lastCorrect, false);
  assert.deepEqual(core.restoreResponse(changed, {correct: false, selected: ['a', 'b']}, alias),
    {correct: true, selected: ['b', 'c']});
  assert.deepEqual(core.restoreResponse(changed, {correct: true, selected: []}),
    {correct: true, selected: []});
  assert.equal(JSON.stringify(mergeProgress(previous, previous)), snapshot);
});

test('opening a solution counts as reviewed without affecting scores or wrong questions', () => {
  const solution = {id:'calc',type:'recall',solutionOnly:true,chapter:'一',topic:'比例尺',
    prompt:'求实地距离',explanation:'图上距离乘比例尺分母。'};
  const updated = validateBank({...bank,questions:[choice,solution]});
  const view = ['view1', 20, 'sample', 'calc', 'view', true];
  const combined = mergeProgress(progress(event('a1',10,'answer',[false,['a']])),progress(view));
  assert.deepEqual(summarize(combined, updated).get('calc'), {
    attempts:0,correct:0,lastCorrect:null,streak:0,star:false,due:null,viewed:true
  });
  assert.throws(() => validateBank({...bank,questions:[{...choice,solutionOnly:true}]}),/解析/);
  assert.throws(() => validateProgress(progress([...view.slice(0,5),false])),/查看/);
});
