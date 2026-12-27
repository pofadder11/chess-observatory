"""Fetch only documented public puzzle summary statistics; not individual attempts."""
import argparse
import datetime as dt
import json
import os
import pathlib
import urllib.request
from urllib.parse import quote

def now(): return dt.datetime.now(dt.timezone.utc).isoformat()

def rating_record(data):
    if not isinstance(data, dict): return None
    rating, date = data.get('rating'), data.get('date')
    if not isinstance(rating, int) or isinstance(rating, bool) or rating < 0: return None
    return {'rating': rating, 'date': date if isinstance(date, int) else None}

def extract(data):
    tactics = data.get('tactics') or {}
    rush = (data.get('puzzle_rush') or {}).get('best') or {}
    score, attempts = rush.get('score'), rush.get('total_attempts')
    return {'highest': rating_record(tactics.get('highest')),
            'lowest': rating_record(tactics.get('lowest')),
            'rush_best': {'score': score, 'total_attempts': attempts} if type(score) is int and score >= 0 and type(attempts) is int and attempts >= score else None}

def sync(user, path, contact=''):
    stamp = now()
    try:
        previous = json.loads(path.read_text(encoding='utf-8'))
    except (FileNotFoundError, ValueError):
        previous = {}
    out = dict(previous, version=1, username=user, last_attempt=stamp)
    try:
        url = 'https://api.chess.com/pub/player/'+quote(user,safe='')+'/stats'
        request = urllib.request.Request(url,headers={'User-Agent':'ChessObservatory/1.0 ('+(contact or user)+')','Accept':'application/json'})
        with urllib.request.urlopen(request,timeout=30) as response:
            values = extract(json.load(response))
        out.update(values, state='ok', last_success=now(), error=None)
    except Exception as error:
        # Preserve the last good public snapshot on transient API errors.
        out.update(state='error', error=type(error).__name__)
        print('Public puzzle summary unavailable:',type(error).__name__,flush=True)
    path.parent.mkdir(parents=True,exist_ok=True)
    temp = path.with_suffix('.json.tmp')
    temp.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    temp.replace(path)
    return out

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--user',default='ttauell')
    parser.add_argument('--output',type=pathlib.Path,default=pathlib.Path(__file__).resolve().parent/'web'/'data'/'puzzle_stats.json')
    args=parser.parse_args()
    print(json.dumps(sync(args.user,args.output,os.environ.get('CHESS_CONTACT','')),ensure_ascii=False))
