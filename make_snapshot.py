"""Export an offline, self-contained HTML snapshot from the current analysis."""
import json,pathlib,sys
root=pathlib.Path(__file__).resolve().parent
web=root/'web'
out=pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else root/'Chess_Observatory.html'
data={'data/index.json':json.loads((web/'data/index.json').read_text())}
for f in (web/'data/games').glob('*.json'):
    data['data/games/'+f.name]=json.loads(f.read_text())
for f in ['games.csv','moves.csv']:
    data['data/'+f]=(web/'data'/f).read_text()
payload=json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('</','<\\/')
bootstrap="""<script>const SNAPSHOT=JSON.parse(document.getElementById('snapshot-data').textContent);const originalFetch=window.fetch.bind(window);window.fetch=async (url,opt)=>{if(typeof url==='string' && Object.prototype.hasOwnProperty.call(SNAPSHOT,url))return new Response(JSON.stringify(SNAPSHOT[url]),{headers:{'Content-Type':'application/json'}});if(typeof url==='string'&&url.startsWith('/api/'))return new Response('',{status:404});return originalFetch(url,opt)};for(const [id,name] of [['game-csv','games.csv'],['move-csv','moves.csv']]){const a=document.getElementById(id);a.href=URL.createObjectURL(new Blob([SNAPSHOT['data/'+name]],{type:'text/csv'}));a.download=name;}document.getElementById('sync-now').textContent='Snapshot';document.getElementById('sync-now').disabled=true;document.getElementById('sync-now').title='Offline snapshot; install the full project for automatic sync.';</script>"""
html=(web/'index.html').read_text().replace('<link rel="stylesheet" href="style.css">','<style>'+(web/'style.css').read_text()+'</style>').replace('<script src="app.js"></script>','<script type="application/json" id="snapshot-data">'+payload+'</script>'+bootstrap+'<script>'+(web/'app.js').read_text().replace('</script','<\\/script')+'</script>')
out.write_text(html,encoding='utf-8')
print(out,out.stat().st_size)
