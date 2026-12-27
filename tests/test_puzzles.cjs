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
