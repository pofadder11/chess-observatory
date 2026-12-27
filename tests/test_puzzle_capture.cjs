const test=require('node:test');
const assert=require('node:assert/strict');
const {buildCapturedPuzzleRecords,puzzleBookmarklet,puzzleShortcutScript}=require('../web/puzzle_capture.js');
const {puzzleRecord,puzzleSort}=require('../web/puzzles.js');
const at='2026-12-27T11:00:00.000Z';
test('capture only confirmed outcomes and explicit fields; no sign guessing',()=>{
 const batch=buildCapturedPuzzleRecords([
  {puzzle_id:'42',date:'2026-12-25',result:'pass',difficulty:1700,themes:'Fork; Pin',time_seconds:25,target_seconds:30},
  {puzzle_id:'43',result:'fail',difficulty:1900,time_seconds:52},
  {puzzle_id:'44',result:'-6',difficulty:1800},
  {puzzle_id:'45',result:'pass',include:false},
  {puzzle_id:'46',result:'pass',date:'2026-02-31'},
  {puzzle_id:'47',result:'pass',difficulty:'not a rating'},
  {result:'fail'}
 ],at);
 assert.equal(batch.attempts.length,2);assert.equal(batch.skipped,4);
 assert.equal(batch.attempts[0].date_precision,'day');assert.equal(batch.attempts[1].date_precision,'observed');
 assert.equal(batch.attempts[1].date,at);assert.equal(batch.attempts[1].rating_after,null);
 assert.deepEqual(batch.attempts[0].themes,['Fork','Pin']);
 const rebuilt=batch.attempts.map(puzzleRecord);assert.equal(rebuilt[1].date_precision,'observed');assert.equal(rebuilt[1].observed_at,at);
 assert.equal(puzzleSort(rebuilt)[0].puzzle_id,'43');
});
test('repeat captures generate stable identities while distinguishing visible repeat attempts',()=>{
 const rows=[{puzzle_id:'12',result:'fail',difficulty:'1600',time_seconds:32},{puzzle_id:'12',result:'fail',difficulty:'1600',time_seconds:35},{puzzle_id:'12',result:'fail',difficulty:'1600',time_seconds:32}];
 const one=buildCapturedPuzzleRecords(rows,at).attempts;
 const two=buildCapturedPuzzleRecords(rows,'2026-12-28T12:30:00.000Z').attempts;
 assert.deepEqual(one.map(r=>r.attempt_id),two.map(r=>r.attempt_id));
 assert.equal(new Set(one.map(r=>r.attempt_id)).size,3);
});
test('self-contained bookmarklet and Shortcut are valid JavaScript, no network or cookie access',()=>{
 const bookmark=puzzleBookmarklet(),shortcut=puzzleShortcutScript();
 assert.ok(bookmark.startsWith('javascript:'));assert.doesNotThrow(()=>new Function(decodeURIComponent(bookmark.slice(11))));
 assert.doesNotThrow(()=>new Function(shortcut));assert.match(shortcut,/completion\(JSON\.stringify\(batch\)\)/);
 for(const code of [decodeURIComponent(bookmark.slice(11)),shortcut]){
  assert.doesNotMatch(code,/document\.cookie|localStorage|sessionStorage|\bfetch\s*\(|XMLHttpRequest/);
 }
});

// Minimal rendered-DOM fixture for collector tests, with CSS selectors used by
// the collector. No authenticated account or live website needed in CI.
const {collectPuzzleHistory}=require('../web/puzzle_capture.js');
function node(tag,attrs={},text='',children=[]){
 const e={tagName:tag.toUpperCase(),attrs,text,children,parentElement:null,className:attrs.class||'',
  getAttribute(k){return this.attrs[k]??null},
  getClientRects(){return this.attrs.hidden===undefined?[{}]:[]},
  get innerText(){return [this.text,...children.map(c=>c.innerText)].filter(Boolean).join(' ')},
  get textContent(){return this.innerText},
  get nextElementSibling(){const a=this.parentElement?.children||[];return a[a.indexOf(this)+1]||null},
  get selectedOptions(){return this.children.filter(c=>c.attrs.selected!==undefined)},
  matches(selector){return selector.split(',').some(s=>{
    const parts=s.trim().split(/\s+/);let cur=this;
    const match=(v,t)=>{const m=t.match(/^([a-z0-9-]+)?(.*)$/i);if(m[1]&&v.tagName!==m[1].toUpperCase())return false;
     for(const a of m[2].matchAll(/\[([^=\]*]+)(\*?=)?(?:"([^"]*)")?\]/g)){const val=v.getAttribute(a[1]);if(val===null)return false;if(a[2]==='='&&val!==a[3])return false;if(a[2]==='*='&&!String(val).includes(a[3]))return false}return true};
    if(!match(cur,parts.pop()))return false;
    while(parts.length){const p=parts.pop();cur=cur.parentElement;while(cur&&!match(cur,p))cur=cur.parentElement;if(!cur)return false}return true
  })},
  closest(s){for(let p=this;p;p=p.parentElement)if(p.matches(s))return p;return null},
  contains(v){for(let p=v;p;p=p.parentElement)if(p===this)return true;return false},
  querySelectorAll(s){return this.children.flatMap(c=>[...(c.matches(s)?[c]:[]),...c.querySelectorAll(s)])},
  querySelector(s){return this.querySelectorAll(s)[0]||null}
 };
 children.forEach(c=>c.parentElement=e);return e;
}
function fixture(children){const doc=node('html',{},'',children);doc.location=new URL('https://www.chess.com/stats/puzzles/ttauell');doc.baseURI=String(doc.location);doc.defaultView={getComputedStyle:()=>({visibility:'visible'})};return doc}
test('rendered history table: explicit icons, dates, target times, unknown status and unrelated tables',()=>{
 const th=v=>node('th',{},v),td=(v='',children=[])=>node('td',{},v,children),tr=(...c)=>node('tr',{},'',c);
 const link=id=>node('a',{href:'/puzzles/problem/'+id},'#'+id);
 const doc=fixture([node('h2',{},'Recent Puzzles'),node('table',{},'',[node('thead',{},'',[tr(...['Result','Date','Puzzle Rating','Your Time','Target Time','Rating Change','Puzzle ID','Themes'].map(th))]),node('tbody',{},'',[tr(td('',[node('span',{'aria-label':'Correct'},'✓')]),td('Dec 26, 2026'),td('1700'),td('0:25'),td('30s'),td('+5'),td('',[link(111)]),td('Fork; Pin')),tr(td('',[node('span',{class:'icon-checkmark','aria-hidden':'true'},'')]),td(''),td('1800'),td('2m 6s'),td('60s'),td('-9'),td('',[link(222)]),td('Back rank')),tr(td('?'),td('Yesterday'),td('1850'),td('0:51'),td('30s'),td('-8'),td('',[link(333)]),td())])]),node('table',{},'',[tr(th('Other rating')),tr(td('2000'))])]);
 const capture=collectPuzzleHistory(doc,at);
 assert.equal(capture.rows.length,3);
 assert.deepEqual(capture.rows.map(r=>r.result),['pass','pass','']);
 assert.equal(capture.rows[0].puzzle_id,'111');
 assert.equal(capture.rows[0].difficulty,1700);
 assert.equal(capture.rows[0].date,'2026-12-26');
 assert.equal(capture.rows[1].time_seconds,126);
 assert.equal(capture.rows[1].target_seconds,60);
 assert.equal(capture.rows[2].rating_after,null);
});
test('mobile card from linked row: exact result only, labelled rating and time',()=>{
 const doc=fixture([node('h2',{},'Recent Puzzles'),node('div',{},'',[node('div',{class:'puzzle-history-row'},'',[node('a',{href:'/puzzles/problem/151'},'151'),node('span',{'aria-label':'Puzzle failed'},'✗'),node('span',{},'Puzzle rating: 1900'),node('span',{},'Your time: 50s')])])]);
 const capture=collectPuzzleHistory(doc,at);
 assert.equal(capture.rows.length,1);assert.equal(capture.rows[0].result,'fail');assert.equal(capture.rows[0].difficulty,1900);assert.equal(capture.rows[0].time_seconds,50);
 const bad=fixture([]);bad.location=new URL('https://example.com/stats/puzzles/ttauell');assert.equal(collectPuzzleHistory(bad,at).rows.length,0);
});
