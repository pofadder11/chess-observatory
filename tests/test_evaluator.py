import io, json, pathlib, unittest
from unittest.mock import patch
import chess, chess.pgn
import evaluator as e
class EvaluatorTests(unittest.TestCase):
    def test_scoring(self):
        self.assertEqual(e.expected(0),50)
        self.assertEqual(e.estimated_accuracy(0),100)
        self.assertLess(e.estimated_accuracy(25),e.estimated_accuracy(5))
        self.assertEqual(e.classification(25),'Critical')
        self.assertEqual(e.classification(0),'Precise')
    def test_game_format(self):
        self.assertEqual(e.tc_category('600+5'),'rapid')
        self.assertEqual(e.tc_category('180'),'blitz')
        self.assertEqual(e.tc_category('1/259200'),'daily')
    def test_seed_archive(self):
        idx=e.read(e.DATA/'index.json')
        self.assertGreaterEqual(len(idx['games']),43)
        self.assertEqual(len(set(g['id'] for g in idx['games'])),len(idx['games']))
        for g in idx['games']:
            data=e.read(e.GAMES/(g['id']+'.json'))
            board=chess.Board(data['initial_fen'])
            for row in data['moves']:
                self.assertEqual(board.fen(),row['before_fen'])
                self.assertEqual(board.san(chess.Move.from_uci(row['uci'])),row['san'])
                self.assertIn(chess.Move.from_uci(row['best_uci']),board.legal_moves)
                board.push_uci(row['uci'])
                self.assertEqual(board.fen(),row['fen'])
                self.assertTrue(0<=row['accuracy']<=100)
            self.assertEqual(len(data['moves']),g['plies'])
            self.assertTrue(0<=g['accuracy']<=100)
    def test_api_only_completed_standard_games(self):
        pgn=(e.ROOT/'imports'/'ChessCom_ttauell_202612.pgn').read_text()
        game=next(e.iter_pgn(pgn))
        pgn=str(game)
        body=json.dumps({'games':[
            {'rules':'chess','pgn':pgn,'end_time':123,'time_class':'rapid'},
            {'rules':'chess','pgn':pgn,'time_class':'rapid'},
            {'rules':'chess960','pgn':pgn,'end_time':123,'time_class':'rapid'}]}).encode()
        with patch('urllib.request.urlopen',return_value=io.BytesIO(body)):
            rows=list(e.api_games('ttauell',1,''))
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0][1],'rapid')
    def test_ids(self):
        text=(e.ROOT/'imports'/'ChessCom_ttauell_202612.pgn').read_text()
        game=next(e.iter_pgn(text))
        self.assertEqual(e.game_id(game),e.game_id(game))
        self.assertEqual(e.meta(game,'ttauell')['category'],'rapid')
if __name__=='__main__':unittest.main()
