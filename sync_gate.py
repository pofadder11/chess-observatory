"""Extra scheduled triggers are retries, not permission to poll continuously."""
import datetime as dt
import json
import pathlib
import os

def due(index, puzzles, now, minimum_minutes=50):
    for source, status in ((index.get('sync') or {},'ok'), (puzzles,'ok')):
        if source.get('state') != status: return True
        try:
            last=dt.datetime.fromisoformat(source['last_success'].replace('Z','+00:00'))
            age=(now-last).total_seconds()/60
            if age<0 or age>=minimum_minutes: return True
        except (ValueError,TypeError,KeyError): return True
    return False

def read(path):
    try: return json.loads(path.read_text())
    except (OSError,ValueError): return {}

if __name__=='__main__':
    root=pathlib.Path(__file__).resolve().parent/'web'/'data'
    scheduled=os.environ.get('GITHUB_EVENT_NAME')=='schedule'
    needed=not scheduled or due(read(root/'index.json'),read(root/'puzzle_stats.json'),dt.datetime.now(dt.timezone.utc))
    with open(os.environ['GITHUB_OUTPUT'],'a') as f: f.write('should_sync='+str(needed).lower()+'\n')
    print('Import due' if needed else 'Recent successful sync; waiting until the next hourly window.')
