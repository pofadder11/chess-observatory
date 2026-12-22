"""Completed-game, post-game analysis with Stockfish. No interaction with live games."""
import argparse, collections, csv, datetime as dt, hashlib, io, json, math, os, pathlib, re, shutil, statistics, sys, time, urllib.request
import chess, chess.engine, chess.pgn
ROOT=pathlib.Path(__file__).resolve().parent
DATA=ROOT/'web'/'data'; GAMES=DATA/'games'
DEFAULT_NODES=30000
USERNAME='ttauell'
TAG_NAMES={
 'forced_mate':'Mate threat / missed mate', 'loose_material':'Material exposed', 'missed_tactic':'Missed forcing opportunity',
 'king_pressure':'King under immediate pressure', 'pawn_commitment':'Pawn advance under pressure', 'low_clock':'Low clock',
 'quiet_error':'Non-forcing positional error', 'forcing_play':'Accurate forcing move', 'sound_quiet':'Accurate quiet move'}
def utcnow(): return dt.datetime.now(dt.timezone.utc)
def atomic(path, value):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix(path.suffix+'.tmp'); tmp.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf-8'); os.replace(tmp,path)
def read(path,default=None):
    try: return json.loads(path.read_text(encoding='utf-8'))
    except FileNotFoundError: return default
def mean(xs): return round(statistics.mean(xs),2) if xs else None
def expected(cp):
    return 100/(1+math.exp(-max(-4000,min(4000,cp))/250))
def classification(drop):
    return 'Critical' if drop>=25 else 'Major' if drop>=12 else 'Slip' if drop>=5 else 'Sound' if drop>=1 else 'Precise'
def estimated_accuracy(drop): return round(100*math.exp(-drop/35),1)
def position_score(info, side):
    s=info['score'].pov(side)
    return {'cp':s.score(mate_score=10000),'mate':s.mate()}
def engine_command(explicit=None):
    if explicit:
        import shlex
        return shlex.split(explicit)
    if os.environ.get('STOCKFISH_COMMAND'):
        import shlex
        return shlex.split(os.environ['STOCKFISH_COMMAND'])
    lite=list((ROOT/'node_modules'/'stockfish'/'src').glob('*lite-single*.js'))
    if lite and shutil.which('node'): return ['node',str(lite[0])]
    sf=shutil.which('stockfish')
    if sf:return [sf]
    for path in ['/usr/games/stockfish','/opt/homebrew/bin/stockfish','/usr/local/bin/stockfish']:
        if pathlib.Path(path).exists():return [path]
    raise RuntimeError('Engine missing. Run npm install (Node.js required), or install Stockfish and specify --engine.')
def new_engine(command): return chess.engine.SimpleEngine.popen_uci(command,timeout=60)
def phase(b):
    nonpawn=sum(len(b.pieces(p,c))*v for p,v in [(chess.KNIGHT,3),(chess.BISHOP,3),(chess.ROOK,5),(chess.QUEEN,9)] for c in [True,False])
    if nonpawn<=14 or (not b.queens and nonpawn<=20):return 'endgame'
    return 'opening' if b.fullmove_number<=10 else 'middlegame'
def material(b, color): return sum(v*(len(b.pieces(p,color))-len(b.pieces(p,not color))) for p,v in [(1,1),(2,3),(3,3),(4,5),(5,9)])
def tc_category(tc):
    try:
        if '/' in tc:return 'daily'
        p=tc.split('+'); seconds=int(p[0])+40*(int(p[1]) if len(p)>1 else 0)
        return 'bullet' if seconds<180 else 'blitz' if seconds<600 else 'rapid' if seconds<3600 else 'classical'
    except (ValueError,AttributeError):return 'unknown'
def clocks(tc):
    try:
        a=tc.split('+'); return int(a[0]),int(a[1]) if len(a)>1 else 0
    except:return None,0
def date_of(h):
    day=h.get('UTCDate') or h.get('Date','????.??.??')
    stamp=day.replace('.','-')+'T'+(h.get('UTCTime') or h.get('StartTime') or '00:00:00')+'Z'
    try:return dt.datetime.fromisoformat(stamp.replace('Z','+00:00')).isoformat().replace('+00:00','Z')
    except ValueError:return '1970-01-01T00:00:00Z'
def game_id(game):
    link=game.headers.get('Link','')
    if link:
        return hashlib.sha256(link.rstrip('/').encode()).hexdigest()[:24]
    h=game.headers; payload='|'.join([h.get(k,'') for k in ('White','Black','Date','UTCDate','UTCTime','Result','TimeControl')]+[m.uci() for m in game.mainline_moves()])
    return hashlib.sha256(payload.encode()).hexdigest()[:24]
def iter_pgn(text):
    stream=io.StringIO(text)
    while (g:=chess.pgn.read_game(stream)) is not None:
        if not g.errors and g.headers.get('Result') in ('1-0','0-1','1/2-1/2') and g.end().board().ply()>0:
            yield g
def meta(game,user,category=None):
    h=game.headers; iswhite=h.get('White','').lower()==user.lower()
    if not iswhite and h.get('Black','').lower()!=user.lower():return None
    color='white' if iswhite else 'black'; opp='Black' if iswhite else 'White'; own='White' if iswhite else 'Black'
    score=0.5 if h['Result']=='1/2-1/2' else int(h['Result']==('1-0' if iswhite else '0-1'))
    rating=lambda x:int(x) if str(x).isdigit() else None
    op=h.get('ECOUrl','').split('/')[-1].replace('-',' ') or h.get('Opening',h.get('ECO','Unknown'))
    return dict(id=game_id(game),date=date_of(h),username=h[own],opponent=h[opp],color=color,rating=rating(h.get(own+'Elo')),opponent_rating=rating(h.get(opp+'Elo')),result=h['Result'],score=score,opening=op,eco=h.get('ECO',''),time_control=h.get('TimeControl',''),category=category or tc_category(h.get('TimeControl','')),link=h.get('Link',''),termination=h.get('Termination',''),plies=game.end().board().ply()-game.board().ply())
def reason_tags(b,move,best,after,drop,played_info,best_info,clock):
    tags=[]
    if drop<5:
        if drop<1:
            tags.append('forcing_play' if b.is_capture(move) or b.gives_check(move) else 'sound_quiet')
        return tags
    if clock is not None and clock<30:tags.append('low_clock')
    if ((played_info['mate'] is not None and played_info['cp']<0 and not (best_info['mate'] is not None and best_info['cp']<0)) or
        (best_info['mate'] is not None and best_info['cp']>0 and not (played_info['mate'] is not None and played_info['cp']>0))):
        tags.append('forced_mate')
    pv=after.get('pv',[])
    if pv:
        reply=pv[0]
        bb=b.copy();bb.push(move)
        if bb.is_capture(reply) and bb.piece_at(reply.to_square) and bb.piece_at(reply.to_square).piece_type!=chess.PAWN:
            tags.append('loose_material')
        if bb.gives_check(reply):tags.append('king_pressure')
    if best!=move and (b.is_capture(best) or b.gives_check(best)):tags.append('missed_tactic')
    if b.piece_type_at(move.from_square)==chess.PAWN and not b.is_capture(move):tags.append('pawn_commitment')
    if not tags or tags==['low_clock']:tags.append('quiet_error')
    return list(dict.fromkeys(tags))
def san_line(b,pv,n=8):
    x=b.copy(); result=[]
    for m in pv[:n]:
        if m not in x.legal_moves:break
        result.append(x.san(m));x.push(m)
    return result
def analyse(game,meta_,engine,nodes):
    b=game.board(); user_color=meta_['color']=='white'; base,inc=clocks(meta_['time_control']);remaining={True:base,False:base}
    limit=chess.engine.Limit(nodes=nodes); analysis_key=object()
    # Use position best evaluation before every move; actual line scored from the next position at the same node budget.
    info=engine.analyse(b,limit,game=analysis_key); start=position_score(info,True)
    rows=[]
    for node in game.mainline():
        move=node.move; side=b.turn; pre=b.copy(); num=b.fullmove_number; san=b.san(move); best=info['pv'][0]
        pre_score=position_score(info,side); pre_white=position_score(info,True); best_line=san_line(b,info['pv'])
        before_fen=b.fen(); ph=phase(b); b.push(move)
        if b.is_game_over(claim_draw=False):
            out=b.outcome(claim_draw=False)
            if out and out.winner is not None: 
                terminal=chess.engine.Mate(0)
                next_info={'score':chess.engine.PovScore(terminal,b.turn),'pv':[],'depth':0}
            else: next_info={'score':chess.engine.PovScore(chess.engine.Cp(0),b.turn),'pv':[],'depth':0}
        else:next_info=engine.analyse(b,limit,game=analysis_key)
        played=position_score(next_info,side); after_white=position_score(next_info,True)
        # Same best move = no loss, even if search horizon differs.
        drop=0 if move==best else max(0,expected(pre_score['cp'])-expected(played['cp']))
        cp_loss=0 if move==best else max(0,pre_score['cp']-played['cp'])
        clock=node.clock(); spent=None
        if clock is not None and remaining[side] is not None:spent=max(0,round(remaining[side]+inc-clock,1))
        remaining[side]=clock
        tags=reason_tags(pre,move,best,next_info,drop,played,pre_score,clock)
        rows.append(dict(ply=len(rows)+1,number=num,side='white' if side else 'black',san=san,uci=move.uci(),best=pre.san(best),best_uci=best.uci(),pv=best_line,reply=san_line(b,next_info.get('pv',[]),5),fen=b.fen(),before_fen=before_fen,eval_before=pre_white,eval_after=after_white,loss=round(drop,2),cp_loss=cp_loss,accuracy=estimated_accuracy(drop),grade=classification(drop),phase=ph,clock=clock,spent=spent,tags=tags,depth=info.get('depth'),material=material(b,user_color)))
        info=next_info
    own=[r for r in rows if r['side']==meta_['color']]; other=[r for r in rows if r['side']!=meta_['color']]
    phase_acc={p:mean([r['accuracy'] for r in own if r['phase']==p]) for p in ['opening','middlegame','endgame']}
    tag_counts=collections.Counter(t for r in own for t in r['tags'])
    grades=collections.Counter(r['grade'] for r in own)
    user_sign=1 if user_color else -1
    eval_own=[r['eval_after']['cp']*user_sign for r in own]
    persistent=any(a>=150 and b>=150 for a,b in zip(eval_own,eval_own[1:]))
    squandered=persistent and any(a>=150 and any(v<0 for v in eval_own[i+1:]) for i,a in enumerate(eval_own))
    weaknesses=sorted([r for r in own if r['loss']>=5],key=lambda r:-r['loss'])[:5]
    strengths=[r for r in own if r['grade']=='Precise' and ('forcing_play' in r['tags'])][:5]
    summary=dict(meta_,engine=engine.id.get('name','Stockfish'),nodes=nodes,model='expected-score-v1',analysed_at=utcnow().isoformat(),accuracy=mean([r['accuracy'] for r in own]),opponent_accuracy=mean([r['accuracy'] for r in other]),acpl=mean([min(r['cp_loss'],1000) for r in own]),phase_accuracy=phase_acc,own_moves=len(own),grades=dict(grades),tags=dict(tag_counts),critical=[r['ply'] for r in weaknesses],strengths=[r['ply'] for r in strengths],lead=persistent,lead_lost=squandered,avg_think=mean([r['spent'] for r in own if r['spent'] is not None]),start_eval=start,final_eval=rows[-1]['eval_after'],profile=f"{engine.id.get('name','Stockfish')} / {nodes} nodes / expected-score-v1")
    return {'summary':summary,'moves':rows,'initial_fen':game.board().fen()}
def rebuild_index(extra=None):
    GAMES.mkdir(parents=True,exist_ok=True); games=[]
    for f in GAMES.glob('*.json'):
        try: games.append(read(f)['summary'])
        except (KeyError,ValueError,TypeError):print('Ignoring corrupted game',f,file=sys.stderr)
    games.sort(key=lambda g:(g['date'],g['id']),reverse=True)
    old=read(DATA/'index.json',{}) or {}
    status=dict(old.get('sync',{})); status.update(extra or {})
    atomic(DATA/'index.json',dict(games=games,sync=status,tags=TAG_NAMES))
    with (DATA/'games.csv.tmp').open('w',newline='',encoding='utf-8') as f:
        fields=['id','date','username','opponent','color','rating','opponent_rating','score','opening','category','time_control','accuracy','opponent_accuracy','acpl','own_moves','lead','lead_lost','avg_think','profile','link','opening_accuracy','middlegame_accuracy','endgame_accuracy','critical','major','slip']+[f'tag_{t}' for t in TAG_NAMES]
        wr=csv.DictWriter(f,fieldnames=fields,extrasaction='ignore');wr.writeheader()
        for g in games:
            wr.writerow(dict(g,**{p+'_accuracy':v for p,v in g['phase_accuracy'].items()},**{f'tag_{t}':g['tags'].get(t,0) for t in TAG_NAMES},critical=g['grades'].get('Critical',0),major=g['grades'].get('Major',0),slip=g['grades'].get('Slip',0)))
    os.replace(DATA/'games.csv.tmp',DATA/'games.csv')
    with (DATA/'moves.csv.tmp').open('w',newline='',encoding='utf-8') as f:
        fields=['game_id','date','opponent','ply','number','side','is_player','san','uci','best','pv','phase','accuracy','loss','cp_loss','grade','eval_before_white_cp','eval_after_white_cp','mate_after_white','clock','spent','tags','depth','fen','profile']
        wr=csv.DictWriter(f,fieldnames=fields,extrasaction='ignore');wr.writeheader()
        for g in games:
            game=read(GAMES/(g['id']+'.json'))
            for r in game['moves']:
                wr.writerow(dict(r,game_id=g['id'],date=g['date'],opponent=g['opponent'],is_player=r['side']==g['color'],pv=' '.join(r['pv']),tags=';'.join(r['tags']),eval_before_white_cp=r['eval_before']['cp'],eval_after_white_cp=r['eval_after']['cp'],mate_after_white=r['eval_after']['mate'],profile=g['profile']))
    os.replace(DATA/'moves.csv.tmp',DATA/'moves.csv')
    from opening_data import build
    build(DATA, games)
    return len(games)
def api_months(months):
    now=utcnow(); y,m=now.year,now.month
    for _ in range(months):
        yield f'{y:04}/{m:02}'
        m-=1
        if m<1:y-=1;m=12
def api_games(user,months,contact):
    from urllib.parse import quote
    for month in api_months(months):
        url=f'https://api.chess.com/pub/player/{quote(user,safe="")}/games/{month}'
        req=urllib.request.Request(url,headers={'User-Agent':f'ChessObservatory/1.0 ({contact or user})','Accept':'application/json'})
        with urllib.request.urlopen(req,timeout=45) as resp:
            payload=json.load(resp)
        for rec in payload.get('games',[]):
            if rec.get('rules')!='chess' or not rec.get('end_time') or not rec.get('pgn'):continue
            for g in iter_pgn(rec['pgn']):yield g,rec.get('time_class')
def candidates(args,do_api=False):
    for p in args.pgn or []:
        for g in iter_pgn(pathlib.Path(p).read_text(encoding='utf-8-sig')):yield g,None
    if do_api:
        yield from api_games(args.user,args.months,args.contact)
def run_import(args,do_api=False):
    engine=None; count=0; seen=0; errors=[]; status={'last_attempt':utcnow().isoformat()} if do_api else {}
    try:
        for game,category in candidates(args,do_api):
            m=meta(game,args.user,category)
            if not m or m['category'] not in args.categories.split(',') or game.headers.get('Variant','Standard') not in ('Standard','Chess','Normal'):continue
            seen+=1; path=GAMES/(m['id']+'.json')
            if path.exists() and not args.force:continue
            if engine is None:
                engine=new_engine(engine_command(args.engine)); print('Engine:',engine.id,flush=True)
            try:
                obj=analyse(game,m,engine,args.nodes);atomic(path,obj);count+=1
                print(f"{count:3} | {m['date'][:10]} | {m['color']:5} | vs {m['opponent']} | accuracy {obj['summary']['accuracy']}",flush=True)
            except Exception as e:
                errors.append(f"{m['opponent']}: {e}"); print(errors[-1],file=sys.stderr,flush=True)
                if isinstance(e,chess.engine.EngineTerminatedError):raise
        if do_api:
            if errors:status.update({'state':'partial','error':'; '.join(errors[:3])})
            else:status.update({'state':'ok','last_success':utcnow().isoformat(),'error':None})
        elif errors: status.update({'state':'partial','error':'; '.join(errors[:3])})
    except Exception as e:
        errors.append(str(e)); status.update({'state':'error','error':str(e)});print('Import error:',e,file=sys.stderr,flush=True)
    finally:
        if engine:
            try:engine.quit()
            except Exception:pass
        if do_api:status.update({'new_games':count,'seen_games':seen})
        total=rebuild_index(status);print(f'{count} new analyses; {total} stored.',flush=True)
    return not errors
def parse():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('mode',choices=['import','sync','index','serve'])
    p.add_argument('--user',default=USERNAME)
    p.add_argument('--pgn',nargs='*')
    p.add_argument('--categories',default='rapid',help='Comma-separated categories: rapid,blitz,bullet,daily,classical')
    p.add_argument('--nodes',type=int,default=DEFAULT_NODES)
    p.add_argument('--engine',help='UCI command, e.g. /usr/local/bin/stockfish')
    p.add_argument('--force',action='store_true',help='Reanalyse already-stored games with selected profile')
    p.add_argument('--months',type=int,default=2)
    p.add_argument('--contact',default=os.environ.get('CHESS_CONTACT',''))
    p.add_argument('--interval',type=int,default=300)
    p.add_argument('--port',type=int,default=8765)
    p.add_argument('--offline',action='store_true')
    a=p.parse_args()
    if a.nodes<1000 or a.interval<300 or not 1<=a.months<=60:p.error('Nodes >=1000, interval >=300s, months 1–60 required.')
    return a
if __name__=='__main__':
    args=parse()
    if args.mode=='serve':
        from server import serve
        serve(args)
    elif args.mode=='index':rebuild_index()
    else:sys.exit(0 if run_import(args,args.mode=='sync') else 1)
