const {test}=require('node:test');
const assert=require('node:assert/strict');
const {puzzleRecord,parsePuzzleRows,puzzleRate,puzzleMed,puzzleThemeGroups,puzzleSeconds,puzzleOutcome}=require('../web/puzzles.js');
test('CSV and TSV explicit outcomes; quoted themes; optional fields',()=>{
 const rows=parsePuzzleRows('date,puzzle_id,result,difficulty,themes,time_seconds,target_seconds,rating_after,mode\n2026-12-26,100,passed,1700,"pin; fork",20,30,1735,rated\n2026-12-27,101,failed,1800,fork,50,35,,rated');
 const items=rows.map(puzzleRecord);
 assert.equal(items[0].result,'pass');assert.deepEqual(items[0].themes,['pin','fork']);assert.equal(items[1].rating_after,null);
 assert.equal(puzzleRate(items),50);assert.equal(puzzleMed(items.map(r=>r.difficulty)),1750);
 assert.equal(puzzleThemeGroups(items)[0][0],'fork');
 assert.equal(puzzleRecord(parsePuzzleRows('Date\tID\tOutcome\tRating\tMy Time\tTarget Time\n2026-12-26\t123\t✓\t1650\t1:15\t0:40')[0]).time_seconds,75);
});
test('JSON backup round trip and dedup identity',()=>{
 const rec=puzzleRecord({date:'2026-12-26',puzzle_id:'1',result:'fail',themes:['Pin','PIN'],time_seconds:35});
 const rebuilt=puzzleRecord(parsePuzzleRows(JSON.stringify({attempts:[rec]}))[0]);
 assert.deepEqual(rebuilt,rec);assert.equal(rebuilt.themes.length,1);
});
test('reject bad records, ambiguous date and non-explicit outcomes',()=>{
 assert.throws(()=>puzzleRecord({date:'2026-12-25',result:'+5'}));
 assert.throws(()=>puzzleRecord({date:'2026-02-31',result:'pass'}));
 assert.throws(()=>puzzleRecord({date:'12/10/26',result:'fail'}));
 assert.throws(()=>puzzleRecord({date:'2026-12-25',result:'pass',puzzle_id:'javascript:alert(1)'}));
 assert.throws(()=>puzzleSeconds('1:90','Time'));
 assert.throws(()=>parsePuzzleRows('Date,Rating\n2026-12-25,1700'));
 assert.equal(puzzleOutcome('❌'),'fail');
});
test('screenshot progress, source order, and legacy platform',()=>{
 const {puzzleProgress,puzzleSort}=require('../web/puzzles.js');
 const base={date:'2026-12-18',provider:'chess.com',source:'screenshot',difficulty:1500,moves_total:3};
 const a=puzzleRecord({...base,result:'fail',moves_correct:0,rating_delta:-13,source_order:2,attempt_id:'a'});
 const b=puzzleRecord({...base,result:'fail',moves_correct:1,source_order:1,attempt_id:'b'});
 assert.equal(a.rating_delta,-13);assert.equal(a.provider,'chess.com');
 assert.deepEqual(puzzleSort([b,a]).map(r=>r.attempt_id),['a','b']);
 assert.equal(puzzleProgress([a,b]).first,1);assert.equal(puzzleProgress([a,b]).failed.length,2);
 assert.deepEqual(puzzleRecord(a),a);
 assert.throws(()=>puzzleRecord({...base,result:'pass',moves_correct:4}));
 assert.equal(puzzleRecord({date:'2026-12-18',result:'pass'}).provider,'chess.com');
});
test('Lichess API records preserve theme, solution and timestamp without invented time or progress',()=>{
 const {lichessActivityRows,puzzleLink,puzzleProgress}=require('../web/puzzles.js');
 const raw={date:1796166880580,win:false,puzzle:{id:'1XuvU',rating:2187,solution:['e3h3','c4d3','h3d3'],themes:['middlegame','short','crushing'],fen:'r4r2/1pp2p1k/p2p3p/b2n1P2/2qP2Q1/2P1R3/2R4K w - - 1 1',lastMove:'f4d5'}};
 const [r]=lichessActivityRows(JSON.stringify(raw)+'\n');
 assert.equal(r.provider,'lichess');assert.equal(r.result,'fail');assert.equal(r.moves_total,2);assert.equal(r.moves_correct,null);
 assert.equal(r.time_seconds,null);assert.equal(r.mode,'unknown');assert.deepEqual(r.themes,raw.puzzle.themes);
 assert.equal(puzzleLink(r.puzzle_id,r.provider),'https://lichess.org/training/1XuvU');
 assert.equal(puzzleProgress([r]).failed.length,0);
 assert.equal(r.attempt_id,'lichess:1796166880580:1XuvU');
 assert.deepEqual(puzzleRecord(r),r);
 assert.throws(()=>lichessActivityRows(JSON.stringify({...raw,win:'false'})));
});
test('synced attempt deduplicates against private imports without modifying either',()=>{
 const {mergedPuzzleAttempts}=require('../web/puzzles.js');
 const pub=[{attempt_id:'lichess:a',provider:'lichess',difficulty:1500}];
 const local=[{attempt_id:'lichess:a',provider:'lichess',difficulty:1500,fen:'local record'},{attempt_id:'chesscom:a',provider:'chess.com'}];
 const merged=mergedPuzzleAttempts(local,pub);
 assert.equal(merged.length,2);assert.equal(merged[0].fen,'local record');
 assert.equal(pub[0].fen,undefined);assert.equal(local.length,2);
});
