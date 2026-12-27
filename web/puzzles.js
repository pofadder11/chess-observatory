'use strict';
// Public statistics and private attempt records are deliberately separate.
const PUZZLE_STORAGE='chess-observatory-puzzle-attempts-v1';
const puzzleModes=['rated','custom','rush','daily','unknown'];
let puzzleAttempts=[], lichessPublished=[], lichessSync=null, lichessLoading=false, puzzlePublic=null, puzzlePublicVersion='', puzzleLoading=false, puzzleStorageOk=true;
const puzzleNorm=s=>String(s??'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
const puzzleAliases={
 date:['date','datetime','timestamp','attemptdate','playedat','timeofattempt'],
 puzzle_id:['puzzleid','id','puzzle','problemid'],
 result:['result','outcome','status','success','solved','passed'],
 difficulty:['difficulty','puzzlerating','rating','problempuzzlerating'],
 themes:['themes','theme','tags','motifs','motif'],
 time_seconds:['timeseconds','mytime','yourtime','time','solvetime','mytimeseconds'],
 target_seconds:['targetseconds','targettime','target','targettimeseconds'],
 rating_after:['ratingafter','myrating','playerrating','newrating','userrating'],
 mode:['mode','puzzlemode','type'],
 attempt_id:['attemptid','recordid'],
 date_precision:['dateprecision'],
 observed_at:['observedat'],
 provider:['provider','platform'],
 moves_correct:['movescorrect','correctmoves'],
 moves_total:['movestotal','totalmoves'],
 rating_delta:['ratingdelta','ratingchange'],
 source:['source'],
 source_order:['sourceorder'],
 fen:['fen'],
 solution:['solution'],
 last_move:['lastmove']
};
function puzzleValue(obj,field){
 const keys=puzzleAliases[field];for(const [k,v] of Object.entries(obj))if(keys.includes(puzzleNorm(k)))return v;
 return undefined;
}
function puzzleOutcome(v){
 const x=String(v??'').trim().toLowerCase();
 if(['pass','passed','correct','solved','success','win','true','yes','1','✓','✔','✅'].includes(x))return 'pass';
 if(['fail','failed','incorrect','missed','unsolved','loss','false','no','0','✗','✘','❌','×'].includes(x))return 'fail';
 throw Error('Outcome must explicitly say passed or failed.');
}
function puzzleNum(v,name,max=10000,min=0){
 if(v===null||v===undefined||String(v).trim()==='')return null;
 const n=Number(String(v).replace(/\s/g,''));
 if(!Number.isFinite(n)||n<min||n>max)throw Error(name+' is out of range.');
 return n;
}
function puzzleSeconds(v,name,min=0){
 if(v===null||v===undefined||String(v).trim()==='')return null;
 const x=String(v).trim();
 if(/^\d+:\d{1,2}(?::\d{1,2})?$/.test(x)){const parts=x.split(':').map(Number);if(parts.slice(1).some(n=>n>=60))throw Error('Invalid '+name+'.');return puzzleNum(parts.reduce((a,b)=>a*60+b,0),name,86400,min);}
 if(/^\d+(?:\.\d+)?\s*s(?:ec(?:onds?)?)?$/i.test(x))return puzzleNum(parseFloat(x),name,86400,min);
 return puzzleNum(x,name,86400,min);
}
function puzzleDate(v){
 const s=String(v??'').trim();if(!s)throw Error('Missing attempt date.');
 // ISO dates/timestamps or a date with a written month; never guess ambiguous slash dates.
 if(!/^\d{4}-\d{2}-\d{2}(?:[T ].*)?$/.test(s)&&!/[a-z]{3,}/i.test(s))throw Error('Use YYYY-MM-DD or an ISO timestamp.');
 const d=new Date(s);if(!Number.isFinite(d.getTime()))throw Error('Invalid attempt date.');
 if(/^\d{4}-\d{2}-\d{2}$/.test(s)&&d.toISOString().slice(0,10)!==s)throw Error('Invalid attempt date.');
 return d.toISOString();
}
function puzzleRecord(raw){
 const field=k=>puzzleValue(raw,k);
 const provider=String(field('provider')||'chess.com').toLowerCase().trim();
 if(!['chess.com','lichess'].includes(provider))throw Error('Unknown puzzle platform.');
 const id=String(field('puzzle_id')??'').trim();
 if(id&&!(provider==='lichess'?/^[A-Za-z0-9]{5}$/:/^\d{1,15}$/).test(id))throw Error('Invalid puzzle ID for '+provider+'.');
 const t=field('themes'),themes=[...new Set((Array.isArray(t)?t:String(t??'').split(/[;|,]/)).map(x=>String(x).trim().toLowerCase()).filter(Boolean).map(x=>x.slice(0,80)))].slice(0,20);
 let mode=String(field('mode')??'unknown').trim().toLowerCase();
 if(['learning','unrated','custom puzzles'].includes(mode))mode='custom';if(['puzzle rush','puzzle_rush'].includes(mode))mode='rush';
 if(!puzzleModes.includes(mode))mode='unknown';
 const rec={date:puzzleDate(field('date')),puzzle_id:id,result:puzzleOutcome(field('result')),difficulty:puzzleNum(field('difficulty'),'Difficulty'),themes,time_seconds:puzzleSeconds(field('time_seconds'),'Your time'),target_seconds:puzzleSeconds(field('target_seconds'),'Target time',.1),rating_after:puzzleNum(field('rating_after'),'Rating after'),mode,provider};
 rec.moves_correct=puzzleNum(field('moves_correct'),'Correct moves',100);
 rec.moves_total=puzzleNum(field('moves_total'),'Solution moves',100,1);
 if([rec.moves_correct,rec.moves_total].some(v=>v!=null&&!Number.isInteger(v))||(rec.moves_correct!=null&&(rec.moves_total==null||rec.moves_correct>rec.moves_total)))throw Error('Invalid move counts.');
 rec.rating_delta=puzzleNum(field('rating_delta'),'Rating change',1000,-1000);
 rec.source_order=puzzleNum(field('source_order'),'Source order',1000000,0);
 rec.source=String(field('source')||'').slice(0,100);
 if(provider==='lichess'){
  rec.fen=String(field('fen')||'').slice(0,200);
  const solution=field('solution');rec.solution=Array.isArray(solution)?solution.filter(m=>typeof m==='string'&&/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)).slice(0,100):[];
  rec.last_move=String(field('last_move')||'').slice(0,8);
 }
 const explicit=String(field('attempt_id')??'').trim();
 rec.date_precision=field('date_precision')==='observed'?'observed':field('date_precision')==='day'||/^\d{4}-\d{2}-\d{2}$/.test(String(field('date')??'').trim())?'day':'datetime';
 if(field('observed_at'))rec.observed_at=puzzleDate(field('observed_at'));
 rec.attempt_id=explicit?explicit.slice(0,2500):'row:'+JSON.stringify([rec.date,rec.puzzle_id,rec.result,rec.difficulty,rec.time_seconds,rec.target_seconds,rec.rating_after,rec.mode,rec.themes,...(provider==='lichess'?[provider]:[])]);
 return rec;
}
function parsePuzzleRows(input){
 let text=String(input??'').replace(/^\uFEFF/,'').trim();if(!text)throw Error('Paste or choose an attempt file first.');
 if(text.startsWith('[')||text.startsWith('{')){
  const doc=JSON.parse(text),rows=Array.isArray(doc)?doc:doc.attempts;if(!Array.isArray(rows))throw Error('JSON must contain an attempts array.');return rows;
 }
 // CSV / TSV including quoted commas, quoted newlines, and escaped quotes.
 const delimiter=text.split(/\r?\n/,1)[0].includes('\t')?'\t':',',rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
  else if(c===delimiter&&!quoted){row.push(cell);cell=''}
  else if((c==='\r'||c==='\n')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell=''}
  else cell+=c;
 }
 if(quoted)throw Error('Unclosed quoted field.');row.push(cell);if(row.some(x=>x.trim()))rows.push(row);
 if(rows.length<2)throw Error('Include the header and at least one attempt.');
 const headers=rows.shift().map(x=>x.trim());
 if(!headers.some(x=>puzzleAliases.date.includes(puzzleNorm(x)))||!headers.some(x=>puzzleAliases.result.includes(puzzleNorm(x))))throw Error('Header must include date and result (or outcome).');
 return rows.map((values,i)=>{if(values.length!==headers.length)return {_parseError:'Row '+(i+2)+' has the wrong number of columns.'};return Object.fromEntries(headers.map((h,j)=>[h,values[j]]))});
}
const puzzleRate=rs=>rs.length?100*rs.filter(r=>r.result==='pass').length/rs.length:null;
const puzzleMed=values=>{const xs=values.filter(Number.isFinite).sort((a,b)=>a-b);if(!xs.length)return null;const m=Math.floor(xs.length/2);return xs.length%2?xs[m]:(xs[m-1]+xs[m])/2};
function puzzleGroups(rows,fn){const m=new Map();for(const r of rows){const k=fn(r);if(k==null)continue;if(!m.has(k))m.set(k,[]);m.get(k).push(r)}return m;}
function puzzleThemeGroups(rows){const m=new Map();for(const r of rows)for(const t of new Set(r.themes)){if(!m.has(t))m.set(t,[]);m.get(t).push(r)}return [...m].sort((a,b)=>b[1].filter(r=>r.result==='fail').length-a[1].filter(r=>r.result==='fail').length||b[1].length-a[1].length||a[0].localeCompare(b[0]));}
function mergedPuzzleAttempts(local,published){
 const rows=new Map(published.map(r=>[r.attempt_id,r]));
 // Preserve extra locally imported fields without counting the same attempt twice.
 for(const r of local)rows.set(r.attempt_id,r);
 return [...rows.values()];
}
function puzzleSort(rows){return [...rows].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)||(Date.parse(b.observed_at||b.date)-Date.parse(a.observed_at||a.date))||((a.source===b.source&&a.source_order!=null&&b.source_order!=null)?b.source_order-a.source_order:0))}
function puzzleProgress(rows){
 const known=rows.filter(r=>r.moves_correct!=null&&r.moves_total!=null),failed=known.filter(r=>r.result==='fail');
 return {known,failed,first:failed.filter(r=>r.moves_correct===0).length,bands:[...puzzleGroups(rows,r=>r.moves_total)].sort((a,b)=>a[0]-b[0])};
}
function lichessActivityRows(ndjson){
 return String(ndjson).split(/\r?\n/).filter(l=>l.trim()).map(line=>{
  const a=JSON.parse(line),p=a.puzzle;
  if(!p||typeof a.win!=='boolean'||!Number.isSafeInteger(a.date)||!Array.isArray(p.themes)||!Array.isArray(p.solution)||typeof p.id!=='string'||!p.id||!Number.isFinite(p.rating))throw Error('Unexpected Lichess history format.');
  return puzzleRecord({date:new Date(a.date).toISOString(),puzzle_id:p.id,result:a.win?'pass':'fail',difficulty:p.rating,themes:p.themes,provider:'lichess',source:'lichess-api',mode:'unknown',moves_total:Math.ceil(p.solution.length/2)||null,fen:p.fen,solution:p.solution,last_move:p.lastMove,attempt_id:'lichess:'+a.date+':'+p.id});
 });
}
async function importLichessActivity(){
 const input=$('lichess-token'),button=$('lichess-import'),status=$('lichess-status'),token=input.value.trim();
 if(!token){status.textContent='Paste a read-only Lichess token first.';return}
 input.value='';button.disabled=true;status.textContent='Checking the Lichess account…';
 const headers={'Authorization':'Bearer '+token,'Accept':'application/json'};
 const request=async(url,accept)=>{
  const res=await fetch(url,{headers:{...headers,Accept:accept},cache:'no-store',credentials:'omit',redirect:'error'});
  if(res.status===401||res.status===403)throw Error('Token rejected. Check that Read puzzle activity is enabled.');
  if(res.status===429)throw Error('Lichess rate limit reached. Wait at least one minute before retrying.');
  if(!res.ok)throw Error('Lichess request failed (HTTP '+res.status+').');
  return res;
 };
 try{
  const account=await (await request('https://lichess.org/api/account','application/json')).json();
  if(String(account.id||account.username||'').toLowerCase()!=='slanqui')throw Error('This token belongs to another account; expected slanqui.');
  status.textContent='Fetching latest puzzle history for '+account.username+'…';
  const r=await request('https://lichess.org/api/puzzle/activity?max=1000','application/x-ndjson');
  const rows=lichessActivityRows(await r.text());
  $('puzzle-filter-provider').value='lichess';$('puzzle-filter-mode').value='all';$('puzzle-filter-theme').value='all';$('puzzle-filter-sample').value='all';
  if(!rows.length){status.textContent='No puzzle activity returned for this account.';renderPuzzleAnalysis();return}
  const success=puzzleImport(rows);
  status.textContent=(success?'Received ':'Import incomplete: received ')+rows.length+' Lichess records. '+$('puzzle-import-status').textContent+' Token cleared.';
 }catch(e){status.textContent=e instanceof TypeError?'Connection failed. Check your network and try again.':e.message}
 finally{button.disabled=false}
}
function puzzleLink(id,provider='chess.com'){return provider==='lichess'?(/^[A-Za-z0-9]{5}$/.test(id)?'https://lichess.org/training/'+id:null):(/^\d{1,15}$/.test(id)?'https://www.chess.com/puzzles/problem/'+id:null);}
function puzzleModeName(mode){return ({rated:'Rated',custom:'Custom',rush:'Rush',daily:'Daily',unknown:'Unspecified'})[mode]||'Unspecified';}
const puzzleDateDisplay=r=>r.date_precision==='observed'?'Captured '+new Date(r.date).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'}):r.date_precision==='day'?new Date(r.date).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):new Date(r.date).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'});
const puzzlePcent=v=>v==null?'—':fmt(v)+'%';
const puzzleTime=v=>v==null?'—':fmt(v,1)+'s';
function puzzleSetStatus(msg,error=false){$('puzzle-import-status').textContent=msg;$('puzzle-import-status').classList.toggle('negative',error)}
function puzzleSave(next){
 try{localStorage.setItem(PUZZLE_STORAGE,JSON.stringify(next));puzzleAttempts=next;puzzleStorageOk=true;return true}catch{puzzleStorageOk=false;puzzleSetStatus('Could not save to browser storage. Export existing records before clearing browser data.',true);return false}
}
function puzzleImport(rawRows){
 if(rawRows.length>20000)throw Error('Import at most 20,000 rows at a time.');
 const next=[...puzzleAttempts],keys=new Set(next.map(r=>r.attempt_id)),errors=[];let added=0,duplicates=0;
 for(const [i,raw] of rawRows.entries()){
  try{if(!raw||typeof raw!=='object'||raw._parseError)throw Error(raw?._parseError||'Invalid record.');
   const rec=puzzleRecord(raw);
   if(keys.has(rec.attempt_id)){duplicates++;continue}
   keys.add(rec.attempt_id);next.push(rec);added++;
  }catch(e){errors.push('Attempt '+(i+1)+': '+e.message)}
 }
 if(added&&!puzzleSave(next))return false;
 puzzleSetStatus(added+' added · '+duplicates+' duplicates skipped · '+errors.length+' rejected.'+(errors.length?' '+errors.slice(0,3).join(' '):''),errors.length>0);
 renderPuzzleAnalysis();return errors.length===0;
}
let stagedPuzzleCapture=[],captureScrollPending=false;
function puzzleImportInput(text){
 const s=String(text??'').trim();
 if(s.startsWith('{')){let doc;try{doc=JSON.parse(s)}catch{throw Error('Invalid JSON.');}if(doc?.source==='chess-observatory-capture'){stagePuzzleCapture(doc);return}}
 puzzleImport(parsePuzzleRows(s));
}
function stagePuzzleCapture(doc){
 if(doc?.source!=='chess-observatory-capture'||doc.version!==1||!Array.isArray(doc.attempts)||doc.attempts.length>100)throw Error('Unrecognised or oversized capture batch.');
 const records=[],known=new Set(puzzleAttempts.map(r=>r.attempt_id));let rejected=0;
 for(const raw of doc.attempts){try{const r=puzzleRecord(raw);const duplicate=known.has(r.attempt_id);known.add(r.attempt_id);records.push({r,duplicate})}catch{rejected++}}
 stagedPuzzleCapture=records;
 const add=records.filter(x=>!x.duplicate),passed=add.filter(x=>x.r.result==='pass').length;
 const skipped=Number.isSafeInteger(doc.skipped)&&doc.skipped>0?Math.min(doc.skipped,100):0;
 const message=typeof doc.message==='string'?doc.message.slice(0,300):'';
 $('capture-review-summary').textContent=add.length+' new · '+passed+' passed · '+(add.length-passed)+' failed · '+(records.length-add.length)+' duplicates · '+(skipped+rejected)+' unrecognised or rejected.'+(message?' '+message:'');
 $('capture-review-rows').innerHTML=records.map(({r,duplicate},i)=>'<tr class="'+(duplicate?'capture-duplicate':'')+'"><td><input type="checkbox" data-capture-index="'+i+'" aria-label="Include captured row '+(i+1)+'" '+(duplicate?'disabled':'checked')+'></td><td>'+esc(puzzleDateDisplay(r))+'</td><td>'+esc(r.puzzle_id?'#'+r.puzzle_id:'—')+'</td><td><span class="puzzle-outcome '+r.result+'">'+(r.result==='pass'?'Passed':'Failed')+'</span>'+(duplicate?' · duplicate':'')+'</td><td>'+fmt(r.difficulty,0)+'</td><td>'+puzzleTime(r.time_seconds)+'</td><td>'+esc(r.themes.join('; ')||'—')+'</td></tr>').join('');
 $('capture-review-save').disabled=!add.length;$('puzzle-capture-review').classList.remove('hidden');
 captureScrollPending=true;scrollStagedPuzzleCapture();
}
function scrollStagedPuzzleCapture(){
 if(captureScrollPending&&!$('puzzles-view').classList.contains('hidden')){captureScrollPending=false;requestAnimationFrame(()=>$('puzzle-capture-review').scrollIntoView({block:'start',behavior:'smooth'}))}
}
function acceptPuzzleCaptureLink(){
 if(!location.hash.startsWith('#puzzles-import='))return false;
 const payload=location.hash.slice('#puzzles-import='.length);
 // Fragments aren't sent to the server. Remove the transfer data immediately
 // so it isn't retained in the visible address or copied by accident.
 history.replaceState(null,'','#puzzles');
 try{if(payload.length>85000)throw Error('Capture link is too large. Use the clipboard import.');stagePuzzleCapture(JSON.parse(decodeURIComponent(payload)))}
 catch(e){puzzleSetStatus('Could not read capture: '+e.message,true)}
 return true;
}
function initPuzzleCaptureUI(){
 const code=$('capture-code'),message=$('capture-copy-status');
 const copy=async (value,kind)=>{
  code.value=value;
  try{await navigator.clipboard.writeText(value);message.textContent=kind+' copied.';code.classList.add('hidden')}
  catch{code.classList.remove('hidden');code.focus();code.select();message.textContent='Select and copy the code below manually.'}
 };
 const bookmark=puzzleBookmarklet();
 $('capture-copy-bookmarklet').onclick=()=>copy(bookmark,'Capture bookmark');
 $('capture-drag').href=bookmark;$('capture-drag').onclick=e=>{e.preventDefault();copy(bookmark,'Capture bookmark')};
 $('capture-copy-shortcut').onclick=()=>copy(puzzleShortcutScript(),'Shortcut script');
 $('capture-review-save').onclick=()=>{
  const rows=[...$('capture-review-rows').querySelectorAll('input:checked')].map(e=>stagedPuzzleCapture[Number(e.dataset.captureIndex)]?.r).filter(Boolean);
  if(!rows.length){puzzleSetStatus('Select at least one new attempt.',true);return}
  if(puzzleImport(rows)){$('puzzle-capture-review').classList.add('hidden');stagedPuzzleCapture=[];captureScrollPending=false;$('puzzle-paste').value='';$('puzzle-import-status').scrollIntoView({block:'nearest'})}
 };
 $('capture-review-cancel').onclick=()=>{$('puzzle-capture-review').classList.add('hidden');stagedPuzzleCapture=[]};
 acceptPuzzleCaptureLink();
}
function puzzleDownload(name,type,value){const url=URL.createObjectURL(new Blob([value],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function puzzleDateInput(){const d=new Date(),localTime=new Date(d.getTime()-d.getTimezoneOffset()*60000);$('puzzle-date').value=localTime.toISOString().slice(0,16)}
function initPuzzlePage(){
 try{const raw=localStorage.getItem(PUZZLE_STORAGE);if(raw){const parsed=JSON.parse(raw);puzzleAttempts=Array.isArray(parsed)?parsed.map(puzzleRecord):[]}}
 catch{puzzleStorageOk=false;puzzleSetStatus('Previous puzzle records could not be loaded. Keep a backup before editing.',true)}
 puzzleDateInput();
 $('puzzle-log-form').onsubmit=e=>{e.preventDefault();const val=id=>$(id).value;
  try{
   const row={date:val('puzzle-date'),puzzle_id:val('puzzle-id'),result:val('puzzle-result'),difficulty:val('puzzle-difficulty'),themes:val('puzzle-themes'),time_seconds:val('puzzle-time'),target_seconds:val('puzzle-target'),rating_after:val('puzzle-rating'),mode:val('puzzle-mode')};
   if(puzzleImport([row])){['puzzle-id','puzzle-difficulty','puzzle-themes','puzzle-time','puzzle-target'].forEach(id=>$(id).value='');puzzleDateInput()}
  }catch(e){puzzleSetStatus(e.message,true)}
 };
 $('puzzle-import-paste').onclick=()=>{try{puzzleImportInput($('puzzle-paste').value)}catch(e){puzzleSetStatus(e.message,true)}};
 $('puzzle-file').onchange=async()=>{const f=$('puzzle-file').files[0];if(!f)return;try{if(f.size>5*1024*1024)throw Error('Choose a file smaller than 5 MB.');puzzleImportInput(await f.text())}catch(e){puzzleSetStatus(e.message,true)}finally{$('puzzle-file').value=''}};
 $('puzzle-template').onclick=()=>puzzleDownload('chess-puzzle-attempt-template.csv','text/csv;charset=utf-8','date,puzzle_id,result,difficulty,themes,time_seconds,target_seconds,rating_after,mode,attempt_id\n');
 $('puzzle-export').onclick=()=>puzzleDownload('chess-puzzle-attempts.json','application/json',JSON.stringify({version:1,attempts:puzzleAttempts},null,2));
 $('lichess-import').onclick=importLichessActivity;
 $('lichess-reload').onclick=()=>loadLichessSync(true);
 $('lichess-token').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();importLichessActivity()}};
 ['puzzle-filter-provider','puzzle-filter-mode','puzzle-filter-sample','puzzle-filter-theme'].forEach(id=>$(id).onchange=renderPuzzleAnalysis);
 initPuzzleCaptureUI();
 renderPuzzleAnalysis();
}
async function loadLichessSync(force=false){
 if(lichessLoading)return;
 lichessLoading=true;
 try{
  const response=await fetch(dataUrl('data/lichess_stats.json',force),{cache:'no-store'});
  if(!response.ok)throw Error('No published sync yet.');
  const data=await response.json();
  if(data.version!==1||data.username!=='slanqui')throw Error('Unexpected sync format.');
  const records=Array.isArray(data.attempts)?data.attempts.map(puzzleRecord):[];
  if(records.some(r=>r.provider!=='lichess'))throw Error('Unexpected platform in sync.');
  lichessSync=data;lichessPublished=records;
  renderLichessSync();renderPuzzleAnalysis();
 }catch(e){
  if(lichessSync)renderLichessSync();
  else $('lichess-sync-status').textContent='Automatic puzzle sync has not been published yet. Add the read-only token as a GitHub Actions secret to activate it.';
 }finally{lichessLoading=false}
}
function renderLichessSync(){
 const p=lichessSync||{},s=p.summary||{};
 const state=p.state==='ok'?'Last successful sync: '+new Date(p.last_success).toLocaleString():p.state==='unconfigured'?'Waiting for LICHESS_PUZZLE_TOKEN in GitHub Actions secrets.':p.state==='error'?'Last sync failed ('+(p.error||'API issue')+'); previous data retained.':'Awaiting sync.';
 $('lichess-sync-status').textContent=state+(p.state!=='ok'&&p.last_success?' Last success: '+new Date(p.last_success).toLocaleString():'')+(p.state==='ok'&&Date.now()-Date.parse(p.last_success)>90*60*1000?' · Sync overdue':'');
 const has=Number.isFinite(s.attempts),rate=has&&s.attempts?100*s.passed/s.attempts:null;
 $('lichess-sync-kpis').innerHTML=metric('Synced attempts',has?s.attempts:'—',has?'API activity records':'Waiting for history')+metric('Solved',has?s.passed:'—',has?s.attempts-s.passed+' missed':'')+metric('Solve rate',puzzlePcent(rate),has&&s.oldest_date?'Since '+new Date(s.oldest_date).toLocaleDateString():'');
 const priorities=(s.themes||[]).filter(t=>t.attempts>=5&&t.matched_n>=5&&Number.isFinite(t.gap_pp)&&t.gap_pp<0&&/^[A-Za-z][A-Za-z0-9]{0,69}$/.test(t.theme)).sort((a,b)=>a.gap_pp-b.gap_pp||b.attempts-a.attempts).slice(0,4);
 $('lichess-training-priorities').innerHTML=priorities.length?'<h3>Suggested themed drills</h3><p class="small muted">Compared with other recorded puzzles in the same 200-point difficulty bands; descriptive, overlapping themes. Small samples are provisional.</p>'+priorities.map(t=>'<div class="moment"><div><strong>'+esc(t.theme.replace(/([a-z])([A-Z])/g,'$1 $2'))+'</strong><p>'+puzzlePcent(100*t.passed/t.attempts)+' solved · '+t.attempts+' attempts · '+t.gap_pp+' pp vs matched baseline (n='+t.matched_n+')</p></div><a class="button-link secondary" href="https://lichess.org/training/'+encodeURIComponent(t.theme)+'" target="_blank" rel="noopener noreferrer">Drill ↗</a></div>').join(''):has&&s.attempts?'<p class="small muted">More comparable attempts are needed to identify difficulty-adjusted priorities.</p>':'';
}
async function loadPuzzlePage(force=false){
 void loadLichessSync(force);
 renderPuzzleAnalysis();if(puzzleLoading)return;
 const version=db.sync?.last_attempt||'';if(puzzlePublic&&puzzlePublicVersion===version&&!force){renderPuzzlePublic();return}
 puzzleLoading=true;
 try{const r=await fetch(dataUrl('data/puzzle_stats.json',force),{cache:'no-store'});if(!r.ok)throw Error('Summary not published yet.');puzzlePublic=await r.json();puzzlePublicVersion=version;renderPuzzlePublic()}
 catch(e){if(puzzlePublic)renderPuzzlePublic();else{$('puzzle-public-kpis').innerHTML=metric('Highest puzzle rating','—')+metric('Lowest puzzle rating','—')+metric('Best Puzzle Rush','—');$('puzzle-public-status').textContent='Public puzzle summary is not available yet. Try reloading after a sync.'}}
 finally{puzzleLoading=false}
}
function renderPuzzlePublic(){
 const p=puzzlePublic||{},stamp=v=>v?new Date(v*1000).toLocaleDateString(): 'Date not supplied';
 $('puzzle-public-kpis').innerHTML=metric('Highest puzzle rating',p.highest?.rating??'—',p.highest?stamp(p.highest.date):'Not supplied')+metric('Lowest puzzle rating',p.lowest?.rating??'—',p.lowest?stamp(p.lowest.date):'Not supplied')+metric('Best Puzzle Rush',p.rush_best?.score??'—',p.rush_best?p.rush_best.total_attempts+' attempts in best run':'Not supplied');
 $('puzzle-public-status').textContent=(p.last_success?'Last public summary sync: '+new Date(p.last_success).toLocaleString():'No successful public summary sync.')+(p.state==='error'?' Latest fetch failed; previous values retained if available.':'');
}
function puzzleBar(label,items){
 const rate=puzzleRate(items),pass=items.filter(r=>r.result==='pass').length;
 return '<div class="puzzle-stat-row"><div class="phase-title"><span>'+esc(label)+'</span><span>'+puzzlePcent(rate)+'</span></div><div class="track"><div class="bar" style="width:'+Math.max(0,rate||0)+'%"></div></div><div class="comparison"><span>'+pass+' passed · '+(items.length-pass)+' failed</span><span>n='+items.length+'</span></div></div>';
}
function renderPuzzleAnalysis(){
 const mode=$('puzzle-filter-mode').value,provider=$('puzzle-filter-provider').value,all=mergedPuzzleAttempts(puzzleAttempts,lichessPublished),publishedIds=new Set(lichessPublished.map(r=>r.attempt_id)),base=puzzleSort(all.filter(r=>r.provider===provider&&(mode==='all'||r.mode===mode)));
 const tags=[...new Set(base.flatMap(r=>r.themes))].sort();selectOptions('puzzle-filter-theme',[['all','All themes'],...tags.map(t=>[t,t])]);
 const theme=$('puzzle-filter-theme').value,sample=$('puzzle-filter-sample').value;
 let rs=base.filter(r=>theme==='all'||r.themes.includes(theme));if(sample!=='all')rs=rs.slice(0,Number(sample));
 $('puzzle-empty').classList.toggle('hidden',rs.length>0);$('puzzle-analysis').classList.toggle('hidden',!rs.length);
 if(!rs.length){$('puzzle-empty').querySelector('h2').textContent=all.length?'No attempts match your filters':'No attempt records yet';return}
 const pass=rs.filter(r=>r.result==='pass'),fail=rs.filter(r=>r.result==='fail'),recent=rs.slice(0,20),prior=rs.slice(20,40),rate=puzzleRate(rs),delta=prior.length>=10?puzzleRate(recent)-puzzleRate(prior):null;
 const passDifficulty=puzzleMed(pass.map(r=>r.difficulty)),failDifficulty=puzzleMed(fail.map(r=>r.difficulty)),passTime=puzzleMed(pass.map(r=>r.time_seconds)),failTime=puzzleMed(fail.map(r=>r.time_seconds));
 $('puzzle-kpis').innerHTML=metric('Recorded attempts',rs.length,pass.length+' passed · '+fail.length+' failed')+metric('Solve rate',puzzlePcent(rate),delta==null?'Need at least 30 attempts to compare':signed(delta)+' pp vs preceding window',delta==null?'':delta>0?'positive':delta<0?'negative':'')+metric('Passed difficulty',fmt(passDifficulty,0),'Median · '+pass.filter(r=>r.difficulty!=null).length+' rated puzzles')+metric('Failed difficulty',fmt(failDifficulty,0),'Median · '+fail.filter(r=>r.difficulty!=null).length+' rated puzzles');
 const asc=[...rs].reverse(),labels=asc.map(r=>(r.date_precision==='observed'?'Captured ':'')+new Date(r.date).toLocaleDateString(undefined,{month:'short',day:'numeric',...(r.date_precision==='day'?{timeZone:'UTC'}:{})})),outcomes=asc.map(r=>r.result==='pass'?100:0);
 setChart('puzzle-rate-chart',[{data:outcomes,color:colors.muted,width:1},{data:rolling(outcomes,20),color:colors.teal,width:3,points:false}],{labels,min:0,max:100,tick:v=>fmt(v,0)+'%'});
 setChart('puzzle-difficulty-chart',[{data:asc.map(r=>r.result==='pass'?r.difficulty:null),color:colors.teal},{data:asc.map(r=>r.result==='fail'?r.difficulty:null),color:colors.amber}],{labels});
 const bands=[...puzzleGroups(rs,r=>r.difficulty==null?null:Math.floor(r.difficulty/200)*200)].sort((a,b)=>a[0]-b[0]);
 $('puzzle-bands').innerHTML=bands.map(([k,items])=>puzzleBar(k+'–'+(k+199),items)).join('')||'<p class="empty">Record puzzle difficulty to compare rating bands.</p>';
 const timed=rs.filter(r=>r.time_seconds!=null&&r.target_seconds>0),timing=[...puzzleGroups(timed,r=>{const v=r.time_seconds/r.target_seconds;return v<.5?0:v<=1?1:v<=2?2:3})].sort((a,b)=>a[0]-b[0]);
 $('puzzle-timing').innerHTML='<div class="pattern"><div><strong>Median solve time (passed)</strong><p>'+pass.filter(r=>r.time_seconds!=null).length+' timed passes</p></div><span class="delta">'+puzzleTime(passTime)+'</span></div><div class="pattern"><div><strong>Median time (failed)</strong><p>'+fail.filter(r=>r.time_seconds!=null).length+' timed fails</p></div><span class="delta">'+puzzleTime(failTime)+'</span></div>'+timing.map(([k,items])=>puzzleBar(['Under half target','Half to target','1–2× target','Over 2× target'][k],items)).join('')+(timing.length?'':'<p class="empty">Add target times for relative-speed analysis.</p>');
 const progress=puzzleProgress(rs);
 $('puzzle-progress').innerHTML=(progress.failed.length?'<div class="pattern"><div><strong>Failed before first correct move</strong><p>'+progress.first+' of '+progress.failed.length+' misses with recorded move progress</p></div><span class="delta">'+puzzlePcent(100*progress.first/progress.failed.length)+'</span></div>':'<p class="small muted">First-error move not available for this sample.</p>')+progress.bands.map(([k,items])=>puzzleBar(k+' solution move'+(k===1?'':'s'),items)).join('')+(progress.bands.length?'':'<p class="empty">No solution lengths supplied.</p>');
 const themes=puzzleThemeGroups(rs);
 $('puzzle-theme-rows').innerHTML=themes.map(([t,items])=>{const p=items.filter(r=>r.result==='pass').length;return '<tr><td>'+esc(t)+'</td><td>'+p+'</td><td>'+(items.length-p)+'</td><td>'+puzzlePcent(puzzleRate(items))+'</td></tr>'}).join('')||'<tr><td colspan="4" class="empty">No theme tags in this sample.</td></tr>';
 $('puzzle-theme-coverage').textContent=rs.filter(r=>r.themes.length).length+' of '+rs.length+' attempts have theme tags.';
 const ins=[];
 if(delta!=null)ins.push((delta>=0?'Solve rate rose or held':'Solve rate fell')+' from '+puzzlePcent(puzzleRate(prior))+' to '+puzzlePcent(puzzleRate(recent))+' ('+signed(delta)+' pp; latest '+recent.length+' vs preceding '+prior.length+').');
 else ins.push('Build at least 30 records to compare the latest 20 with a prior sample of 10 or more.');
 const weak=themes.filter(([,items])=>items.length>=5&&items.some(r=>r.result==='fail')).sort((a,b)=>puzzleRate(a[1])-puzzleRate(b[1])).slice(0,3);
 if(weak.length)ins.push('Themes to revisit: '+weak.map(([t,items])=>t+' ('+puzzlePcent(puzzleRate(items))+' solved, n='+items.length+')').join('; ')+'. Practise these motifs deliberately.');
 else ins.push('Record at least five attempts per motif before drawing theme-level conclusions.');
 const strongest=themes.filter(([,items])=>items.length>=5).sort((a,b)=>puzzleRate(b[1])-puzzleRate(a[1]))[0];if(strongest&&puzzleRate(strongest[1])>=70)ins.push('Strong motif: '+strongest[0]+' ('+puzzlePcent(puzzleRate(strongest[1]))+', n='+strongest[1].length+').');
 const hard=bands.filter(([,items])=>items.length>=5&&puzzleRate(items)<50).sort((a,b)=>puzzleRate(a[1])-puzzleRate(b[1]))[0];if(hard)ins.push('Difficulty band to consolidate: '+hard[0]+'–'+(hard[0]+199)+' ('+puzzlePcent(puzzleRate(hard[1]))+' solved).');
 const quick=timed.filter(r=>r.time_seconds/r.target_seconds<=.5),slower=timed.filter(r=>r.time_seconds/r.target_seconds>.5);
 if(quick.length>=5&&slower.length>=5&&puzzleRate(quick)<puzzleRate(slower)-10)ins.push('Very fast attempts have a lower success rate in this sample ('+puzzlePcent(puzzleRate(quick))+' vs '+puzzlePcent(puzzleRate(slower))+'). Try calculating the opponent’s reply before moving; compare within similar difficulty levels.');
 if(progress.failed.length>=5&&progress.first/progress.failed.length>=.6)ins.push('Most recorded failures start on the first move ('+progress.first+' of '+progress.failed.length+'). Practise scanning forcing moves and defensive resources before committing; the underlying causes are not known without themes or positions.');
 if(fail.length)ins.push('For missed puzzles, replay the position without hints and identify the overlooked forcing move or defensive resource. Record the motif if known.');
 if(mode==='all'&&new Set(rs.map(r=>r.mode)).size>1)ins.push('Mixed puzzle modes have different scoring and time pressure; filter by mode before interpreting trends.');
 $('puzzle-insights').innerHTML=ins.map(x=>'<div class="insight">'+esc(x)+'</div>').join('');
 const seen=new Set(),miss=[];for(const r of rs){if(r.puzzle_id){if(seen.has(r.puzzle_id))continue;seen.add(r.puzzle_id)}if(r.result==='fail')miss.push(r)}
 $('puzzle-failed-list').innerHTML=miss.slice(0,12).map(r=>'<div class="moment"><div><strong>'+esc(r.themes.join(' · ')||'Missed puzzle')+'</strong><p>'+esc(puzzleDateDisplay(r))+' · difficulty '+fmt(r.difficulty,0)+(r.moves_correct!=null?' · '+r.moves_correct+'/'+r.moves_total+' correct moves':'')+(r.puzzle_id?' · #'+esc(r.puzzle_id):'')+'</p></div>'+(puzzleLink(r.puzzle_id,r.provider)?'<a class="button-link secondary" target="_blank" rel="noopener noreferrer" href="'+puzzleLink(r.puzzle_id,r.provider)+'">Replay ↗</a>':'<span class="subtle">No puzzle ID</span>')+'</div>').join('')||'<p class="empty">No failed puzzles in the selected sample.</p>';
 $('puzzle-record-count').textContent=rs.length+' matching · '+lichessPublished.length+' synced · '+puzzleAttempts.length+' local records (deduplicated)';
 $('puzzle-rows').innerHTML=rs.slice(0,250).map(r=>'<tr><td>'+esc(puzzleDateDisplay(r))+'</td><td>'+(puzzleLink(r.puzzle_id,r.provider)?'<a target="_blank" rel="noopener noreferrer" href="'+puzzleLink(r.puzzle_id,r.provider)+'">#'+esc(r.puzzle_id)+'</a>':'—')+'</td><td><span class="puzzle-outcome '+r.result+'">'+(r.result==='pass'?'Passed':'Failed')+'</span></td><td>'+fmt(r.difficulty,0)+'</td><td>'+esc(r.themes.join('; ')||'—')+'</td><td>'+puzzleTime(r.time_seconds)+'</td><td>'+(r.moves_correct!=null?r.moves_correct+'/'+r.moves_total:(r.moves_total!=null?r.moves_total+' moves':'—'))+'</td><td>'+esc(puzzleModeName(r.mode))+'</td><td>'+(publishedIds.has(r.attempt_id)?'<span class="subtle">Synced</span>':'<button class="secondary puzzle-delete" data-record="'+esc(r.attempt_id)+'">Remove</button>')+'</td></tr>').join('');
 $('puzzle-rows').querySelectorAll('[data-record]').forEach(b=>b.onclick=()=>{if(!confirm('Remove this one recorded puzzle attempt from this device?'))return;if(puzzleSave(puzzleAttempts.filter(r=>r.attempt_id!==b.dataset.record))){puzzleSetStatus('Attempt removed.');renderPuzzleAnalysis()}});
}
if(typeof module!=='undefined'&&module.exports)module.exports={puzzleRecord,parsePuzzleRows,puzzleRate,puzzleMed,puzzleThemeGroups,puzzleOutcome,puzzleSeconds,puzzleSort,puzzleProgress,lichessActivityRows,puzzleLink,mergedPuzzleAttempts};
