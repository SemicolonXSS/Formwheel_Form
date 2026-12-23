const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../assets/app.js'), 'utf8');
const start = source.indexOf('  function collectResponseEntries(');
const end = source.indexOf('  async function copyLink(', start);
function harness() {
  const state = { links: [], toasts: [], modal: 0 };
  const context = vm.createContext({
    window: { location: { assign: url => state.links.push(url) } },
    WHEEL_BASE_URL: 'https://example.test/wheel/',
    isFormId: id => /^[a-z0-9]{6,16}$/.test(id),
    showToast: msg => state.toasts.push(msg),
    showResponses: () => state.modal++
  });
  vm.runInContext(source.slice(start, end), context);
  return { state, aggregate: (q,i,r) => JSON.parse(JSON.stringify(context.collectResponseEntries(q,i,r))), context };
}
const rows = [
  {answers:{0:'A',1:['A','B','A'],2:' hello '}},
  {answers:{0:'A',1:['A'],2:'hello'}},
  {answers:{0:'B',1:['B','not offered'],2:'other'}},
  {answers:{0:'not offered',1:[],2:'  '}},
  {answers:{}}, null
];
const expected = [{label:'A',weight:2},{label:'B',weight:1}];
test('single choice counts actual answers only', () => {
  assert.deepEqual(harness().aggregate({type:'choice',choices:['A','B','C']},0,rows),expected);
});
test('checkbox counts each selected answer once per submission', () => {
  assert.deepEqual(harness().aggregate({type:'checkbox',choices:['A','B','C']},1,rows),
    [{label:'A',weight:2},{label:'B',weight:2}]);
});
test('text aggregates matching replies and ignores blanks', () => {
  assert.deepEqual(harness().aggregate({type:'text'},2,rows),[{label:'hello',weight:2},{label:'other',weight:1}]);
});
test('editor opens published responses; zero replies never opens Wheel', () => {
  const {state,context} = harness();
  context.generateWheelLink(0);
  assert.equal(state.modal,1);
  context.generateWheelFromResponses('abc123',{type:'choice',choices:['A','B']},0,[]);
  assert.equal(state.links.length,0);
  assert.ok(state.toasts.length);
});
test('one answer is sufficient; link uses the loaded form ID and published index', () => {
  const {state,context} = harness();
  context.generateWheelFromResponses('abc123',{type:'choice',choices:['A','B']},3,[{answers:{3:'A'}}]);
  assert.deepEqual(state.links,['https://example.test/wheel/#formlive=abc123%3A3']);
});
test('response view offers all types and binds the loaded form ID', () => {
  assert.match(source,/\['text', 'choice', 'checkbox'\]\.includes\(question\.type\)/);
  assert.match(source,/wheelBtn\.disabled = entries\.length === 0/);
  assert.match(source,/generateWheelFromResponses\(formId, question, questionIndex, list\)/);
});
