"""Sync a read-only Lichess history using a GitHub Actions secret.

The script defaults to aggregate statistics; the workflow explicitly enables authorized attempt publication.
Never persist the token, API account profile, raw responses or error bodies.
"""
import collections
import datetime as dt
import json
import os
import pathlib
import re
import statistics
import urllib.error
import urllib.request

USER = 'slanqui'
MAX_FETCH = 1000
MAX_ARCHIVE = 5000
ID_RE = re.compile(r'^[A-Za-z0-9]{5}$')
THEME_RE = re.compile(r'^[A-Za-z][A-Za-z0-9]{0,69}$')
# Exclude contextual metadata rather than treating it as a tactical weakness.
CONTEXT = {'opening','middlegame','endgame','short','long','veryLong','oneMove',
           'advantage','crushing','master','masterVsMaster','superGM','equality',
           'rookEndgame','bishopEndgame','pawnEndgame','knightEndgame',
           'queenEndgame','queenRookEndgame'}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()

def read_json(path):
    try:
        result=json.loads(path.read_text(encoding='utf-8'))
        return result if isinstance(result,dict) else {}
    except (OSError, ValueError):
        return {}

def request(token, path, accept):
    req = urllib.request.Request('https://lichess.org'+path, headers={
        'Authorization': 'Bearer '+token, 'Accept': accept,
        'User-Agent': 'ChessObservatory/1.0 (github.com/pofadder11/chess-observatory)'})
    # Fail closed on redirects so a credential cannot leave lichess.org.
    return urllib.request.build_opener(NoRedirect()).open(req, timeout=60)

def normalize(raw):
    p = raw.get('puzzle')
    if not isinstance(p,dict) or type(raw.get('win')) is not bool:
        raise ValueError('Unexpected puzzle activity format')
    stamp,pid,rating = raw.get('date'),p.get('id'),p.get('rating')
    if type(stamp) is not int or stamp <= 0 or not isinstance(pid,str) or not ID_RE.fullmatch(pid) or type(rating) is not int or not 0 <= rating <= 10000:
        raise ValueError('Unexpected puzzle activity fields')
    themes,solution=p.get('themes'),p.get('solution')
    if not isinstance(themes,list) or not isinstance(solution,list) or not 1 <= len(solution) <= 199:
        raise ValueError('Unexpected puzzle metadata')
    date=dt.datetime.fromtimestamp(stamp/1000,dt.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
    tags=list(dict.fromkeys(t for t in themes if isinstance(t,str) and THEME_RE.fullmatch(t)))[:20]
    # Publish only fields needed for personal analytics, not raw account data.
    return {'provider':'lichess', 'source':'lichess-api', 'mode':'unknown',
            'date':date,'date_precision':'datetime','puzzle_id':pid,
            'difficulty':rating,'result':'pass' if raw['win'] else 'fail',
            'themes':tags,'moves_total':(len(solution)+1)//2,
            'attempt_id':f'lichess:{stamp}:{pid}'}

def dedup(rows, limit=MAX_ARCHIVE):
    unique={}
    for row in rows:
        unique[row['attempt_id']]=row
    return sorted(unique.values(),key=lambda r:(r['date'],r['attempt_id']),reverse=True)[:limit]

def fetch(token):
    with request(token,'/api/account','application/json') as response:
        account=json.load(response)
    if str(account.get('id') or account.get('username') or '').lower()!=USER:
        raise ValueError('Unexpected Lichess account')
    rows=[]
    with request(token,f'/api/puzzle/activity?max={MAX_FETCH}','application/x-ndjson') as response:
        for line in response:
            if line.strip():
                rows.append(normalize(json.loads(line)))
            if len(rows)>MAX_FETCH:
                raise ValueError('Unexpected history size')
    return dedup(rows,MAX_FETCH)

def count(rows):
    return {'attempts':len(rows),'passed':sum(r['result']=='pass' for r in rows)}

def summarize(rows):
    daily=collections.defaultdict(list)
    bands=collections.defaultdict(list)
    themes=collections.defaultdict(list)
    for r in rows:
        daily[r['date'][:10]].append(r)
        bands[(r['difficulty']//200)*200].append(r)
        for t in r['themes']:
            if t not in CONTEXT: themes[t].append(r)
    stats=[]
    for theme,rs in themes.items():
        counts=count(rs)
        expected=0.0; comparable=0; actual=0
        rates={}
        for band, band_rows in bands.items():
            others=[r for r in band_rows if theme not in r['themes']]
            if len(others)>=5: rates[band]=count(others)['passed']/len(others)
        for row in rs:
            band=(row['difficulty']//200)*200
            if band in rates:
                expected+=rates[band]
                comparable+=1
                actual+=row['result']=='pass'
        stats.append(dict(theme=theme, **counts, median_rating=statistics.median(r['difficulty'] for r in rs),
                          matched_n=comparable, gap_pp=round(100*(actual-expected)/comparable,1) if comparable>=5 else None))
    stats.sort(key=lambda x:(-(x['attempts']-x['passed']),-x['attempts'],x['theme']))
    result=count(rows)
    result.update(daily=[dict(date=d,**count(rs)) for d,rs in sorted(daily.items())],
                  bands=[dict(rating=b,**count(rs)) for b,rs in sorted(bands.items())],
                  themes=stats,latest_date=rows[0]['date'] if rows else None,
                  oldest_date=rows[-1]['date'] if rows else None)
    return result

def write(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(data,separators=(',',':')),encoding='utf-8')
    tmp.replace(path)

def sync(path, token, publish_attempts=False, fetcher=fetch):
    previous=read_json(path)
    if previous.get('username')!=USER: previous={}
    # Preserve the prior aggregate on transient errors; never retain rows if
    # individual publication is off. A previous public git history is not erased.
    out={k:v for k,v in previous.items() if k in ('summary','last_success','attempts')}
    if not publish_attempts: out.pop('attempts',None)
    out.update(version=1,username=USER,publication='attempts' if publish_attempts else 'aggregate')
    if not token:
        out.update(state='unconfigured')
        out.pop('attempts',None)
        if out!=previous: write(path,out)
        print('Lichess sync not configured: add the read-only repository secret.')
        return out
    out['last_attempt']=now()
    try:
        latest=fetcher(token)
        # Full archive rows are retained only when publication is explicitly enabled.
        if publish_attempts:
            rows=dedup([*out.get('attempts', []), *latest])
            out['attempts']=rows
        else:
            rows=latest
        out.update(summary=summarize(rows),state='ok',last_success=now())
        print(f'Lichess sync successful: {len(latest)} returned, {len(rows)} included ({out["publication"]}).')
    except urllib.error.HTTPError as exc:
        out.update(state='error',error=f'HTTP {exc.code}')
        print(f'Lichess sync failed: HTTP {exc.code}. Previous successful data retained.')
    except (OSError,ValueError,TypeError,KeyError,OverflowError):
        out.update(state='error',error='Connection or data format issue')
        print('Lichess sync failed: connection or data format issue. Previous successful data retained.')
    write(path,out)
    return out

if __name__=='__main__':
    path=pathlib.Path(__file__).resolve().parent/'web'/'data'/'lichess_stats.json'
    token=os.environ.get('LICHESS_PUZZLE_TOKEN','').strip()
    publish=os.environ.get('LICHESS_PUBLISH_ATTEMPTS','').lower()=='true'
    previous=read_json(path)
    try:
        age=(dt.datetime.now(dt.timezone.utc)-dt.datetime.fromisoformat(previous['last_attempt'])).total_seconds()
    except (KeyError,TypeError,ValueError): age=-1
    # Avoid repeated requests during scheduler retries for the other data sources.
    if (os.environ.get('GITHUB_EVENT_NAME')=='schedule' and token and 0<=age<50*60
            and previous.get('publication')==('attempts' if publish else 'aggregate')):
        print('Lichess sync was attempted within the past 50 minutes; skipping redundant request.')
    else:
        sync(path,token,publish)
    # Other sync sources must still publish even if Lichess is unavailable.
