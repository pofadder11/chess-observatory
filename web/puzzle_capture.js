'use strict';
/* User-triggered capture of rendered puzzle history only. These functions are
 * serialized into the bookmarklet / Shortcut, so they must be self-contained. */
function collectPuzzleHistory(doc, capturedAt) {
 const win=doc.defaultView, path=doc.location.pathname;
 if(!/^https:$/.test(doc.location.protocol)||!/(^|\.)chess\.com$/i.test(doc.location.hostname)||!/^\/stats(?:\/|$)/i.test(path))
  return {rows:[],message:'Open your Chess.com Stats → Puzzles → Recent Puzzles in the browser first.'};
 const tidy=v=>String(v??'').replace(/\s+/g,' ').trim();
 const shown=e=>!!e&&e.getClientRects().length>0&&win.getComputedStyle(e).visibility!=='hidden'&&!e.closest('[hidden],[aria-hidden="true"]');
 const read=e=>tidy(e?.innerText??e?.textContent??'');
 const q=(r,s)=>Array.from(r.querySelectorAll(s)).filter(shown);
 const idFrom=e=>{
  if(!e)return '';
  const data=e.getAttribute('data-puzzle-id');if(/^\d{1,15}$/.test(data||''))return data;
  const href=e.getAttribute('href');if(!href)return '';
  try { const u=new URL(href,doc.baseURI);if(!/(^|\.)chess\.com$/i.test(u.hostname))return '';
   const m=u.pathname.match(/^\/(?:puzzles?\/(?:problem\/)?|tactics\/)(\d{1,15})(?:\/|$)/i);
   return m?m[1]:(/^\/puzzles?\/problem\/?$/i.test(u.pathname)&&/^\d{1,15}$/.test(u.searchParams.get('id')||'')?u.searchParams.get('id'):'');
  }catch{return ''}
 };
 const idIn=e=>idFrom(e)||q(e,'a[href],[data-puzzle-id]').map(idFrom).find(Boolean)||'';
 const result=v=>{
  const s=tidy(v).toLowerCase().replace(/^[\s]*(result|outcome|status)\s*:\s*/,'');
  if(/^(?:puzzle )?(pass(?:ed)?|solved(?: correctly)?|correct(?: answer)?|success(?:ful)?|win|✓|✔|✅|checkmark|check mark)$/.test(s))return 'pass';
  if(/^(?:puzzle )?(fail(?:ed)?(?: to solve)?|incorrect(?: answer)?|wrong(?: answer)?|missed|unsolved|unsuccessful|loss|✗|✘|❌|×|cross mark)$/.test(s))return 'fail';
  return '';
 };
 const metadata=e=>[read(e),e.getAttribute('aria-label'),e.getAttribute('title'),e.getAttribute('alt'),e.getAttribute('data-result'),e.getAttribute('data-status')].map(result).filter(Boolean);
 const status=(e,explicitCell=false)=>{
  if(!e)return '';
  const found=new Set();
  for(const x of [e,...q(e,'span,i,svg,img,[role="img"],[aria-label],[title],[data-result],[data-status]')]){
   // SVG icons can be aria-hidden, but CSS/accessible labels on visible
   // result cells and their parent elements are still usable.
   for(const v of metadata(x))found.add(v);
   const cls=String(x.getAttribute('class')||'').toLowerCase().split(/\s+/);
   for(const c of cls){
    if(/(?:^|[-_])(?:result|outcome|status)[-_](?:pass(?:ed)?|solved|correct|success)(?:$|[-_])/.test(c))found.add('pass');
    if(/(?:^|[-_])(?:result|outcome|status)[-_](?:fail(?:ed)?|incorrect|wrong|missed|unsolved)(?:$|[-_])/.test(c))found.add('fail');
    if(explicitCell&&/^(?:icon[-_])?(?:check(?:mark)?|tick|success|correct)$/.test(c))found.add('pass');
    if(explicitCell&&/^(?:icon[-_])?(?:x|xmark|cross|wrong|incorrect|fail(?:ed)?|close|times)$/.test(c))found.add('fail');
   }
  }
  // Icon font classes on aria-hidden elements are useful only within an
  // explicitly labelled result column, never elsewhere in the page.
  if(explicitCell)for(const x of e.querySelectorAll('[class]')){
   if(!x.getClientRects().length||win.getComputedStyle(x).visibility==='hidden')continue;
   const cls=String(x.getAttribute('class')||'').toLowerCase().split(/\s+/);
   if(cls.some(c=>/^(?:icon[-_])?(?:check(?:mark)?|tick|correct)$/.test(c)))found.add('pass');
   if(cls.some(c=>/^(?:icon[-_])?(?:x|xmark|cross|wrong|incorrect|close|times)$/.test(c)))found.add('fail');
  }
  return found.size===1?[...found][0]:'';
 };
 const labelType=v=>{
  const s=tidy(v).toLowerCase().replace(/[:.]$/,'');
  if(/^(?:result|outcome|status|solved\??|correct\??|success)$/.test(s))return 'result';
  if(/^(?:puzzle|tactic)\s+(?:id|#|number)$/.test(s))return 'puzzle_id';
  if(/^(?:puzzle|tactic)\s+(?:rating|difficulty)$|^difficulty(?: rating)?$/.test(s))return 'difficulty';
  if(/^(?:date(?:\s*(?:&|and)\s*time)?|played(?: at| on)?|attempt(?:ed)?(?: at| on| date)?|timestamp|completed(?: at| on)?)$/.test(s))return 'date';
  if(/^(?:(?:your|my|actual|solve|elapsed|time taken|time spent)(?:\s+time)?|time)(?:\s*\(s(?:ec)?\))?$/.test(s))return 'time_seconds';
  if(/^target(?:\s+time)?(?:\s*\(s(?:ec)?\))?$/.test(s))return 'target_seconds';
  if(/^(?:your rating|my rating|new rating|rating after|player rating|rating after puzzle)$/.test(s))return 'rating_after';
  if(/^(?:theme|themes|motif|motifs|tags)$/.test(s))return 'themes';
  return '';
 };
 const localDay=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 const readDate=v=>{
  const s=tidy(v);
  if(!s)return '';
  if(/^(today|yesterday)$/i.test(s)){const d=new Date(capturedAt);if(s.toLowerCase()==='yesterday')d.setDate(d.getDate()-1);return localDay(d)}
  if(/^\d{4}-\d{2}-\d{2}$/.test(s)){const d=new Date(s);return !isNaN(d)&&d.toISOString().slice(0,10)===s?s:''}
  if(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)){const d=new Date(s);return !isNaN(d)?d.toISOString():''}
  if(/^(?:[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})$/.test(s)){const d=new Date(s);return !isNaN(d)?localDay(d):''}
  return '';
 };
 const rating=v=>/^\d{1,5}$/.test(tidy(v).replace(/,/g,''))&&+tidy(v).replace(/,/g,'')<=10000?+tidy(v).replace(/,/g,''):null;
 const seconds=v=>{
  const s=tidy(v).toLowerCase();
  if(/^\d{1,3}:\d{2}(?::\d{2})?$/.test(s)){const a=s.split(':').map(Number);return a.slice(1).every(x=>x<60)?a.reduce((n,x)=>n*60+x,0):null;}
  const m=s.match(/^(?:(\d+)\s*h(?:ours?)?\s*)?(?:(\d+)\s*m(?:in(?:utes?)?)?\s*)?(?:(\d+(?:\.\d+)?)\s*s(?:ec(?:onds?)?)?)?$/);
  if(m&&(m[1]||m[2]||m[3]))return (+m[1]||0)*3600+(+m[2]||0)*60+(+m[3]||0);
  return null;
 };
 const rowSelector='tr,[role="row"],li,[class*="puzzle-history-row"],[class*="puzzle-history-item"],[class*="puzzle-row"],[class*="puzzle-item"],[class*="recent-puzzle-row"],[class*="recent-puzzles-row"]';
 function headerCells(table){
  const head=q(table,'thead tr,[role="row"]').find(x=>x.querySelector('th,[role="columnheader"]'));
  return head?q(head,'th,[role="columnheader"]').map(read):q(table,'th,[role="columnheader"]').map(read);
 }
 function parseRow(row,headers=[]){
  const cells=Array.from(row.children).filter(shown);
  const vals={puzzle_id:idIn(row),result:'',date:'',difficulty:null,time_seconds:null,target_seconds:null,rating_after:null,themes:''};
  const outcomeSet=new Set();
  const apply=(type,value,element,explicit=false)=>{
   if(!type)return;const s=tidy(value);
   if(type==='result'){const o=(element&&status(element,explicit))||result(s);if(o)outcomeSet.add(o)}
   else if(type==='puzzle_id'){if(!vals.puzzle_id&&/^#?\d{1,15}$/.test(s))vals.puzzle_id=s.replace(/^#/,'')}
   else if(type==='date'){if(!vals.date)vals.date=readDate(element?.querySelector('time[datetime]')?.getAttribute('datetime')||element?.getAttribute('datetime')||s)}
   else if(type==='difficulty'||type==='rating_after'){if(vals[type]==null)vals[type]=rating(s)}
   else if(type==='time_seconds'||type==='target_seconds'){if(vals[type]==null)vals[type]=seconds(s)??(explicit&&/^\d+(?:\.\d+)?$/.test(s)?+s:null)}
   else if(type==='themes'&&!vals.themes)vals.themes=s.slice(0,200);
  };
  cells.forEach((c,i)=>{const label=headers[i]||c.getAttribute('data-label')||c.getAttribute('aria-label')||'';apply(labelType(label),read(c),c,true);
   // An unlabeled leading, non-interactive icon-only cell in a puzzle row
   // can be a result indicator. Never use a color or a signed rating change.
   if(i<2&&!read(c)&&!c.querySelector('a,button,input')&&idIn(row)){const o=status(c,true);if(o)outcomeSet.add(o)}
  });
  // Card/mobile layouts often show label and value together or adjacent.
  for(const e of q(row,'span,div,td,[role="cell"],[role="gridcell"],time,[data-label]')){
   const s=read(e);if(s.length>120)continue;
   const dataLabel=e.getAttribute('data-label');
   if(dataLabel)apply(labelType(dataLabel),s,e,true);
   const m=s.match(/^([^:]{2,40}):\s*(.+)$/);if(m)apply(labelType(m[1]),m[2],e,true);
   const kind=labelType(s);if(kind&&e.nextElementSibling&&shown(e.nextElementSibling))apply(kind,read(e.nextElementSibling),e.nextElementSibling,true);
   if(e.matches('time[datetime]')&&!vals.date)vals.date=readDate(e.getAttribute('datetime'));
  }
  if(!vals.date)for(const c of cells){const d=readDate(read(c));if(d){vals.date=d;break}}
  // Exact outcome words, explicit class labels, or a check/cross in a
  // result cell only. Signed rating differences never imply an outcome.
  const general=status(row);if(general)outcomeSet.add(general);
  if(outcomeSet.size===1)vals.result=[...outcomeSet][0];
  return {...vals,excerpt:read(row).slice(0,250)};
 }
 const tables=q(doc,'table,[role="table"],[role="grid"]');
 const heading=q(doc,'h1,h2,h3,h4,h5,h6,[role="heading"],button,select,[aria-label]').find(e=>/^recent (?:rated )?(?:puzzles|tactics)$/i.test(e.tagName==='SELECT'?read(e.selectedOptions[0]):(e.getAttribute('aria-label')||read(e))));
 if(!heading&&!/\/stats\/(?:puzzles|tactics)(?:\/|$)/i.test(path))return {rows:[],message:'Select Recent Puzzles on your Chess.com puzzle stats page first.'};
 // Tables must have identifiable puzzle information; a generic account
 // statistics table is not a puzzle history table.
 const candidates=[];
 for(const table of tables){
  const headers=headerCells(table),kinds=headers.map(labelType);
  const rows=q(table,'tbody tr,[role="row"],tr').filter(r=>!r.querySelector('th,[role="columnheader"]')&&r.closest('table,[role="table"],[role="grid"]')===table);
  const linked=rows.some(r=>idIn(r));
  if(!linked&&!(kinds.includes('result')&&(kinds.includes('difficulty')||kinds.includes('puzzle_id'))))continue;
  if(!heading&&!linked&&!/\/stats\/(?:puzzles|tactics)(?:\/|$)/i.test(path))continue;
  for(const row of rows)candidates.push({element:row,headers});
 }
 if(!candidates.length){
  // Find actual puzzle links or clearly named rows in rendered cards.
  const linked=q(doc,'a[href],[data-puzzle-id]').filter(e=>idFrom(e));
  for(const link of linked){
   let row=link.closest(rowSelector);
   if(!row){
    row=link;
    for(let p=link.parentElement,n=0;p&&n<5;p=p.parentElement,n++){
     const ids=new Set(q(p,'a[href],[data-puzzle-id]').map(idFrom).filter(Boolean));
     if(ids.size>1||read(p).length>350)break;
     if(read(p).length>read(row).length)row=p;
     if(status(p)&&read(p).length>4)break;
    }
   }
   candidates.push({element:row,headers:[]});
  }
  if(heading){
   let root=heading.parentElement;
   for(let n=0;root&&n<5;n++,root=root.parentElement){
    const rows=q(root,rowSelector).filter(r=>r!==heading&&(/puzzle/i.test(r.className?.toString()||'')||idIn(r))&&read(r).length<350);
    if(rows.length){rows.forEach(element=>candidates.push({element,headers:[]}));break}
   }
  }
 }
 const unique=[];
 for(const c of candidates){
  if(unique.some(x=>x.element===c.element||x.element.contains(c.element)||c.element.contains(x.element)))continue;
  unique.push(c);
 }
 const rows=unique.slice(0,100).map(c=>parseRow(c.element,c.headers)).filter(r=>r.puzzle_id||r.result||r.difficulty!=null||r.date);
 return {rows,message:rows.length?'':"No puzzle-history rows recognised. Select Recent Puzzles, wait for the list to load, then run again. If it still fails, send a screenshot of the list so the importer can be adjusted."};
}
function buildCapturedPuzzleRecords(rows,capturedAt,mode='rated'){
 const records=[],errors=[],counts=new Map();
 const safeNum=(v,min,max)=>{if(v==null||String(v).trim()==='')return null;const n=Number(v);if(!Number.isFinite(n)||n<min||n>max)throw Error('Invalid numeric value');return n};
 for(const [i,r] of rows.entries()){
  if(r.include===false)continue;
  try{
   if(!['pass','fail'].includes(r.result))throw Error('Outcome not confirmed');
   const id=String(r.puzzle_id||'').trim();if(id&&!/^\d{1,15}$/.test(id))throw Error('Invalid puzzle ID');
   const rawDate=String(r.date||'').trim(),day=/^\d{4}-\d{2}-\d{2}$/.test(rawDate);
   const d=new Date(rawDate||capturedAt);if(isNaN(d)||(day&&d.toISOString().slice(0,10)!==rawDate))throw Error('Invalid attempt date');
   if(rawDate&&!day&&!/^\d{4}-\d{2}-\d{2}T/.test(rawDate))throw Error('Use YYYY-MM-DD or ISO timestamp');
   const difficulty=safeNum(r.difficulty,0,10000),time=safeNum(r.time_seconds,0,86400),target=safeNum(r.target_seconds,.1,86400),rating=safeNum(r.rating_after,0,10000);
   if(!id&&!rawDate&&[difficulty,time,target,rating].filter(v=>v!=null).length<2)throw Error('Not enough identifying fields; supply puzzle ID, date or two numeric fields');
   const stamp=rawDate?(day?rawDate:d.toISOString()):'undated';
   // Stable across repeat captures; identical undated attempts with identical
   // visible fields cannot reliably be distinguished across overlapping batches.
   const key='cc:'+JSON.stringify([id,stamp,r.result,difficulty,time,target,rating,mode]);
   const occurrence=(counts.get(key)||0)+1;counts.set(key,occurrence);
   records.push({date:rawDate?(day?rawDate:d.toISOString()):capturedAt,date_precision:rawDate?(day?'day':'datetime'):'observed',observed_at:capturedAt,puzzle_id:id,result:r.result,difficulty,time_seconds:time,target_seconds:target,rating_after:rating,themes:String(r.themes||'').split(/[;|,]/).map(s=>s.trim()).filter(Boolean),mode,attempt_id:key+':'+occurrence});
  }catch(e){errors.push('Row '+(i+1)+': '+e.message)}
 }
 return {source:'chess-observatory-capture',version:1,attempts:records,skipped:errors.length,errors:errors.slice(0,10)};
}
function showPuzzleCapturePreview(collect,build,destination){
 const now=new Date().toISOString(),capture=collect(document,now);
 const old=document.getElementById('observatory-capture-preview');if(old)old.remove();
 const host=document.createElement('div');host.id='observatory-capture-preview';host.style.cssText='position:fixed;inset:0;z-index:2147483647;';document.body.append(host);
 const shadow=host.attachShadow({mode:'open'});
 const style=document.createElement('style');style.textContent=':host{all:initial}*{box-sizing:border-box}main{position:absolute;inset:0;background:#131923;color:#eef3fa;font:16px/1.5 system-ui,sans-serif;overflow:auto;padding:16px 16px 40px}section{max-width:760px;margin:auto}h1{font-size:23px;margin:0 0 6px}p{margin:8px 0;color:#bbc7d5}button,select,input,textarea{font:inherit;color:#eef3fa;background:#263449;border:1px solid #64748b;border-radius:8px;padding:9px;min-width:0}button{cursor:pointer}button.primary{background:#77d8c2;color:#14232b;border-color:#77d8c2;font-weight:700}button:disabled{opacity:.45}header,.actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}header button{margin-left:auto}article{border:1px solid #37475a;border-radius:10px;padding:12px;margin:10px 0;background:#192332}article label{display:block;color:#bfc9d7;font-size:13px}article .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}article .row input{width:20px}article select{flex:1;min-width:135px}article .excerpt{font-size:13px;overflow-wrap:anywhere}summary{cursor:pointer;color:#b9e3db;margin-top:8px}.fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}.fields input{width:100%;font-size:16px}.fields .full{grid-column:1/-1}textarea{width:100%;min-height:100px;overflow-wrap:anywhere}.status{color:#87dfcd;font-weight:650}.warning{color:#f4c37d}.sticky{position:sticky;top:0;background:#131923;padding:8px 0;z-index:1}';shadow.append(style);
 const el=(tag,text,parent)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(parent)parent.append(e);return e};
 const main=el('main',null,shadow),section=el('section',null,main),head=el('header',null,section);
 el('h1','Chess Observatory · capture',head);const close=el('button','Close',head);close.onclick=()=>host.remove();
 if(!capture.rows.length){el('p',capture.message,section);return}
 el('p','Review the visible puzzle rows. Only the records you approve are transferred. Missing dates are marked as capture times, not actual play times.',section);
 const modeLabel=el('label','Puzzle mode ',section),mode=el('select',null,modeLabel);
 for(const [v,l] of [['rated','Rated'],['custom','Custom / unrated'],['rush','Puzzle Rush'],['daily','Daily'],['unknown','Unspecified']]){const o=el('option',l,mode);o.value=v}
 const top=el('div',null,section);top.className='sticky';const status=el('p','',top);status.className='status';const actions=el('div',null,top);actions.className='actions';
 const send=el('button','Open Observatory & review',actions);send.className='primary';const copy=el('button','Copy JSON',actions);
 const list=el('div',null,section),edited=capture.rows.map(r=>({...r,include:!!r.result}));
 const update=()=>{
  const b=build(edited,now,mode.value),pass=b.attempts.filter(r=>r.result==='pass').length;
  status.textContent=b.attempts.length+' ready · '+pass+' passed · '+(b.attempts.length-pass)+' failed · '+(edited.length-b.attempts.length)+' not included'+(b.skipped?' ('+b.skipped+' need correction)':'');
  send.disabled=copy.disabled=!b.attempts.length;return b;
 };
 edited.forEach((r,i)=>{
  const card=el('article',null,list),row=el('div',null,card);row.className='row';
  const include=el('input',null,row);include.type='checkbox';include.checked=r.include;include.setAttribute('aria-label','Include row '+(i+1));
  include.onchange=()=>{r.include=include.checked;update()};
  el('strong',r.puzzle_id?'#'+r.puzzle_id:'Puzzle '+(i+1),row);
  const result=el('select',null,row);result.setAttribute('aria-label','Outcome for puzzle '+(i+1));
  for(const [v,l] of [['','Confirm outcome'],['pass','Passed'],['fail','Failed']]){const o=el('option',l,result);o.value=v}result.value=r.result;
  result.onchange=()=>{r.result=result.value;if(r.result){include.checked=r.include=true}update()};
  const raw=el('p',r.excerpt||'No visible text beyond labelled icons.',card);raw.className='excerpt';
  const detail=el('details',null,card);el('summary','Edit date, rating, time or themes',detail);
  const fields=el('div',null,detail);fields.className='fields';
  const field=(name,label,type='text',full=false)=>{const l=el('label',label,fields);if(full)l.className='full';const input=el('input',null,l);input.type=type;input.value=r[name]??'';if(type==='number'){input.min='0';input.step='any'}input.oninput=()=>{r[name]=input.value;update()};return input};
  field('date','Attempt date / ISO time (blank = captured now)','text',true);
  field('puzzle_id','Puzzle ID');field('difficulty','Puzzle difficulty','number');
  field('time_seconds','Your time, seconds','number');field('target_seconds','Target time, seconds','number');
  field('rating_after','Rating after','number');field('themes','Themes (semicolon separated)','text',true);
 });
 mode.onchange=update;update();
 send.onclick=()=>{const batch=update();if(!batch.attempts.length)return;const payload=encodeURIComponent(JSON.stringify(batch));if(payload.length>85000){status.textContent='Batch too large for a link; use Copy JSON instead.';return}location.assign(destination+'#puzzles-import='+payload)};
 copy.onclick=async()=>{const batch=update(),value=JSON.stringify(batch);try{await navigator.clipboard.writeText(value);status.textContent='Copied. Open Chess Observatory → Puzzles → Paste rows and import.'}catch{
  let input=section.querySelector('textarea');if(!input){input=el('textarea',null,section);input.readOnly=true;input.setAttribute('aria-label','Capture JSON to copy')}input.value=value;input.focus();input.select();status.textContent='Select and copy the JSON shown at the bottom, then paste it in Observatory.';input.scrollIntoView();
 }};
}
const PUZZLE_CAPTURE_DESTINATION='https://pofadder11.github.io/chess-observatory/';
function puzzleBookmarklet(){
 const compact=f=>f.toString().split('\n').map(s=>s.trim()).filter(s=>!s.startsWith('//')).join('\n');
 const code='void ('+compact(showPuzzleCapturePreview)+')('+compact(collectPuzzleHistory)+','+compact(buildCapturedPuzzleRecords)+','+JSON.stringify(PUZZLE_CAPTURE_DESTINATION)+')';
 return 'javascript:'+encodeURI(code).replace(/[?#]/g,c=>encodeURIComponent(c));
}
function puzzleShortcutScript(){
 // The Apple Shortcut returns JSON to Copy to Clipboard. Only rows with an
 // explicit outcome and stable identifying fields are retained.
 return 'const captureTime=new Date().toISOString();\nconst capture=('+collectPuzzleHistory.toString()+')(document,captureTime);\nconst batch=('+buildCapturedPuzzleRecords.toString()+')(capture.rows,captureTime,"rated");\nif(capture.message)batch.message=capture.message;\ncompletion(JSON.stringify(batch));';
}
if(typeof module!=='undefined'&&module.exports)module.exports={collectPuzzleHistory,buildCapturedPuzzleRecords,showPuzzleCapturePreview,puzzleBookmarklet,puzzleShortcutScript};
