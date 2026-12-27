import datetime as dt
import unittest
from puzzle_stats import extract
from sync_gate import due
class Tests(unittest.TestCase):
    def test_extract_only_public_stats(self):
        source={'tactics':{'highest':{'rating':1860,'date':100},'lowest':{'rating':1574,'date':200}},'puzzle_rush':{'best':{'score':27,'total_attempts':30}},'email':'not exported'}
        self.assertEqual(extract(source),{'highest':{'rating':1860,'date':100},'lowest':{'rating':1574,'date':200},'rush_best':{'score':27,'total_attempts':30}})
        self.assertEqual(extract({}),{'highest':None,'lowest':None,'rush_best':None})
    def test_gate(self):
        now=dt.datetime(2026,12,27,12,tzinfo=dt.timezone.utc)
        good={'state':'ok','last_success':(now-dt.timedelta(minutes=10)).isoformat()}
        old={'state':'ok','last_success':(now-dt.timedelta(minutes=51)).isoformat()}
        self.assertFalse(due({'sync':good},good,now))
        self.assertTrue(due({'sync':old},good,now))
        self.assertTrue(due({'sync':good},{},now))
        self.assertTrue(due({'sync':good},{**good,'state':'error'},now))
if __name__=='__main__':unittest.main()
