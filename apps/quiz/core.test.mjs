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
  assert.deepEqual(summarize(merged,'sample').get('two'), {
    attempts:2,correct:1,lastCorrect:true,streak:1,star:false,due:86400030
  });
});
test('reject malformed imports and equal event IDs with conflicting data', () => {
  assert.throws(() => validateProgress(progress(event('a1',10,'answer',[false,['a','a']]))),/记录/);
  assert.throws(() => mergeProgress(progress(event('a1',10,'star',true)),progress(event('a1',10,'star',false))),/冲突/);
});
