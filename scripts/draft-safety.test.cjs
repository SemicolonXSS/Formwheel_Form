const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../assets/app.js'), 'utf8');
const marker = "  if (window.location.hash.startsWith('#respond=')) {";
const end = source.lastIndexOf(marker);
assert.ok(end > 0);
const harness = source.slice(0, end) + `
  globalThis.formTest = {load, loadFromLink, save, copyLink, getFormData};
})();`;
const draft = (title, questions = [{text:'질문',type:'choice',choices:['가','나']}]) =>
  ({title,description:'설명',questions});
function setup(raw) {
  const elements = new Map(), records = new Map();
  if (raw !== undefined) records.set('formwheel_form', raw);
  let inaccessible = false, confirm = true;
  function element() { return {value:'',textContent:'',classList:{add(){},remove(){}},addEventListener(){},focus(){},select(){}}; }
  const document = {
    querySelector(key){ if (!elements.has(key)) elements.set(key, element()); return elements.get(key); },
    addEventListener(){}, execCommand(){return false;}
  };
  const context = {
    document, navigator:{clipboard:{writeText:async()=>{throw Error('denied')}}},
    window:{location:{href:'https://example.test/',hash:''},addEventListener(){},confirm:()=>confirm},
    localStorage:{
      getItem(k){if(inaccessible)throw Error('blocked'); return records.get(k)??null;},
      setItem(k,v){if(inaccessible)throw Error('blocked');records.set(k,v);},
      removeItem(k){if(inaccessible)throw Error('blocked');records.delete(k);}
    },
    encodeURIComponent, decodeURIComponent, escape, unescape, atob, btoa,
    setTimeout(){}, clearTimeout(){}, console
  };
  vm.runInNewContext(harness, context);
  return {api:context.formTest, records, document, context,
    denyStorage(){inaccessible=true}, decline(){confirm=false}, accept(){confirm=true},
    link(value){context.window.location.hash='#form='+Buffer.from(JSON.stringify(value),'utf8').toString('base64');}
  };
}
(async()=>{
  const old = JSON.stringify(draft('기존'));
  const t = setup(old);
  t.api.load();
  t.link(draft('공유 링크'));
  t.api.loadFromLink();
  assert.equal(t.api.getFormData().title,'공유 링크');
  assert.equal(t.records.get('formwheel_form'),old);
  assert.equal(t.api.save(false),false);
  assert.equal(t.records.get('formwheel_form'),old);
  t.decline();
  assert.equal(t.api.save(true),false);
  assert.equal(t.records.get('formwheel_form'),old);
  t.accept();
  assert.equal(t.api.save(true),true);
  assert.equal(JSON.parse(t.records.get('formwheel_form')).title,'공유 링크');
  const malformed=setup(old);
  malformed.api.load();
  malformed.link(draft('잘못된 링크',[null]));
  malformed.api.loadFromLink();
  assert.equal(malformed.api.getFormData().title,'기존');
  assert.equal(malformed.records.get('formwheel_form'),old);
  const broken=setup('{broken');
  broken.api.load();
  assert.equal(broken.records.get('formwheel_form'),'{broken');
  const blocked=setup(old);
  blocked.denyStorage();
  assert.doesNotThrow(()=>blocked.api.load());
  blocked.link(draft('저장소 제한'));
  blocked.api.loadFromLink();
  assert.equal(blocked.api.getFormData().title,'저장소 제한');
  assert.equal(blocked.api.save(true),false);
  const empty=setup(JSON.stringify(draft('빈 초안',[])));
  empty.api.load();
  assert.equal(empty.api.getFormData().questions.length,0);
  await t.api.copyLink();
  assert.match(t.document.querySelector('#toast').textContent,/자동 복사에 실패/);
  t.document.execCommand=()=>true;
  await t.api.copyLink();
  assert.match(t.document.querySelector('#toast').textContent,/복사됐어요/);
  t.document.execCommand=()=>{throw Error('blocked')};
  await t.api.copyLink();
  assert.match(t.document.querySelector('#toast').textContent,/자동 복사에 실패/);
  console.log('PASS: draft preservation, explicit overwrite, malformed data, blocked storage, empty draft, clipboard fallback');
})().catch(error=>{console.error(error);process.exitCode=1});
