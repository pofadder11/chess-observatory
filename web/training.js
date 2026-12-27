'use strict';
// Training uses completed-game and puzzle archives only; no live game assistance.
const TRAIN_KEY='chess-observatory-training-v1';
const TRAIN_CONTEXT=new Set(['opening','middlegame','endgame','short','long','veryLong','oneMove','advantage','crushing','master','masterVsMaster','superGM','equality','rookEndgame','bishopEndgame','pawnEndgame','knightEndgame','queenEndgame','queenRookEndgame']);
const TRAIN_GUIDE={
 defensiveMove:['Defensive moves','Before attacking, identify the opponent’s strongest threat. Compare a direct defense, a move with tempo, and a counterattack.','https://lichess.org/training/defensiveMove'],
 quietMove:['Quiet moves','If checks and captures do not work, look for a preparatory move: improve a piece, restrict a defender or create a threat.','https://lichess.org/training/quietMove'],
 trappedPiece:['Trapped pieces','Count escape squares and defenders before trying to win a piece.','https://lichess.org/training/trappedPiece'],
};
const trainMean=a=>{let x=a.filter(Number.isFinite);return x.length?x.reduce((s,v)=>s+v,0)/x.length:null};
const trainName=t=>TRAIN_GUIDE[t]?.[0]||t.replace(/([a-z])([A-Z])/g,'$1 $2');
function trainCohort(attempts){
 // Use the latest active 30-day window, not a mixture with years-old attempts.
 const rows=attempts.filter(r=>r.provider==='lichess'&&['pass','fail'].includes(r.result)&&Number.isFinite(Date.parse(r.date))&&Number.isFinite(r.difficulty)&&Array.isArray(r.themes)).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
 const end=Date.parse(rows[0]?.date);return rows.filter(r=>Date.parse(r.date)>=end-30*86400000);
}
function trainThemes(rows){
 const groups=new Map(),bands=new Map();
 for(const r of rows){
  const b=Math.floor(r.difficulty/200);if(!bands.has(b))bands.set(b,[]);bands.get(b).push(r);
  for(const t of new Set(r.themes)){if(TRAIN_CONTEXT.has(t)||!/^[A-Za-z][A-Za-z0-9]{0,69}$/.test(t))continue;if(!groups.has(t))groups.set(t,[]);groups.get(t).push(r)}
 }
 return [...groups].map(([theme,rs])=>{
  let n=0,actual=0,expected=0;
  for(const r of rs){const other=bands.get(Math.floor(r.difficulty/200)).filter(x=>!x.themes.includes(theme));if(other.length<5)continue;n++;actual+=r.result==='pass';expected+=other.filter(x=>x.result==='pass').length/other.length}
  return {theme,n:rs.length,win:rs.filter(r=>r.result==='pass').length,matched:n,gap:n>=5?100*(actual-expected)/n:null};
 }).filter(t=>t.n>=5&&t.win<t.n).sort((a,b)=>((a.gap==null||a.gap>=0)?1:0)-((b.gap==null||b.gap>=0)?1:0)||(b.n-b.win)-(a.n-a.win)||a.theme.localeCompare(b.theme));
}
function trainDue(rows,logs={},now=Date.now(),limit=5,priority=[]){
 const latest=new Map();for(const r of [...rows].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)))if(/^[A-Za-z0-9]{5}$/.test(r.puzzle_id)&&!latest.has(r.puzzle_id))latest.set(r.puzzle_id,r);
 const score=r=>Number(r.difficulty>=1400&&r.difficulty<1800)*3+Number(r.themes.some(t=>priority.includes(t)))*4;
 return [...latest.values()].map(r=>{
  if(r.result==='fail')return r;
  const log=logs[r.puzzle_id];return log?rows.find(x=>x.puzzle_id===r.puzzle_id&&x.result==='fail'&&x.attempt_id===log.attempt_id):null;
 }).filter(r=>r&&(!logs[r.puzzle_id]||logs[r.puzzle_id].attempt_id!==r.attempt_id||Number(logs[r.puzzle_id].due)<=now)).sort((a,b)=>score(b)-score(a)||a.difficulty-b.difficulty||Date.parse(b.date)-Date.parse(a.date)).slice(0,limit);
}
function trainReviewRecord(row,prior,solved,now=Date.now()){
 const streak=solved?(prior?.attempt_id===row.attempt_id?(prior.streak||0):0)+1:0,days=solved?[1,3,7,14][Math.min(streak-1,3)]:1;
 return {attempt_id:row.attempt_id,streak,due:now+86400000*days,last:now,solved};
}
function trainGameStats(games){
 const sorted=[...games].filter(g=>g.category==='rapid'&&g.username==='ttauell').sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
 const gs=sorted.filter(g=>g.profile===sorted[0]?.profile).slice(0,20),lead=gs.filter(g=>g.lead);
 const rate=xs=>{let n=xs.reduce((s,g)=>s+g.own_moves,0);return n?40*xs.reduce((s,g)=>s+(g.grades?.Major||0)+(g.grades?.Critical||0),0)/n:null};
 return {games:gs,opening:trainMean(gs.map(g=>g.phase_accuracy?.opening)),middle:trainMean(gs.map(g=>g.phase_accuracy?.middlegame)),lead:lead.length,lost:lead.filter(g=>g.lead_lost).length,recentRate:rate(gs.slice(0,10)),priorRate:gs.length>=20?rate(gs.slice(10,20)):null};
}
function trainPositionCandidates(records){
 const result=[];
 for(const d of records){
  const g=d?.summary;if(!g||!Array.isArray(d.moves))continue;
  const sign=g.color==='black'?-1:1;
  const own=d.moves.filter(r=>r.side===g.color&&r.phase==='middlegame'&&r.loss>=5&&r.before_fen&&r.best&&r.best_uci);
  own.sort((a,b)=>positionRank(b,sign)-positionRank(a,sign));if(own.length)result.push({g,r:own[0],score:positionRank(own[0],sign)});
 }
 return result.sort((a,b)=>b.score-a.score||Date.parse(b.g.date)-Date.parse(a.g.date)).slice(0,6);
}
function positionRank(r,sign){
 const cp=r.eval_before?.cp,after=r.eval_after?.cp;
 const conversion=Number.isFinite(cp)&&cp*sign>=150&&Number.isFinite(after)&&after*sign<150&&r.eval_before?.mate==null;
 const quiet=r.tags?.includes('quiet_error'),defense=r.tags?.includes('loose_material')||r.tags?.includes('king_pressure');
 return (conversion?80:0)+(quiet||defense?12:0)+Math.min(60,r.loss);
}
const TRAIN_TASKS=[['replay','5 min · Replay due misses','Solve without viewing the solution. Name the motif afterwards.'],['recognition','5 min · Pattern recognition','Use easy puzzles or one Puzzle Storm. Focus on clean recognition, not speed at all costs.'],['theme','10 min · Focused motif','Work on one theme. Calculate the opponent’s strongest reply and finish the entire line.'],['position','10 min · Your own position','Study a completed game below without revealing the move. Compare two candidates.']];
let trainLocal={days:{},puzzles:{}},trainStorageOK=true,trainPayload=null,trainRows=[],trainPriorities=[],trainPositions=[],trainIdx=0,trainReveal=false,trainLoadSeq=0,trainVersion='';
function trainDay(){
 const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
function trainSave(){try{localStorage.setItem(TRAIN_KEY,JSON.stringify(trainLocal));trainStorageOK=true}catch{trainStorageOK=false}if(typeof document!=='undefined')$('training-log-status').textContent=trainStorageOK?'Checklist and replay ratings are saved on this device only.':'Storage unavailable; checklist and replay ratings are temporary.'}
function trainInit(){
 try{let p=JSON.parse(localStorage.getItem(TRAIN_KEY)||'{}');trainLocal={days:p.days&&typeof p.days==='object'?p.days:{},puzzles:p.puzzles&&typeof p.puzzles==='object'?p.puzzles:{}}}catch{}
 $('training-tasks').addEventListener('change',e=>{if(e.target.matches('input[data-task]')){const day=trainDay();if(!trainLocal.days[day])trainLocal.days[day]={};trainLocal.days[day][e.target.dataset.task]=e.target.checked;trainSave();trainRenderTasks()}});
 $('training-replays').addEventListener('click',e=>{const b=e.target.closest('button[data-puzzle]');if(!b)return;const r=trainDue(trainRows,trainLocal.puzzles,Date.now(),5,trainPriorities.slice(0,2).map(t=>t.theme)).find(x=>x.puzzle_id===b.dataset.puzzle);if(!r)return;const old=trainLocal.puzzles[r.puzzle_id];trainLocal.puzzles[r.puzzle_id]=trainReviewRecord(r,old,b.dataset.solved==='true');trainSave();trainRenderReplays()});
 $('training-position-reveal').onclick=()=>{trainReveal=!trainReveal;trainRenderPosition()};
 $('training-position-next').onclick=()=>{if(trainPositions.length){trainIdx=(trainIdx+1)%trainPositions.length;trainReveal=false;trainRenderPosition()}};
 $('training-reload').onclick=()=>loadTraining(true);
}
function trainRenderTasks(){
 const day=trainDay(),done=trainLocal.days[day]||{};
 $('training-tasks').innerHTML=TRAIN_TASKS.map(([id,title,desc])=>'<label class="training-task"><input type="checkbox" data-task="'+id+'" '+(done[id]?'checked':'')+'><span><strong>'+esc(title)+'</strong><small>'+esc(desc)+'</small></span></label>').join('');
 $('training-task-count').textContent=TRAIN_TASKS.filter(([id])=>done[id]).length+' / '+TRAIN_TASKS.length+' complete';
 $('training-log-status').textContent=trainStorageOK?'Checklist and replay ratings are saved on this device only.':'Storage unavailable; checklist and replay ratings are temporary.';
}
function trainRenderThemes(){
 const visible=trainPriorities.slice(0,2),label=trainRows.length?'Latest active 30-day window · '+trainRows.length+' Lichess attempts · '+trainRows.at(-1).date.slice(0,10)+' to '+trainRows[0].date.slice(0,10):'No synced attempts yet.';
 $('training-sample').textContent=label+(trainPayload?.state!=='ok'?' · Latest sync not confirmed; retained data may be stale.':'');
 $('training-themes').innerHTML=visible.length?visible.map(t=>{
 const guide=TRAIN_GUIDE[t.theme],href=guide?.[2]||'https://lichess.org/training/'+encodeURIComponent(t.theme);
 return '<div class="training-theme"><div><h3>'+esc(trainName(t.theme))+'</h3><p class="small muted">'+t.win+'/'+t.n+' solved · '+Math.round(100*t.win/t.n)+'%'+(t.gap!=null?' · '+(t.gap>0?'+':'')+fmt(t.gap)+' pp vs matched band (n='+t.matched+')':' · provisional, no matched gap')+'</p><p class="small muted">'+(t.gap!=null&&t.gap<0?'Provisional relative weakness.':'Practice candidate based on number of misses, not established relative weakness.')+'</p><p>'+esc(guide?.[1]||'After each puzzle, name the motif and the strongest opposing reply. Re-solve misses later.')+'</p></div><a class="button-link puzzle-primary" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">Practise ↗</a></div>'
 }).join(''):'<p class="muted">More attempts are needed for theme-specific priorities. Start with mixed puzzles and the two core themes below.</p><div class="puzzle-actions"><a href="https://lichess.org/training/defensiveMove" class="button-link secondary" target="_blank" rel="noopener">Defensive moves</a><a href="https://lichess.org/training/quietMove" class="button-link secondary" target="_blank" rel="noopener">Quiet moves</a></div>';
 const at=trainRows.filter(r=>r.difficulty>=1400&&r.difficulty<1600),higher=trainRows.filter(r=>r.difficulty>=1600&&r.difficulty<1800);
 const bandRate=a=>a.length?Math.round(100*a.filter(r=>r.result==='pass').length/a.length)+'% ('+a.length+')':'—';
 $('training-difficulty').textContent='Recent solve rates: 1400–1599 '+bandRate(at)+'; 1600–1799 '+bandRate(higher)+'. Use easier settings for recognition; choose normal difficulty for deliberate training. Ratings are Lichess puzzle ratings.';
}
function trainRenderReplays(){
 let due=trainDue(trainRows,trainLocal.puzzles,Date.now(),5,trainPriorities.slice(0,2).map(t=>t.theme));
 $('training-replays').innerHTML=due.length?due.map(r=>'<div class="training-replay"><div><strong>'+esc(r.puzzle_id)+' · '+r.difficulty+'</strong><p class="small muted">Recent missed puzzle · '+r.date.slice(0,10)+'</p></div><a class="button-link secondary" href="https://lichess.org/training/'+r.puzzle_id+'" target="_blank" rel="noopener noreferrer">Replay ↗</a><div class="puzzle-actions"><button class="secondary" data-puzzle="'+r.puzzle_id+'" data-solved="true">Solved unaided</button><button class="secondary" data-puzzle="'+r.puzzle_id+'" data-solved="false">Needs work</button></div></div>').join(''):'<p class="muted">No due misses in the current window. Practise a fresh theme or mixed puzzles, then sync again.</p>';
}
function trainBoard(fen,side){
 const map=fenMap(fen),black=side==='black',files=black?'hgfedcba':'abcdefgh',ranks=black?[1,2,3,4,5,6,7,8]:[8,7,6,5,4,3,2,1];
 let html='';for(const [i,r] of ranks.entries())for(const [j,f] of [...files].entries()){let sq=f+r;html+='<div class="square '+((i+j)%2?'dark':'light')+'" title="'+sq+'">'+pieceMarkup(map[sq])+(j===0?'<span class="coord rank">'+r+'</span>':'')+(i===7?'<span class="coord file">'+f+'</span>':'')+'</div>'}
 $('training-board').innerHTML=html;$('training-board').setAttribute('aria-label',(black?'Black':'White')+' to move; completed game position');
}
function trainRenderPosition(){
 const p=trainPositions[trainIdx];$('training-position-content').classList.toggle('hidden',!p);$('training-position-empty').classList.toggle('hidden',!!p);if(!p)return;
 const {g,r}=p,sign=g.color==='white'?1:-1;
 trainBoard(r.before_fen,g.color);
 $('training-position-caption').textContent='Position '+(trainIdx+1)+' / '+trainPositions.length+' · '+g.color+' to move · move '+r.number+' · '+date(g);
 $('training-position-reveal').textContent=trainReveal?'Hide analysis':'Reveal analysis';
 $('training-position-answer').classList.toggle('hidden',!trainReveal);
 $('training-position-answer').innerHTML=trainReveal?'<h3>Recorded move: '+esc(r.san)+' · engine preference: '+esc(r.best)+'</h3><p>Evaluation: '+esc(displayScore(r.eval_before,sign))+' → '+esc(displayScore(r.eval_after,sign))+' · '+fmt(r.loss)+' pp loss</p><p><strong>Engine line:</strong> '+esc(r.pv?.join(' ')||'Not available')+'</p><p><strong>After your move:</strong> '+esc(r.reply?.join(' ')||'Not available')+'</p><p class="small muted">Compare your predicted best opposing reply with these lines. The fixed-node engine preference is not an exhaustive list of valid moves.</p><a class="button-link secondary" href="#review/'+esc(g.id)+'/'+r.ply+'">Inspect full game</a>':'';
}
async function loadTraining(force=false){
 const seq=++trainLoadSeq,s=trainGameStats(db.games);
 $('training-game-kpis').innerHTML=metric('Opening accuracy',pct(s.opening),'Latest '+s.games.length+' matching rapid games')+metric('Middlegame accuracy',pct(s.middle),'Estimated, same engine profile')+metric('Sustained leads lost',s.lead?s.lost+' / '+s.lead:'—','Lead fell below equality later')+metric('Major errors / 40 moves',fmt(s.recentRate),s.priorRate==null?'Latest 10 games':'Previous 10: '+fmt(s.priorRate));
 trainRenderTasks();
 try{const r=await fetch(dataUrl('data/lichess_stats.json',force),{cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();if(seq!==trainLoadSeq)return;trainPayload=d;trainRows=trainCohort(Array.isArray(d.attempts)?d.attempts:[]);trainPriorities=trainThemes(trainRows);trainRenderThemes();trainRenderReplays()}catch{if(seq!==trainLoadSeq)return;$('training-sample').textContent='Lichess archive unavailable. Previously loaded recommendations are retained.'}
 const version=s.games.slice(0,10).map(g=>g.id+g.analysed_at).join('|');
 if(version===trainVersion&&!force)return;
 $('training-position-empty').textContent='Loading completed-game positions…';
 const records=await Promise.all(s.games.slice(0,10).map(async g=>{try{const r=await fetch(dataUrl('data/games/'+encodeURIComponent(g.id)+'.json',force));if(!r.ok)return null;return await r.json()}catch{return null}}));
 if(seq!==trainLoadSeq)return;trainVersion=version;trainPositions=trainPositionCandidates(records);trainIdx=0;trainReveal=false;
 $('training-position-empty').textContent='No eligible middlegame slips in the recent archive.';trainRenderPosition();
}
if(typeof module!=='undefined')module.exports={trainCohort,trainThemes,trainDue,trainReviewRecord,trainGameStats,trainPositionCandidates};
