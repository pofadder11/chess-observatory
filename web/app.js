'use strict';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const fmt=(v,n=1)=>v==null||!Number.isFinite(v)?'—':Number(v).toFixed(n);
const pct=v=>v==null?'—':fmt(v)+'%';
const mean=a=>{a=a.filter(Number.isFinite);return a.length?a.reduce((x,y)=>x+y,0)/a.length:null};
const date=g=>new Date(g.date).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
const result=g=>g.score===1?'Win':g.score===.5?'Draw':'Loss';
const major=g=>(g.grades.Major||0)+(g.grades.Critical||0);
const errorRate=gs=>{const n=gs.reduce((s,g)=>s+g.own_moves,0);return n?40*gs.reduce((s,g)=>s+major(g),0)/n:null};
const rateTag=(gs,t)=>{const n=gs.reduce((s,g)=>s+g.own_moves,0);return n?40*gs.reduce((s,g)=>s+(g.tags[t]||0),0)/n:null};
const signed=(v,n=1)=>v==null?'—':(v>0?'+':'')+fmt(v,n);
const colors={teal:'#60dfc3',blue:'#72b6ff',lav:'#b4a2ff',amber:'#ffc371',grid:'#354359',muted:'#a6b3c5',red:'#ff8e98'};
let db={games:[],sync:{},tags:{}}, current=null, ply=0, flipped=false, showBefore=false, view='progress', filtered=[], local=false, lastIndex='', selectedId=null, requestSeq=0;
const charts=new Map();
function metric(label,value,note='',cl=''){return '<div class="metric"><div class="metric-label">'+esc(label)+'</div><div class="metric-value '+cl+'">'+esc(value)+'</div><div class="metric-note">'+esc(note)+'</div></div>'}
function selectOptions(id,values,preserve=true){const el=$(id),prior=el.value;el.innerHTML=values.map(v=>'<option value="'+esc(v[0])+'">'+esc(v[1])+'</option>').join('');if(preserve&&values.some(v=>v[0]===prior))el.value=prior;}
function rolling(data,n=10){return data.map((_,i)=>mean(data.slice(Math.max(0,i-n+1),i+1)))}
function rollingErrors(gs){return gs.map((_,i)=>errorRate(gs.slice(Math.max(0,i-9),i+1)))}
function setChart(id, series, options={}){
 charts.set(id,{series,options});drawChart(id);
}
function drawChart(id){
 const c=$(id);if(!c||!c.offsetWidth)return;
 const {series,options:o}=charts.get(id)||{series:[] ,options:{}};
 const dpr=window.devicePixelRatio||1, w=c.clientWidth,h=c.clientHeight;c.width=w*dpr;c.height=h*dpr;
 const ctx=c.getContext('2d');ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);
 const L=44,R=15,T=13,B=28, pw=Math.max(1,w-L-R),ph=h-T-B;
 const all=series.flatMap(s=>s.data.filter(Number.isFinite)),n=Math.max(0,...series.map(s=>s.data.length));
 if(!all.length){ctx.fillStyle=colors.muted;ctx.font='13px system-ui';ctx.fillText('No matching data',L,T+25);return}
 let min=o.min??Math.min(...all),max=o.max??Math.max(...all);
 if(max===min){min-=1;max+=1}
 if(o.min===undefined){let d=(max-min)*.12;min-=d;max+=d}
 const X=i=>L+(n<=1?pw*.5:i/(n-1)*pw),Y=v=>T+ph*(max-v)/(max-min);
 ctx.font='11px system-ui';ctx.textAlign='right';ctx.textBaseline='middle';
 for(let i=0;i<=4;i++){let y=T+ph*i/4,val=max-(max-min)*i/4;ctx.beginPath();ctx.strokeStyle=colors.grid;ctx.lineWidth=1;ctx.moveTo(L,y);ctx.lineTo(w-R,y);ctx.stroke();ctx.fillStyle=colors.muted;ctx.fillText(o.tick?o.tick(val):fmt(val,Math.abs(max-min)>20?0:1),L-6,y)}
 if(min<0&&max>0){ctx.beginPath();ctx.strokeStyle='#8c9ab0';ctx.setLineDash([4,4]);ctx.moveTo(L,Y(0));ctx.lineTo(w-R,Y(0));ctx.stroke();ctx.setLineDash([])}
 ctx.save();ctx.beginPath();ctx.rect(L-1,T-1,pw+2,ph+2);ctx.clip();
 for(const s of series){
  ctx.lineWidth=s.width||2;ctx.strokeStyle=s.color;ctx.fillStyle=s.color;ctx.beginPath();let open=false;
  s.data.forEach((v,i)=>{if(!Number.isFinite(v)){open=false;return}if(open)ctx.lineTo(X(i),Y(v));else{ctx.moveTo(X(i),Y(v));open=true}});ctx.stroke();
  if(s.points!==false)s.data.forEach((v,i)=>{if(Number.isFinite(v)){ctx.beginPath();ctx.arc(X(i),Y(v),n>60?1.7:3,0,Math.PI*2);ctx.fill()}});
 }
 if(o.selected!=null){let xx=X(o.selected);ctx.beginPath();ctx.strokeStyle='#f1edff';ctx.lineWidth=1.5;ctx.moveTo(xx,T);ctx.lineTo(xx,T+ph);ctx.stroke();let v=series[0].data[o.selected];if(Number.isFinite(v)){ctx.beginPath();ctx.fillStyle=colors.teal;ctx.arc(xx,Y(v),5,0,Math.PI*2);ctx.fill()}}
 ctx.restore();
 ctx.fillStyle=colors.muted;ctx.textAlign='center';ctx.textBaseline='top';
 let idxs=[...new Set([0,Math.round((n-1)/2),n-1])];
 idxs.forEach(i=>ctx.fillText(o.labels?.[i]??String(i+1),Math.max(L+10,Math.min(w-R-15,X(i))),h-B+7));
 c.onclick=e=>{if(!o.click)return;const r=c.getBoundingClientRect();const i=n<=1?0:Math.max(0,Math.min(n-1,Math.round((e.clientX-r.left-L)/pw*(n-1))));o.click(i)};
 c.onmousemove=e=>{const r=c.getBoundingClientRect(),i=n<=1?0:Math.max(0,Math.min(n-1,Math.round((e.clientX-r.left-L)/pw*(n-1))));c.title=(o.labels?.[i]??(i+1))+': '+series.map(s=>fmt(s.data[i])).join(' / ')};
}
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>charts.forEach((_,id)=>drawChart(id)),120)});
function phaseBars(el,recent,previous){
 el.innerHTML=['opening','middlegame','endgame'].map(p=>{const a=mean(recent.map(g=>g.phase_accuracy[p])),b=mean(previous.map(g=>g.phase_accuracy[p]));return '<div class="phase-row"><div class="phase-title"><span>'+p[0].toUpperCase()+p.slice(1)+'</span><span>'+pct(a)+'</span></div><div class="track"><div class="bar" style="width:'+Math.max(0,a||0)+'%"></div></div>'+(previous.length?'<div class="track"><div class="bar prev" style="width:'+Math.max(0,b||0)+'%"></div></div><div class="comparison"><span>Previous '+fmt(b)+'%</span><span>'+signed(a==null||b==null?null:a-b)+' pp</span></div>':'')+'</div>'}).join('');
}
function filters(){
 let gs=db.games.filter(g=>(!$('player').value||g.username===$('player').value)&&($('category').value==='all'||g.category===$('category').value)&&($('pace').value==='all'||g.time_control===$('pace').value)&&($('side').value==='all'||g.color===$('side').value)&&(!$('profile').value||g.profile===$('profile').value));
 if($('exclude').checked)gs=gs.slice(2);if($('sample').value!=='all')gs=gs.slice(0,Number($('sample').value));return gs;
}
function renderProgress(){
 filtered=filters();const gs=filtered,asc=[...gs].reverse(),recent=gs.slice(0,10),previous=gs.slice(10,20),total=gs.length;
 const win=gs.filter(g=>g.score===1).length,draw=gs.filter(g=>g.score===.5).length,loss=total-win-draw,acc=mean(gs.map(g=>g.accuracy)),score=mean(gs.map(g=>g.score));
 const r0=gs[0]?.rating,r1=gs.at(-1)?.rating,delta=r0==null||r1==null?null:r0-r1;
 $('profile-pill').textContent=$('profile').value||'No engine profile';$('kpis').innerHTML=metric('Analysed games',total,win+' wins · '+draw+' draws · '+loss+' losses')+metric('Average accuracy',fmt(acc)+'%',recent.length?'Recent 10: '+fmt(mean(recent.map(g=>g.accuracy)))+'%':'No games')+metric('Score rate',fmt(score==null?null:score*100)+'%','Wins + half of draws')+metric('Latest pre-game rating',r0??'—',delta==null?'No data':signed(delta,0)+' vs first selected game',delta>0?'positive':delta<0?'negative':'');
 const labels=asc.map(g=>new Date(g.date).toLocaleDateString(undefined,{day:'numeric',month:'short'}));
 const av=asc.map(g=>g.accuracy),ratings=asc.map(g=>g.rating),errs=asc.map(g=>40*major(g)/g.own_moves);
 const open=i=>{if(asc[i])location.hash='review/'+asc[i].id};
 setChart('accuracy-chart',[{data:av,color:colors.teal},{data:rolling(av),color:colors.lav,width:3,points:false}],{labels,click:open,max:100,min:Math.max(0,Math.floor(Math.min(...av.filter(Number.isFinite),75)/10)*10)});
 setChart('rating-chart',[{data:ratings,color:colors.blue,width:2.5}],{labels,click:open});
 setChart('error-chart',[{data:errs,color:colors.amber},{data:rollingErrors(asc),color:colors.lav,points:false,width:3}],{labels,click:open,min:0,max:Math.max(4,Math.ceil(Math.max(...errs,4)/2)*2)});
 phaseBars($('phases'),recent,previous);
 const patternKeys=Object.keys(db.tags).filter(t=>!['forcing_play','sound_quiet'].includes(t));
 const patterns=patternKeys.map(t=>({t,r:rateTag(recent,t),p:rateTag(previous,t),n:gs.reduce((a,g)=>a+(g.tags[t]||0),0)})).sort((a,b)=>(b.r||0)-(a.r||0));
 $('patterns').innerHTML=patterns.filter(p=>p.n>0).map(p=>{let d=p.p==null?null:p.r-p.p;return '<div class="pattern"><div><strong>'+esc(db.tags[p.t])+'</strong><p>'+p.n+' tagged moves overall · previous '+fmt(p.p)+'</p></div><div><span class="delta">'+fmt(p.r)+'</span><p class="'+(d<=-.25?'positive':d>=.25?'negative':'')+'">'+(d==null?'—':signed(d))+'</p></div></div>'}).join('')||'<p class="empty">No matching error tags.</p>';
 let ins=[];
 if(previous.length>=5&&recent.length>=5){
  const a=mean(recent.map(g=>g.accuracy)),b=mean(previous.map(g=>g.accuracy)),er=errorRate(recent),ep=errorRate(previous);
  const d=a-b;ins.push((Math.abs(d)<.5?'Accuracy is broadly stable':d>0?'Accuracy improved':'Accuracy declined')+' by '+fmt(Math.abs(d))+' percentage points ('+fmt(b)+' → '+fmt(a)+'%).');
  const e=er-ep;ins.push('Major/critical errors '+(Math.abs(e)<.2?'are broadly stable':e<0?'fell':'rose')+' from '+fmt(ep)+' to '+fmt(er)+' per 40 moves.');
  const improved=patterns.filter(x=>x.p-x.r>=.3).sort((a,b)=>(b.p-b.r)-(a.p-a.r))[0],worse=patterns.filter(x=>x.r-x.p>=.3).sort((a,b)=>(b.r-b.p)-(a.r-a.p))[0];
  if(improved)ins.push('Improving indicator: '+db.tags[improved.t]+'.');let rf=rateTag(recent,'forcing_play'),pf=rateTag(previous,'forcing_play');if(rf!=null&&pf!=null)ins.push('Precise forcing moves: '+fmt(pf)+' → '+fmt(rf)+' per 40 own moves (opportunity-dependent).');if(worse)ins.push('Practice priority: '+db.tags[worse.t]+'.');
  const phaseD=['opening','middlegame','endgame'].map(p=>({p,r:mean(recent.map(g=>g.phase_accuracy[p])),b:mean(previous.map(g=>g.phase_accuracy[p]))})).filter(p=>p.r!=null&&p.b!=null).sort((a,b)=>(a.r-a.b)-(b.r-b.b))[0];if(phaseD&&phaseD.r-phaseD.b<-.5)ins.push('Largest phase decline: '+phaseD.p+' ('+signed(phaseD.r-phaseD.b)+' pp).');
 }else ins.push('At least five games in each comparison window are needed for a meaningful recent-vs-prior view.');
 const leads=gs.filter(g=>g.lead);if(leads.length)ins.push('Sustained lead in '+leads.length+' games; '+leads.filter(g=>g.lead_lost).length+' later fell below an even evaluation. '+leads.filter(g=>g.score===1).length+' ended in wins.');
 $('insights').innerHTML=ins.map(x=>'<div class="insight">'+esc(x)+'</div>').join('');
 renderArchive();populateGamePicker();
}
function renderArchive(){
 const q=$('search').value.toLowerCase();const gs=filtered.filter(g=>(g.opponent+' '+g.opening+' '+g.color+' '+g.eco).toLowerCase().includes(q));
 $('archive').innerHTML=gs.map(g=>'<tr tabindex="0" class="clickable" data-id="'+esc(g.id)+'"><td>'+esc(date(g))+'</td><td>'+esc(g.opponent)+' <span class="muted">'+esc(g.opponent_rating??'')+'</span></td><td>'+esc(g.color)+'</td><td class="opening" title="'+esc(g.opening)+'">'+esc(g.opening)+'</td><td><span class="badge '+result(g).toLowerCase()+'">'+result(g)+'</span></td><td>'+fmt(g.accuracy)+'%</td><td>'+major(g)+'</td><td>'+esc(g.rating??'—')+'</td></tr>').join('')||'<tr><td colspan="8">No matching games.</td></tr>';
 $('archive-count').textContent=gs.length+' shown of '+filtered.length+' selected games. Select a row to inspect the game.';
 $('archive').querySelectorAll('tr[data-id]').forEach(r=>{const go=()=>location.hash='review/'+r.dataset.id;r.onclick=go;r.onkeydown=e=>{if(e.key==='Enter'||e.key===' ')go()}});
}
function populateGamePicker(){
 const gs=db.games;selectOptions('game-select',gs.map(g=>[g.id,date(g)+' · '+g.color+' vs '+g.opponent+' · '+result(g)]));if(current)$('game-select').value=current.summary.id;
}
function displayScore(obj,sign=1){
 if(!obj)return '—';if(obj.mate!=null)return (obj.cp*sign>=0?'+':'−')+'M'+Math.abs(obj.mate);
 return signed(sign*obj.cp/100,2);
}
function clampEval(obj,sign){return Math.max(-8,Math.min(8,obj.cp*sign/100))}
// Original vector pieces: no Unicode chess glyphs or platform emoji fonts.
const pieceShapes={
 P:'<circle cx="32" cy="19" r="9"/><path d="M26 27h12c-1 7 1 13 8 18H18c7-5 9-11 8-18Z"/>',
 R:'<path d="M13 12h9v8h5v-8h10v8h5v-8h9v13l-6 5-2 15H21l-2-15-6-5Z"/><path d="M19 30h26" fill="none" data-detail="1"/>',
 N:'<path d="M17 45c1-9 6-16 16-21-3 1-7 3-10 6l-10-3-1-7 11-9 3-5 6 5c12-2 20 9 20 24v10Z"/><path d="M24 17l2-1M38 18c6 5 8 12 8 21" fill="none" data-detail="1"/>',
 B:'<circle cx="32" cy="9" r="4"/><path d="M32 13c-6 5-12 11-12 19 0 4 3 7 7 8l-7 5h24l-7-5c4-1 7-4 7-8 0-8-6-14-12-19Z"/><path d="m37 20-7 10" fill="none" data-detail="1"/>',
 Q:'<path d="M12 19l11 10 1-16 8 14 8-14 1 16 11-10-7 22 2 4H17l2-4Z"/><circle cx="12" cy="16" r="3.7"/><circle cx="24" cy="10" r="3.7"/><circle cx="40" cy="10" r="3.7"/><circle cx="52" cy="16" r="3.7"/><path d="M21 35h22" data-detail="1" fill="none"/>',
 K:'<path d="M29 5h6v6h7v6h-7v9h-6v-9h-7v-6h7Z"/><path d="M32 26C23 11 11 20 14 31c2 7 9 9 10 14h16c1-5 8-7 10-14 3-11-9-20-18-5Z"/><path d="M32 26v13M23 36h18" data-detail="1" fill="none"/>'
};
function pieceMarkup(p){
 if(!p)return '';
 const type=p.toUpperCase(),shape=pieceShapes[type];if(!shape)return '';
 const white=p===type,fill=white?'#fff8e9':'#243143',outline=white?'#263749':'#eff4f7';
 return '<svg class="chess-piece '+(white?'white':'black')+'" data-piece="'+p+'" viewBox="0 0 64 64" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><g fill="'+fill+'" stroke="'+outline+'" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">'+shape+'<path d="M18 45h28l4 6H14Z"/><rect x="12" y="51" width="40" height="6" rx="2"/></g></svg>';
}
function fenMap(fen){
 let result={};fen.split(' ')[0].split('/').forEach((row,i)=>{let col=0;for(const p of row){if(/[1-8]/.test(p))col+=Number(p);else{result['abcdefgh'[col]+(8-i)]=p;col++}}});return result;
}
function showPosition(){
 if(!current)return;const g=current.summary,row=ply?current.moves[ply-1]:null,fen=ply?(showBefore?row.before_fen:row.fen):current.initial_fen;
 const map=fenMap(fen),black=(g.color==='black')!==flipped,files=black?'hgfedcba':'abcdefgh',ranks=black?[1,2,3,4,5,6,7,8]:[8,7,6,5,4,3,2,1];
 let markup='';for(const [i,r] of ranks.entries())for(const [j,f] of [...files].entries()){let sq=f+r,p=map[sq],highlight=row&&(sq===row.uci.slice(0,2)||sq===row.uci.slice(2,4))&&!showBefore;const cls=(i+j)%2?'dark':'light';markup+='<div class="square '+cls+(highlight?' highlight':'')+'" title="'+sq+'">' +pieceMarkup(p)+(j===0?'<span class="coord rank">'+r+'</span>':'')+(i===7?'<span class="coord file">'+f+'</span>':'')+'</div>'}
 $('board').innerHTML=markup;$('board').setAttribute('aria-label','Position '+(ply?(showBefore?'before ':'after ')+row.san:'at start')+'; '+(black?'Black':'White')+' orientation.');
 let obj=ply?(showBefore?row.eval_before:row.eval_after):g.start_eval,sign=g.color==='white'?1:-1;
 let playerEval=clampEval(obj,sign);$('eval-fill').style.height=(50+50*playerEval/8)+'%';$('eval-fill').style.background=colors.teal;$('eval-text').textContent=displayScore(obj,sign);
 $('board-caption').textContent=ply?(showBefore?'Before ':'After ')+row.number+(row.side==='white'?'. ':'... ')+row.san+' · '+(fen.split(' ')[1]==='w'?'White':'Black')+' to move':'Initial position · White to move';
 $('before').textContent=showBefore?'After move':'Before move';$('before').disabled=!ply;$('first').disabled=!ply;$('prev').disabled=!ply;$('next').disabled=ply===current.moves.length;$('last').disabled=ply===current.moves.length;
 if(!row){$('move-grade').textContent='Start';$('move-grade').className='badge';$('move-detail').innerHTML='<p class="detail-number">Initial position</p><p class="muted">Select a move on the chart or in the move history.</p>'}
 else{
  $('move-grade').className='badge '+row.grade;$('move-grade').textContent=row.grade;
  const clock=row.clock==null?'—':Math.floor(row.clock/60)+':'+String(Math.floor(row.clock%60)).padStart(2,'0');
  $('move-detail').innerHTML='<p class="detail-number">'+row.number+(row.side==='white'?'. ':'... ')+esc(row.san)+'</p><p class="muted">'+row.side+' · '+row.phase+'</p><div class="detail-grid"><div class="mini"><span>Move accuracy</span><strong>'+fmt(row.accuracy)+'%</strong></div><div class="mini"><span>Expected score loss</span><strong>'+fmt(row.loss)+' pp</strong></div><div class="mini"><span>Evaluation before</span><strong>'+displayScore(row.eval_before,sign)+'</strong></div><div class="mini"><span>Evaluation after</span><strong>'+displayScore(row.eval_after,sign)+'</strong></div><div class="mini"><span>Clock remaining</span><strong>'+clock+'</strong></div><div class="mini"><span>Time used</span><strong>'+fmt(row.spent)+'s</strong></div></div><div class="pv"><strong>Engine preference: '+esc(row.best)+'</strong><p class="muted small">'+esc(row.pv.join(' '))+'</p>'+(row.reply.length?'<p class="small">After actual move: '+esc(row.reply.join(' '))+'</p>':'')+'<p class="footnote">Search depth '+esc(row.depth??'—')+' · fixed node budget</p></div><div class="tag-list">'+row.tags.map(t=>'<span class="tag">'+esc(db.tags[t]||t)+'</span>').join('')+'</div>';
 }
 $('move-rows').querySelectorAll('tr').forEach(r=>r.classList.toggle('selected',Number(r.dataset.ply)===ply));
 const target=$('move-rows').querySelector('tr.selected');if(target){const sc=target.closest('.scroll');if(target.offsetTop<sc.scrollTop||target.offsetTop+target.offsetHeight>sc.scrollTop+sc.clientHeight)sc.scrollTop=Math.max(0,target.offsetTop-sc.clientHeight/2)}
 const evals=[clampEval(g.start_eval,sign),...current.moves.map(r=>clampEval(r.eval_after,sign))];
 setChart('eval-chart',[{data:evals,color:colors.teal,width:2,points:false}],{min:-8,max:8,selected:ply,labels:['Start',...current.moves.map(r=>r.number+(r.side==='white'?'.':'...'))],tick:v=>signed(v,0),click:i=>{ply=i;showBefore=false;showPosition()}});
}
function rows(){
 if(!current)return;const g=current.summary,sign=g.color==='white'?1:-1;
 $('move-rows').innerHTML=current.moves.filter(r=>!$('own-only').checked||r.side===g.color).map(r=>'<tr class="clickable" tabindex="0" data-ply="'+r.ply+'"><td>'+r.number+(r.side==='white'?'. ':'... ')+esc(r.san)+'</td><td>'+displayScore(r.eval_after,sign)+'</td><td>'+fmt(r.accuracy)+'%</td><td><span class="badge '+r.grade+'">'+r.grade+'</span></td></tr>').join('');
 $('move-rows').querySelectorAll('tr').forEach(r=>{const go=()=>{ply=Number(r.dataset.ply);showBefore=false;showPosition()};r.onclick=go;r.onkeydown=e=>{if(e.key==='Enter'||e.key===' ')go()}});
}
function moments(el,ids,weak){
 const rs=ids.map(p=>current.moves[p-1]).filter(Boolean);el.innerHTML=rs.map(r=>'<div class="moment"><div><strong>'+r.number+(r.side==='white'?'. ':'... ')+esc(r.san)+' · '+(weak?fmt(r.loss)+' pp lost':fmt(r.accuracy)+'% accuracy')+'</strong><p>'+esc(r.tags.map(t=>db.tags[t]||t).join(' · '))+'</p>'+(weak?'<p>Preferred: '+esc(r.best)+'</p>':'')+'</div><button class="secondary" data-ply="'+r.ply+'">Inspect</button></div>').join('')||'<p class="empty">'+(weak?'No moves exceeded the slip threshold.':'No precise forcing moves tagged in this game.')+'</p>';
 el.querySelectorAll('button').forEach(b=>b.onclick=()=>{ply=Number(b.dataset.ply);showBefore=true;showPosition();$('board').scrollIntoView({block:'nearest',behavior:'smooth'})});
}
async function openGame(id,inspectPly=0){
 if(!id)return;
 const seq=++requestSeq;selectedId=id;$('review-loading').classList.remove('hidden');$('review-loading').textContent='Loading game…';$('review-content').classList.add('hidden');
 try{const response=await fetch('data/games/'+encodeURIComponent(id)+'.json',{cache:'no-store'});if(!response.ok)throw Error('Game unavailable');const payload=await response.json();if(seq!==requestSeq)return;current=payload;
 const g=current.summary;ply=Math.max(0,Math.min(current.moves.length,inspectPly||0));showBefore=ply>0;flipped=false;$('game-select').value=id;
 $('review-subtitle').textContent=date(g)+' · '+g.username+' ('+(g.rating??'—')+') as '+g.color+' vs '+g.opponent+' ('+(g.opponent_rating??'—')+') · '+g.time_control+' · '+g.opening;
 $('review-kpis').innerHTML=metric('Result',result(g),g.termination,g.score===1?'positive':g.score===0?'negative':'')+metric('Your accuracy',fmt(g.accuracy)+'%','Opponent '+fmt(g.opponent_accuracy)+'%')+metric('Major errors',major(g),'Critical '+(g.grades.Critical||0)+' · slips '+(g.grades.Slip||0))+metric('Avg. centipawn loss',fmt(g.acpl,0),'Capped at 1000 per move');
 $('review-loading').classList.add('hidden');$('review-content').classList.remove('hidden');rows();phaseBars($('review-phases'),[g],[]);moments($('critical'),g.critical,true);moments($('strengths'),g.strengths,false);const precise=g.grades.Precise||0,sound=g.grades.Sound||0;const strongPhase=Object.entries(g.phase_accuracy).filter(([k,v])=>v!=null).sort((a,b)=>b[1]-a[1])[0];$('strengths').insertAdjacentHTML('afterbegin','<div class="insight">'+esc(precise+' precise and '+sound+' sound moves out of '+g.own_moves+'. '+(strongPhase?'Highest phase accuracy: '+strongPhase[0]+' ('+pct(strongPhase[1])+').':''))+'</div>');
 const sorted=Object.entries(g.tags).filter(([t])=>!['forcing_play','sound_quiet'].includes(t)).sort((a,b)=>b[1]-a[1]);
 let advice={forced_mate:'Check all opponent checks and mating continuations before committing to your own move.',loose_material:'After choosing a candidate move, ask which of your pieces can be captured immediately. Calculate the opponent’s best reply.',missed_tactic:'Scan checks, captures and threats for both sides before choosing a quiet move.',king_pressure:'Prioritise king safety and opponent checks, even when materially ahead.',pawn_commitment:'Before advancing a pawn, check central tension, king cover and the squares it will stop defending.',low_clock:'Reserve time for forcing positions and avoid committing too quickly in earlier moves.',quiet_error:'When there is no tactic, identify your least active piece, compare candidate plans and check what the opponent wants.'};
 $('takeaway').textContent=sorted.length?db.tags[sorted[0][0]]+' appeared '+sorted[0][1]+' time(s). '+(advice[sorted[0][0]]||'Review the tagged moves.')+(g.lead_lost?' You also lost a sustained evaluation lead; replay the point where it disappeared.':''):'No significant error pattern was tagged. Replay the critical positions to consolidate the game.';
 $('source-game').hidden=!/^https:\/\/www\.chess\.com\//.test(g.link);$('source-game').href=$('source-game').hidden?'#':g.link;showPosition();
 }catch(e){if(seq===requestSeq)$('review-loading').textContent='Could not open game: '+e.message;}
}
function navigate(force=false){
 acceptPuzzleCaptureLink();
 let path=location.hash.slice(1)||'progress';const oldView=view;view=path.startsWith('review')?'review':path.startsWith('openings')?'openings':path.startsWith('puzzles')?'puzzles':path.startsWith('training')?'training':'progress';if(oldView!==view)window.scrollTo(0,0);
 for(const name of ['progress','review','openings','puzzles','training']){$(name+'-view').classList.toggle('hidden',view!==name);$('nav-'+name).classList.toggle('active',view===name)}
 if(view==='review'){let [,rid,p]=path.split('/'),id=rid||selectedId||db.games[0]?.id,inspect=Number(p)||0;if(id&&id!==current?.summary.id)openGame(id,inspect);else if(current){if(p){ply=Math.max(0,Math.min(current.moves.length,inspect));showBefore=true}showPosition()}else $('review-content').classList.add('hidden')}
 else if(view==='openings')loadOpenings(force===true);
 else if(view==='puzzles'){loadPuzzlePage(force===true);scrollStagedPuzzleCapture()}
 else if(view==='training')loadTraining(force===true);
 else renderProgress();
}
const hosted=location.hostname==='pofadder11.github.io';
function dataUrl(path,force=false){return hosted&&force?path+'?refresh='+Date.now():path}
function syncIsStale(){const s=db.sync||{};return !!s.last_success&&Date.now()-Date.parse(s.last_success)>90*60*1000}
function statusText(){
 const s=db.sync||{};if(s.state==='error'||s.state==='partial')return 'Sync issue · '+(s.error||'see logs');
 if(s.last_success){const age=Math.max(0,Math.floor((Date.now()-Date.parse(s.last_success))/60000)),relative=age<1?'just now':age<60?age+'m ago':Math.floor(age/60)+'h '+age%60+'m ago';return (syncIsStale()?'Sync overdue · ':'Synced ')+relative}
 return 'PGN archive · '+db.games.length+' games';
}
function refreshStatus(){
 const s=db.sync||{};
 $('sync-status').textContent=statusText();$('sync-status').title=s.last_success?'Last success: '+new Date(s.last_success).toLocaleString():statusText();
 $('sync-status').classList.toggle('sync-status-stale',syncIsStale()||s.state==='error'||s.state==='partial');
 $('sync-detail').textContent=db.games.length+' analysed games · '+(s.last_success?'Last successful sync: '+new Date(s.last_success).toLocaleString():'No API sync recorded.')+(s.last_attempt?' · Last attempt: '+new Date(s.last_attempt).toLocaleString():'')+(s.error?' · '+s.error:'');
 $('sync-note').textContent=local?'Start a local sync to import completed games, or reload already published data.':hosted?'Hourly sync target; GitHub checks four scheduler slots per hour and skips recent successful imports. GitHub may delay or drop scheduled runs. To force a new import, open GitHub, choose Run workflow → Run workflow on main. Return here after the run finishes and reload published data.': 'This is an offline or static archive. Reload published data to check for available updates.';
 $('sync-github').classList.toggle('hidden',!hosted);$('sync-local').classList.toggle('hidden',!local);
}
async function loadIndex(force=false){
 try{const r=await fetch(dataUrl('data/index.json',force),{cache:'no-store'});if(!r.ok)throw Error('Archive missing');const t=await r.text();if(t===lastIndex&&!force){refreshStatus();return true}lastIndex=t;db=JSON.parse(t);
  const users=[...new Set(db.games.map(g=>g.username))],categories=[...new Set(db.games.map(g=>g.category))],profiles=[...new Set(db.games.map(g=>g.profile))];
  selectOptions('player',users.map(u=>[u,u]));selectOptions('category',[['all','All'],...categories.map(c=>[c,c[0].toUpperCase()+c.slice(1)])]);selectOptions('profile',profiles.map(p=>[p,p]));selectOptions('pace',[['all','All'],...[...new Set(db.games.map(g=>g.time_control))].map(tc=>[tc,tc])]);
  refreshStatus();populateGamePicker();navigate(force);return true;
 }catch(e){$('sync-status').textContent='Archive unavailable';if(!db.games.length)$('kpis').innerHTML='<p class="empty">Unable to load the archive. Reload published data or check the workflow logs.</p>';return false}
}
async function checkLocal(){
 if(hosted||location.protocol==='file:'){local=false;refreshStatus();return}
 try{const r=await fetch('/api/status',{cache:'no-store'});if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error();const s=await r.json();local=true;refreshStatus();$('sync-local').disabled=s.running||s.offline;$('sync-local').textContent=s.running?'Syncing…':s.offline?'Offline':'Start local sync';if(s.running)$('sync-detail').textContent=s.message}catch(e){local=false;refreshStatus()}
}
$('sync-now').onclick=()=>{const panel=$('sync-panel'),opening=panel.classList.contains('hidden');panel.classList.toggle('hidden',!opening);$('sync-now').setAttribute('aria-expanded',String(opening));if(opening){refreshStatus();panel.scrollIntoView({block:'nearest'})}};
$('sync-close').onclick=()=>{$('sync-panel').classList.add('hidden');$('sync-now').setAttribute('aria-expanded','false')};
$('sync-local').onclick=async()=>{if(!local)return;$('sync-local').disabled=true;try{const r=await fetch('/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});const d=await r.json();if(!r.ok)throw Error(d.error||'Sync failed');$('refresh-message').textContent=d.message;setTimeout(checkLocal,1000)}catch(e){$('refresh-message').textContent=e.message;$('sync-local').disabled=false}};
$('reload-data').onclick=async()=>{const b=$('reload-data'),before=db.sync?.last_success;b.disabled=true;$('refresh-message').textContent='Checking the published archive…';const ok=await loadIndex(true);b.disabled=false;$('refresh-message').textContent=!ok?'Could not reload the archive. Try again.':before===db.sync?.last_success?'Archive reloaded; no newer successful sync has been published yet.':'New archive loaded · '+db.games.length+' games.'};
initOpeningPage();
initPuzzlePage();
trainInit();
['player','category','pace','side','profile','sample','exclude'].forEach(id=>$(id).onchange=renderProgress);
$('search').oninput=renderArchive;$('game-select').onchange=()=>location.hash='review/'+$('game-select').value;
$('own-only').onchange=()=>{rows();showPosition()};$('flip').onclick=()=>{flipped=!flipped;showPosition()};$('before').onclick=()=>{showBefore=!showBefore;showPosition()};
function step(v){if(!current)return;ply=Math.max(0,Math.min(current.moves.length,v));showBefore=false;showPosition()}
$('first').onclick=()=>step(0);$('prev').onclick=()=>step(ply-1);$('next').onclick=()=>step(ply+1);$('last').onclick=()=>step(current?.moves.length||0);
document.addEventListener('keydown',e=>{if(view!=='review'||['INPUT','SELECT','TEXTAREA','BUTTON','A'].includes(document.activeElement?.tagName))return;if(e.key==='ArrowLeft'){e.preventDefault();step(ply-1)}if(e.key==='ArrowRight'){e.preventDefault();step(ply+1)}});
$('method-toggle').onclick=()=>$('methodology').classList.toggle('hidden');
window.addEventListener('hashchange',()=>navigate());loadIndex(true).then(checkLocal);
setInterval(async()=>{await loadIndex();await checkLocal()},30000);
