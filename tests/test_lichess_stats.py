import datetime as dt
import json
import pathlib
import tempfile
import unittest
import urllib.error
from unittest.mock import patch
from lichess_stats import normalize, dedup, summarize, sync, fetch, USER, request

def raw(i=0,win=False,rating=1500,themes=None):
    return {'date':1798400000000+i*1000,'win':win,'puzzle':{'id':f'X{i:04d}','rating':rating,'solution':['a1a2','a3a4','a2a3'],'themes':themes or ['fork','middlegame'],'fen':'example'},'email':'must not export'}

class Tests(unittest.TestCase):
    def test_normalize_uses_minimal_fields(self):
        result=normalize(raw(2))
        self.assertEqual(result['attempt_id'],'lichess:1798400002000:X0002')
        self.assertEqual(result['moves_total'],2)
        self.assertEqual(result['result'],'fail')
        self.assertNotIn('email',result);self.assertNotIn('fen',result);self.assertNotIn('solution',result)
        self.assertRaises(ValueError,normalize,{**raw(),'win':'false'})
    def test_dedup_and_difficulty_matching(self):
        rows=dedup([normalize(raw(i,False,1500,['fork','middlegame'])) for i in range(6)]+
                   [normalize(raw(i,True,1500,['pin'])) for i in range(6,12)]+
                   [normalize(raw(0))])
        self.assertEqual(len(rows),12)
        self.assertEqual(rows[0]['puzzle_id'],'X0011')
        result=summarize(rows)
        self.assertEqual(result['attempts'],12)
        self.assertEqual(result['passed'],6)
        fork=next(t for t in result['themes'] if t['theme']=='fork')
        self.assertEqual(fork['gap_pp'],-100)
        self.assertEqual(fork['matched_n'],6)
        self.assertNotIn('middlegame',[t['theme'] for t in result['themes']])
    def test_sync_modes_and_failure(self):
        with tempfile.TemporaryDirectory() as folder:
            path=pathlib.Path(folder)/'stats.json'
            secret='dummy-token-for-test'
            a=normalize(raw(1));b=normalize(raw(2,True))
            absent=sync(path,'',True)
            self.assertEqual(absent['state'],'unconfigured')
            self.assertNotIn('attempts',absent)
            got=sync(path,secret,True,lambda token:[a])
            self.assertEqual(got['attempts'],[a])
            got=sync(path,secret,True,lambda token:[a,b])
            self.assertEqual(len(got['attempts']),2)
            self.assertEqual(got['summary']['passed'],1)
            def fail(_): raise urllib.error.HTTPError('http://ignored',429,secret,None,None)
            got=sync(path,secret,True,fail)
            self.assertEqual(got['state'],'error')
            self.assertEqual(got['error'],'HTTP 429')
            self.assertEqual(len(got['attempts']),2)
            no_rows=sync(path,secret,False,lambda token:[b])
            self.assertNotIn('attempts',no_rows); self.assertEqual(no_rows['summary']['attempts'],1)
            txt=path.read_text(); self.assertNotIn(secret,txt); self.assertNotIn(b['puzzle_id'],txt)
    def test_account_check_before_fetch(self):
        import io
        with patch('lichess_stats.request',side_effect=[io.BytesIO(json.dumps({'id':'wrong'}).encode())]) as call:
            with self.assertRaises(ValueError):fetch('dummy')
            self.assertEqual(call.call_count,1)
        with patch('lichess_stats.request',side_effect=[io.BytesIO(json.dumps({'id':USER}).encode()),io.BytesIO((json.dumps(raw(1))+'\n'+json.dumps(raw(2,True))+'\n').encode())]):
            self.assertEqual(len(fetch('dummy')),2)
if __name__=='__main__':unittest.main()
