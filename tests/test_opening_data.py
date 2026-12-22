import json
import pathlib
import tempfile
import unittest
from opening_data import build, make_game, repertoire_label

class OpeningDataTests(unittest.TestCase):
    def test_family_detects_london_by_piece_moves(self):
        rows=[{'uci':'d2d4'},{'uci':'d7d5'},{'uci':'c1f4'}]
        self.assertEqual(repertoire_label({'color':'white'},rows),'London (early Bf4)')
        self.assertEqual(repertoire_label({'color':'black'},rows),'vs 1.d4 / ...d5')
    def test_archive_features(self):
        root=pathlib.Path(__file__).resolve().parents[1]/'web'/'data'
        index=json.loads((root/'index.json').read_text())
        self.assertGreater(len(index['games']),0)
        for g in index['games']:
            p=json.loads((root/'games'/(g['id']+'.json')).read_text())
            o=make_game(p)
            self.assertEqual(o['id'],g['id'])
            rows=p['moves'];sign=1 if g['color']=='white' else -1
            cp=next((r['eval_after']['cp'] for r in rows if r['number']==10 and r['side']=='black'),None)
            self.assertEqual(o['exit_cp'],None if cp is None else cp*sign)
            self.assertLessEqual(o['opening_major'],o['opening_moves'])
            for r in o['decisions']:
                src=rows[r['ply']-1]
                self.assertEqual(src['side'],g['color'])
                self.assertEqual(src['before_fen'],r['fen'])
                self.assertEqual(src['best'],r['best'])
                self.assertLessEqual(r['n'],15)
                if r['reply']:self.assertEqual(rows[r['ply']]['fen'],r['reply_fen'])
    def test_empty_archive(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(build(tmp, []), [])
            self.assertEqual(json.loads((pathlib.Path(tmp)/'openings.json').read_text()),{'version':1,'games':[]})

if __name__=='__main__':unittest.main()
