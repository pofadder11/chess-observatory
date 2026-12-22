"""Derive opening-training data from completed, already-analysed games."""
import json
import pathlib
import statistics

def repertoire_label(game, rows):
    """Broad, move-based families, not exact ECO diagnoses."""
    u = [r['uci'] for r in rows]
    first = u[0] if u else ''
    second = u[1] if len(u)>1 else ''
    white = game['color']=='white'
    if white and first=='d2d4' and 'c1f4' in u[:7:2]:
        return 'London (early Bf4)'
    names = {'e7e5':'...e5','c7c5':'...c5','c7c6':'...c6','e7e6':'...e6','d7d5':'...d5','d7d6':'...d6','g8f6':'...Nf6','b8c6':'...Nc6','g7g6':'...g6','b7b6':'...b6'}
    starters = {'e2e4':'1.e4','d2d4':'1.d4','c2c4':'1.c4','g1f3':'1.Nf3'}
    main=starters.get(first, 'Other first moves')
    if not white:
        return 'vs '+main+' / '+names.get(second, rows[1].get('san',second) if len(rows)>1 else 'no reply')
    return main+' / '+names.get(second, rows[1].get('san',second) if len(rows)>1 else 'no reply')

def make_game(payload):
    g=payload['summary']; rows=payload['moves']; sign=1 if g['color']=='white' else -1
    own=[r for r in rows if r['side']==g['color'] and r['number']<=10 and r['phase']=='opening']
    early=[r for r in rows if r['side']==g['color'] and 11<=r['number']<=15 and r['phase']=='middlegame']
    checkpoint=next((r['eval_after'] for r in rows if r['number']==10 and r['side']=='black'),None)
    family=repertoire_label(g,rows)
    early_opp=[r['san'] for r in rows if r['side']!=g['color'] and r['number']<=5]
    variation=' · '.join(early_opp[:3])
    if family.startswith('London'):
        ideas=[m for m in ('c5','Qb6','Bf5','Nc6','g6') if m in early_opp]
        variation += (' | '+', '.join(ideas)) if ideas else ''
    decisions=[]
    for i,r in enumerate(rows):
        if r['side']!=g['color'] or r['number']>15 or r['phase']=='endgame': continue
        reply=rows[i+1] if i+1<len(rows) else None
        decisions.append({
            'ply':r['ply'],'n':r['number'],'phase':r['phase'],'fen':r['before_fen'],
            'san':r['san'],'uci':r['uci'],'best':r['best'],'best_uci':r['best_uci'],
            'loss':r['loss'],'grade':r['grade'],'tags':r['tags'],'pv':r['pv'][:6],
            'after':r['fen'],'eval_before':r['eval_before'],'eval_after':r['eval_after'],
            'reply':reply['san'] if reply else None,'reply_fen':reply['fen'] if reply else None,
            'prefix':' '.join(x['san'] for x in rows[max(0,i-4):i])
        })
    return {'id':g['id'],'family':family,'variation':variation,
            'opening_moves':len(own),'opening_major':sum(r['grade'] in ('Major','Critical') for r in own),
            'exit_cp':None if checkpoint is None else sign*checkpoint['cp'],
            'exit_mate':None if checkpoint is None else checkpoint['mate'],
            'early_accuracy':round(statistics.mean(r['accuracy'] for r in early),2) if early else None,
            'decisions':decisions}

def build(data_dir, games=None):
    data_dir=pathlib.Path(data_dir)
    if games is None: games=json.loads((data_dir/'index.json').read_text())['games']
    items=[]
    for g in games:
        p=data_dir/'games'/(g['id']+'.json')
        items.append(make_game(json.loads(p.read_text(encoding='utf-8'))))
    path=data_dir/'openings.json'; tmp=path.with_suffix('.json.tmp')
    tmp.write_text(json.dumps({'version':1,'games':items},ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf-8')
    tmp.replace(path)
    return items

if __name__=='__main__':
    root=pathlib.Path(__file__).resolve().parent
    print(len(build(root/'web'/'data')),'games prepared')
