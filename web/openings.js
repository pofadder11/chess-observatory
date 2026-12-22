'use strict';
// This page uses the completed-game archive only. It never evaluates live games.
let openingData=null, openingLoading=false, openingVersion='', openingRequest=0, openingGames=[], practicePositions=[], practiceChoice=null, practiceAnswer=null, practiceBranch=null;
const openingStoreKey='chess-observatory-practice-v1';
let practiceLog={};
try{practiceLog=JSON.parse(localStorage.getItem(openingStoreKey)||'{}')||{}}catch{}
function savePractice(){try{localStorage.setItem(openingStoreKey,JSON.stringify(practiceLog))}catch{}}
const openingKey=r=>r.fen.split(' ').slice(0,4).join(' ');
const exitValue=g=>g.o.exit_cp==null?null:Math.max(-8,Math.min(8,g.o.exit_cp/100));
const openingAccuracy=g=>g.phase_accuracy?.opening;
const openingErrorRate=gs=>{const n=gs.reduce((s,g)=>s+g.o.opening_moves,0);return n?10*gs.reduce((s,g)=>s+g.o.opening_major,0)/n:null};
const scoreRate=gs=>{const m=mean(gs.map(g=>g.score));return m==null?null:m*100};
const change=(gs,f)=>gs.slice(0,5).length>=3&&gs.slice(5,10).length>=3?(()=>{const a=mean(gs.slice(0,5).map(f)),b=mean(gs.slice(5,10).map(f));return a==null||b==null?null:a-b})():null;
const deltaClass=(d,reverse=false)=>d==null||Math.abs(d)<.05?'':((reverse?-d:d)>0?'positive':'negative');
const selectedOpening=()=> $('opening-family').value;
function openingGroup(rows,fn){const m=new Map();for(const r of rows){const k=fn(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r)}return [...m.entries()]}
function openOpeningGame(g){location.hash='review/'+g.id}
function openOpeningMove(g,r){location.hash='review/'+g.id+'/'+r.ply}
function openingStatus(s){$('opening-status').textContent=s}
async function loadOpenings(force=false){
 if(openingLoading)return;
 const version=db.sync?.last_attempt||db.games.map(g=>g.id).join(',');
 if(openingData&&openingVersion===version&&!force){renderOpenings();return}
 const req=++openingRequest;openingLoading=true;openingStatus('Loading opening decisions…');
 try{
  const r=await fetch(dataUrl('data/openings.json',force),{cache:'no-store'});if(!r.ok)throw Error('Opening archive is not published yet');
  const data=await r.json();if(req!==openingRequest)return;
  if(data.version!==1||!Array.isArray(data.games))throw Error('Unsupported opening archive');
  const ids=new Set(data.games.map(g=>g.id));
  if(db.games.some(g=>!ids.has(g.id)))throw Error('Opening archive is still updating. Reload published data in a few minutes.');
  openingData=data;openingVersion=version;renderOpenings();
 }catch(e){openingStatus(e.message);if(!openingData)$('opening-results').classList.add('hidden')}
 finally{openingLoading=false}
}
function openingFilters(){
 const byId=new Map((openingData?.games||[]).map(o=>[o.id,o]));
 const all=db.games.filter(g=>byId.has(g.id)).map(g=>({...g,o:byId.get(g.id)}));
 const profiles=[...new Set(all.map(g=>g.profile))];selectOptions('opening-engine',profiles.map(p=>[p,p]));
 const profile=$('opening-engine').value;
 const base=all.filter(g=>(!profile||g.profile===profile)&&($('opening-side').value==='all'||g.color===$('opening-side').value));
 const families=openingGroup(base,g=>g.o.family).sort((a,b)=>b[1].length-a[1].length);
 selectOptions('opening-family',[['all','All families'],...families.map(([f,gs])=>[f,f+' ('+gs.length+')'])]);
 let gs=base.filter(g=>selectedOpening()==='all'||g.o.family===selectedOpening());
 if($('opening-sample').value!=='all')gs=gs.slice(0,Number($('opening-sample').value));
 return {gs,base,profile};
}
function renderOpenings(){
 if(!openingData)return;
 const {gs,base,profile}=openingFilters();openingGames=gs;
 $('opening-results').classList.remove('hidden');$('opening-profile').textContent=profile||'No engine profile';
 openingStatus(gs.length+' completed games match these filters.');
 const a=mean(gs.map(openingAccuracy)),e=mean(gs.map(exitValue)),early=mean(gs.map(g=>g.o.early_accuracy)),err=openingErrorRate(gs),d=change(gs,openingAccuracy);
 $('opening-kpis').innerHTML=metric('Games',gs.length,'Score rate '+pct(scoreRate(gs)))+
 metric('Opening accuracy',pct(a),d==null?'Need 8 games for comparison':signed(d)+' pp vs previous window',deltaClass(d))+
 metric('Move 10 evaluation',signed(e,2),'Mean clipped to ±8 · '+gs.filter(g=>g.o.exit_cp!=null).length+' reached move 10')+
 metric('Early middlegame accuracy',pct(early),'Moves 11–15 · '+fmt(err)+' major/critical opening errors per 10 own moves');
 const asc=[...gs].reverse(),labels=asc.map(g=>new Date(g.date).toLocaleDateString(undefined,{day:'numeric',month:'short'})),av=asc.map(openingAccuracy),ev=asc.map(exitValue),earlyArr=asc.map(g=>g.o.early_accuracy);
 setChart('opening-accuracy-chart',[{data:rolling(av,5),color:colors.teal,width:2.5},{data:rolling(earlyArr,5),color:colors.lav,width:2.5}],{labels,min:0,max:100,click:i=>asc[i]&&openOpeningGame(asc[i])});
 setChart('opening-eval-chart',[{data:ev,color:colors.teal},{data:rolling(ev,5),color:colors.lav,width:3,points:false}],{labels,min:-8,max:8,tick:v=>signed(v,0),click:i=>asc[i]&&openOpeningGame(asc[i])});
 let tableGs=selectedOpening()==='all'?gs:base;
 if(selectedOpening()!=='all'&&$('opening-sample').value!=='all')tableGs=base.slice(0,Number($('opening-sample').value));
 $('opening-table').innerHTML=openingGroup(tableGs,g=>g.o.family).sort((a,b)=>b[1].length-a[1].length).map(([f,items])=>{
  const diff=change(items,openingAccuracy);
  return '<tr class="opening-table-row '+(f===selectedOpening()?'selected':'')+'" tabindex="0" data-family="'+esc(f)+'"><td>'+esc(f)+'</td><td>'+items.length+'</td><td>'+pct(scoreRate(items))+'</td><td>'+pct(mean(items.map(openingAccuracy)))+'</td><td class="'+deltaClass(diff)+'">'+(diff==null?'—':signed(diff)+' pp')+'</td><td>'+signed(mean(items.map(exitValue)),2)+'</td><td>'+pct(mean(items.map(g=>g.o.early_accuracy)))+'</td></tr>'
 }).join('')||'<tr><td colspan="7" class="empty">No games match.</td></tr>';
 $('opening-table').querySelectorAll('[data-family]').forEach(row=>{const fn=()=>{$('opening-family').value=row.dataset.family;renderOpenings()};row.onclick=fn;row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();fn()}}});
 const variants=openingGroup(gs,g=>g.color+' · '+g.o.variation).sort((a,b)=>b[1].length-a[1].length);
 $('opening-variations').innerHTML=variants.slice(0,8).map(([v,items])=>'<div class="pattern"><div><strong>'+esc(v)+'</strong><p>'+items.length+' game'+(items.length===1?'':'s')+' · opening '+pct(mean(items.map(openingAccuracy)))+'</p></div><span class="delta">'+pct(scoreRate(items))+' score</span></div>').join('')||'<p class="empty">No recorded responses.</p>';
 const recent=gs.slice(0,5),prior=gs.slice(5,10),ins=[];
 if(recent.length>=3&&prior.length>=3){
  const rc=mean(recent.map(openingAccuracy)),pc=mean(prior.map(openingAccuracy)),re=openingErrorRate(recent),pe=openingErrorRate(prior);
  ins.push('Opening accuracy: '+pct(pc)+' → '+pct(rc)+' ('+signed(rc==null||pc==null?null:rc-pc)+' pp).');
  ins.push('Major/critical opening errors per 10 own opening moves: '+fmt(pe)+' → '+fmt(re)+'.');
  const ma=mean(recent.map(g=>g.o.early_accuracy)),mb=mean(prior.map(g=>g.o.early_accuracy));
  if(ma!=null&&mb!=null)ins.push('Early middlegame accuracy: '+pct(mb)+' → '+pct(ma)+'.');
 }else ins.push('Not enough games yet for two comparable windows (at least three per window).');
 if(a!=null&&early!=null&&a-early>=2)ins.push('Opening accuracy exceeds moves 11–15 by '+fmt(a-early)+' pp. Practise the transition before memorising deeper theory.');
 const tagCounts={};for(const g of gs)for(const r of g.o.decisions)if(r.loss>=5)for(const t of r.tags)tagCounts[t]=(tagCounts[t]||0)+1;
 const weaknesses=Object.entries(tagCounts).sort((a,b)=>b[1]-a[1]).slice(0,2);
 if(weaknesses.length)ins.push('Most frequent opening/transition error indicators: '+weaknesses.map(([t,n])=>(db.tags[t]||t)+' ('+n+')').join('; ')+'.');
 $('opening-insights').innerHTML=ins.map(s=>'<div class="insight">'+esc(s)+'</div>').join('');
 renderOpeningGuide();buildPracticeQueue();
}
function renderOpeningGuide(){
 const f=selectedOpening(),items=[];
 if(f==='all'||f.startsWith('London'))items.push(['Accelerated London','Play d4 and bring Bf4 outside the pawn chain. e3, c3 and Nd2 can reinforce the centre, but do not play mechanically: scan for ...c5 and ...Qb6 pressure against d4 and b2. Finish development before deciding on e4 or kingside activity.']);
 if(f==='all'||f.includes('vs 1.e4 / ...e5'))items.push(['Black · 1.e4 e5','Contest the centre, develop ...Nc6 and ...Nf6, then develop bishops and castle. Do not chase attacking ideas before the king is safe. In open positions check forcing moves from both sides.']);
 if(f==='all'||f.includes('vs 1.e4 / ...d6')||f.includes('vs 1.e4 / ...g6'))items.push(['Black · Pirc-type setups','If you allow White a large centre, prepare a deliberate ...e5 or ...c5 challenge. Avoid relying on a kingside attack while White retains a strong centre.']);
 if(f==='all'||f.includes('vs 1.d4'))items.push(['Black · against 1.d4','A classical ...d5 and ...e6 setup offers direct central control. Notice whether White plays c4 or Bf4, then consider ...c5 to challenge d4. Develop pieces and prepare king safety.']);
 if(!items.length)items.push(['General plan','Identify the central pawn tension and opponent’s last threat. Compare two natural developing moves; check tactical replies, then formulate a freeing pawn break.']);
 $('opening-guide').innerHTML=items.map(([title,body])=>'<div class="insight"><strong>'+esc(title)+'</strong><p class="small">'+esc(body)+'</p></div>').join('');
}
function practiceStats(positions){
 const histories=positions.map(p=>practiceLog[p.logKey]).filter(Boolean);
 const total=histories.reduce((n,h)=>n+(h.attempts||0),0),success=histories.reduce((n,h)=>n+(h.correct||0),0),recent=histories.flatMap(h=>h.history||[]).sort((a,b)=>b.t-a.t).slice(0,10);
 $('practice-stats').textContent=total?total+' scored first attempts · '+fmt(100*success/total,0)+'% sound/preferred · last '+recent.length+': '+fmt(100*mean(recent.map(v=>v.ok?1:0)),0)+'% · stored on this device':'No scored practice yet on this device.';
}
function buildPracticeQueue(){
 const phase=$('practice-phase').value,rows=[];
 for(const g of openingGames)for(const r of g.o.decisions)if(phase==='both'||r.phase===phase)rows.push({g,r});
 const recentKey=practiceChoice?.key;
 practicePositions=openingGroup(rows,x=>openingKey(x.r)).map(([key,items])=>{
  const rep=[...items].sort((a,b)=>b.r.loss-a.r.loss)[0];
  const count=items.filter(x=>x.r.loss>=5).length,totalLoss=items.reduce((s,x)=>s+x.r.loss,0);
  const logKey=rep.g.profile+'|'+key;
  return {key,logKey,items,rep,count,priority:count*6+totalLoss/items.length+Math.max(...items.map(x=>x.r.loss))*.4+(practiceLog[logKey]?.last===false?10:0)}
 }).sort((a,b)=>b.priority-a.priority).slice(0,60);
 const candidates=practicePositions.map((p,i)=>[String(i),(p.rep.r.n+(p.rep.g.color==='white'?'. ':'... '))+p.rep.g.o.family+' · '+p.items.length+' seen · '+p.count+' slips+']);
 selectOptions('practice-position',candidates,false);
 const previous=practicePositions.findIndex(p=>p.key===recentKey);if(previous>=0)$('practice-position').value=String(previous);
 practiceStats(practicePositions);
 $('practice-empty').classList.toggle('hidden',practicePositions.length>0);$('practice-area').classList.toggle('hidden',!practicePositions.length);
 if(practicePositions.length)selectPractice(Number($('practice-position').value)||0);
}
function drawPracticeBoard(fen,side,uci=''){
 const map=fenMap(fen),black=side==='black',files=black?'hgfedcba':'abcdefgh',ranks=black?[1,2,3,4,5,6,7,8]:[8,7,6,5,4,3,2,1];let html='';
 for(const [i,r] of ranks.entries())for(const [j,f] of [...files].entries()){
  const sq=f+r,p=map[sq],hl=uci&&(sq===uci.slice(0,2)||sq===uci.slice(2,4));html+='<div class="square '+((i+j)%2?'dark':'light')+(hl?' highlight':'')+'" title="'+sq+'"><span class="piece '+(p&&p===p.toUpperCase()?'white':'black')+'">'+(glyph[p]||'')+'</span>'+(j===0?'<span class="coord rank">'+r+'</span>':'')+(i===7?'<span class="coord file">'+f+'</span>':'')+'</div>';
 }
 $('practice-board').innerHTML=html;$('practice-board').setAttribute('aria-label',(black?'Black':'White')+' perspective; '+(fen.split(' ')[1]==='w'?'White':'Black')+' to move');
}
function practicePrompt(r){
 const t=new Set(r.tags),base='What did the opponent’s last move change? Compare two candidates, then check their strongest reply.';
 if(t.has('loose_material'))return base+' Which of your pieces can be captured immediately after your intended move?';
 if(t.has('king_pressure')||t.has('forced_mate'))return base+' Examine checking moves and king safety before considering your own attack.';
 if(t.has('missed_tactic'))return base+' Look for checks, captures and direct threats on both sides.';
 if(t.has('pawn_commitment'))return base+' Which squares would a pawn advance stop defending? What central tension changes?';
 if(r.n<=4)return 'Which move controls the centre or develops a piece without creating a tactical weakness? What is your opponent threatening?';
 return base+' Which piece is least active, and what pawn break is realistic?';
}
function selectPractice(i,override=null){
 const p=override||practicePositions[i];if(!p)return;practiceChoice=p;practiceAnswer=null;practiceBranch=null;
 const {g,r}=p.rep;
 const history=practiceLog[p.logKey];const first=p.items.slice(0,5),prior=p.items.slice(5,10),trend=first.length>=3&&prior.length>=3?' · recent loss '+fmt(mean(first.map(x=>x.r.loss)))+' vs '+fmt(mean(prior.map(x=>x.r.loss)))+' pp earlier':'';
 drawPracticeBoard(r.fen,g.color);$('practice-caption').textContent='Before '+r.n+(g.color==='white'?'.':'...')+' · '+g.color+' to move';
 $('practice-context').innerHTML='<h3>'+esc(g.o.family)+'</h3><p class="small muted">'+p.items.length+' recorded encounter'+(p.items.length===1?'':'s')+' · '+p.count+' slips or worse'+esc(trend)+(history?' · '+history.attempts+' practice attempts, '+fmt(100*history.correct/history.attempts,0)+'% sound/preferred':'')+(r.prefix?' · preceding moves: '+esc(r.prefix):'')+'</p>';
 $('practice-prompt').textContent=practicePrompt(r);$('practice-feedback').innerHTML='';$('practice-responses').innerHTML='';$('practice-source').href='#review/'+g.id+'/'+r.ply;$('practice-continue').classList.add('hidden');
 const candidates=[...new Set([r.best,...p.items.map(x=>x.r.san),...p.items.map(x=>x.r.best)])].sort((a,b)=>a.localeCompare(b));
 $('practice-choices').innerHTML=candidates.map(m=>'<button class="secondary" data-move="'+esc(m)+'">'+esc(m)+'</button>').join('');
 $('practice-choices').querySelectorAll('button').forEach(b=>b.onclick=()=>answerPractice(b.dataset.move,false,candidates.length>1));
 $('practice-reveal').disabled=false;$('practice-next').disabled=practicePositions.length<2;
}
function answerPractice(move,reveal=false,scored=false){
 const p=practiceChoice;if(!p)return;const {g,r}=p.rep;
 const matches=p.items.filter(x=>x.r.san===move),refMatches=p.items.filter(x=>x.r.best===move),sample=matches.length?mean(matches.map(x=>x.r.loss)):null;
 const preferred=move===r.best,sound=preferred||(sample!=null&&sample<5);
 if(!practiceAnswer&&(reveal||scored)){
  const h=practiceLog[p.logKey]||{attempts:0,correct:0,history:[]};
  const ok=!reveal&&sound;h.attempts++;h.correct+=ok?1:0;h.last=ok;h.history=[...(h.history||[]),{t:Date.now(),ok}].slice(-20);practiceLog[p.logKey]=h;savePractice();practiceStats(practicePositions);
 }
 practiceAnswer={move,reveal};practiceBranch=null;$('practice-continue').classList.add('hidden');$('practice-choices').querySelectorAll('button').forEach(b=>b.classList.toggle('chosen',b.dataset.move===move));$('practice-reveal').disabled=true;
 const feedback=reveal?'Engine suggestion revealed':preferred?'Matches the reference engine move':sound?'Recorded sound alternative':refMatches.length?'Preferred in another recorded analysis':sample!=null?'Review the cost of this choice':'Unscored alternative';
 const tagText=r.tags.filter(t=>!['sound_quiet','forcing_play'].includes(t)).map(t=>db.tags[t]||t).join(', ');
 const refLine=r.pv.join(' ');
 $('practice-feedback').innerHTML='<div class="practice-result"><strong class="'+(sound&&!reveal?'positive':'')+'">'+esc(feedback)+'</strong><p>Reference: <strong>'+esc(r.best)+'</strong>'+ (refLine?' · '+esc(refLine):'')+'.</p><p class="small">In the selected game you played '+esc(r.san)+' ('+fmt(r.loss)+' pp expected-score loss; '+esc(r.grade)+'). '+(tagText?'Indicators: '+esc(tagText)+'. ':'')+(matches.length?'Your chosen move appears in '+matches.length+' archived game(s); mean loss '+fmt(sample)+' pp.':'No played sample for that choice.')+'</p><p class="small muted">Compare the reference continuation with your candidate; the fixed-budget engine may prefer different moves in other games.</p></div>';
 // Actual game branches, including alternative opponent replies.
 const groups=openingGroup(matches,x=>x.r.reply||'Game ended');
 $('practice-responses').innerHTML=groups.length?'<h3>Recorded replies after '+esc(move)+'</h3><div class="response-buttons">'+groups.map(([reply,xs],i)=>'<button class="secondary" data-response="'+i+'">'+esc(reply)+' ('+xs.length+')</button>').join('')+'</div><p class="small muted">Select a reply to replay the resulting position.</p>':'<p class="small muted">This move has no recorded continuation in your archive. The engine line above is the reference.</p>';
 $('practice-responses').querySelectorAll('button').forEach(b=>b.onclick=()=>{const x=groups[Number(b.dataset.response)][1][0];practiceBranch=x;drawPracticeBoard(x.r.reply_fen||x.r.after,g.color);$('practice-caption').textContent='After '+x.r.san+(x.r.reply?' · opponent replied '+x.r.reply:'');$('practice-source').href='#review/'+x.g.id+'/'+x.r.ply;$('practice-continue').classList.toggle('hidden',!x.g.o.decisions.some(q=>q.ply>x.r.ply));});
 if(matches.length){const x=matches[0];drawPracticeBoard(x.r.after,g.color,x.r.uci);$('practice-caption').textContent='After '+move+' · opponent to move';}
 else{drawPracticeBoard(r.fen,g.color);$('practice-caption').textContent='Reference position · '+g.color+' to move'}
}
function initOpeningPage(){
 ['opening-side','opening-family','opening-sample','opening-engine'].forEach(id=>$(id).onchange=renderOpenings);
 $('practice-phase').onchange=buildPracticeQueue;$('practice-position').onchange=()=>selectPractice(Number($('practice-position').value));
 $('practice-back').onclick=()=>{if(practiceChoice){drawPracticeBoard(practiceChoice.rep.r.fen,practiceChoice.rep.g.color);$('practice-caption').textContent='Original position · '+practiceChoice.rep.g.color+' to move'}};
 $('practice-next').onclick=()=>{if(!practicePositions.length)return;const i=(Number($('practice-position').value)+1)%practicePositions.length;$('practice-position').value=String(i);selectPractice(i)};
 $('practice-reveal').onclick=()=>{if(practiceChoice)answerPractice(practiceChoice.rep.r.best,true)};
 $('practice-continue').onclick=()=>{if(!practiceBranch)return;const g=practiceBranch.g,r=g.o.decisions.find(q=>q.ply>practiceBranch.r.ply);if(!r)return;const k=openingKey(r),index=practicePositions.findIndex(p=>p.key===k);if(index>=0){$('practice-position').value=String(index);selectPractice(index,{...practicePositions[index],rep:{g,r}})}else selectPractice(0,{key:k,logKey:g.profile+'|'+k,items:[{g,r}],rep:{g,r},count:r.loss>=5?1:0})};
}
