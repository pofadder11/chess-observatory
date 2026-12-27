# Chess Observatory

Independent, post-game chess analytics for **ttauell**. This project is not affiliated with Chess.com. It uses public completed-game data only; never consult the engine for an ongoing game.

The archive is preloaded with **43 real rapid games** from the December 2026 PGN supplied by Hannes, analysed with **Stockfish 17.1 Lite WASM, 30,000 nodes per position**. The last two rapid games are included but can be excluded in the dashboard. The October archive contains no rapid games. No fabricated evaluations are used.

## Quick start (macOS / Linux)

Install Python 3.10+ and Node.js 20+ (22 recommended). In Terminal, enter this folder:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
npm ci --ignore-scripts
python evaluator.py serve --user ttauell --categories rapid
```

Open http://127.0.0.1:8765 in your browser. The dashboard remains private on your computer. Keep the terminal running while you want automatic updates; Ctrl+C stops the server.

The node dependency downloads the Stockfish package (~140 MB compressed), which is why the initial install may take a minute. The project uses its single-threaded Lite WASM engine, pinned to 17.1. Stockfish is GPL-licensed; its package is installed from npm and is not redistributed in this archive. You can use native Stockfish with `--engine "/path/to/stockfish"`, but compare matching analysis profiles when you change engine or node budget.

Windows PowerShell: replace the virtual environment activation with `.\.venv\Scripts\Activate.ps1` (if needed, run `.\.venv\Scripts\python.exe` directly). Everything else is the same.

### View immediately, no engine install

The initial archive and interface are already present: only Python is needed to serve the existing HTML and data using:

```bash
python3 -m http.server 8765 --bind 127.0.0.1 --directory web
```

Open http://127.0.0.1:8765. This viewer cannot automatically fetch or analyse new games. The companion self-contained HTML snapshot can also be opened directly in a browser without a web server.

### Sync behaviour

The full service fetches the current and previous calendar month's completed games through the documented public endpoint:

`https://api.chess.com/pub/player/ttauell/games/YYYY/MM`

It checks immediately on launch, then every 300 seconds. There is no documented PubAPI game-ended webhook. New results depend on Chess.com's archive update/cache timing; not guaranteed to appear immediately. Sync occurs from a local service or scheduled GitHub Actions, not by accessing a live game. On API failures, existing archived evaluations remain available and sync status reports the error. The build environment received a Chess.com HTTP challenge/403 when probing the public endpoint; live sync therefore needs confirmation from your own network. No scraping, authentication, or anti-bot workarounds are implemented.

Optional contact in User-Agent (recommended for API operation):

```bash
export CHESS_CONTACT="your-email@example.com"
python evaluator.py serve --user ttauell --interval 300
```

Set `--interval 900` for 15-minute checks, `--months 6` to backfill more months, `--categories rapid,blitz` to add blitz, and `--port 8766` to change the dashboard port. Avoid extremely frequent polling. Manual `Refresh → Start local sync` is available on the local full service. The dashboard automatically checks its data every 30 seconds.

### Import / sync manually

```bash
python evaluator.py import --pgn imports/ChessCom_ttauell_202612.pgn
python evaluator.py sync --user ttauell --months 2
python evaluator.py sync --user ttauell --months 12 --categories rapid
python evaluator.py serve --offline
```

Each completed game is keyed by its PGN game link (or an immutable PGN content hash if absent), and new archives are idempotent. To intentionally reanalyse, use `--force` with a one-off import or sync. Don't use force with the polling service. For higher-quality analysis, increase `--nodes` (e.g. 200000) and explicitly reanalyse old files; the dashboard separates profiles and does not mix different engine configurations by default. The default is a practical, relatively shallow fixed-node search; it may miss deeper tactics. Existing game data is not overwritten unless forced.

## Optional unattended GitHub setup

The supplied `.github/workflows/sync.yml` checks for new games hourly (at minutes 7, 22, 37 and 52 UTC, with a 50-minute gate to avoid repeated successful imports), analyses missing games, and commits the updated data. It can be triggered manually. This specific deployment uses the public repository `pofadder11/chess-observatory`. If adapting the project, choose the visibility you are comfortable with before uploading game data. Under Settings > Actions > General, allow workflow read/write permissions if necessary. Then open Actions > Refresh completed-game analyses > Run workflow. Set a repository variable `CHESS_CONTACT` if you want an identifiable API contact.

GitHub Free private repositories have an included monthly compute allowance, so monitor Actions usage. Public standard runners are free, but the repository and your analysis would then be public. The schedule is subject to Actions delays, API availability, and account limits; this is not a real-time webhook. A workflow that encounters API or engine errors commits the status and marks the run failed. The previous good analysis remains available.

**Hosted dashboard:** The existing public GitHub Pages deployment uses Settings > Pages > Source: GitHub Actions. Its workflow publishes the `web` directory after each analysis run. If adapting this project for private use, remove the publish job and serve the archive locally or choose a private hosting alternative.

## What the dashboard measures

**Progress page**
- Filter player, side, time-control category, exact clock, engine profile, sample size and exclude latest two games.
- Accuracy and rating history, rolling 10-game averages, serious error rate normalised to 40 moves.
- Opening/middlegame/endgame accuracy, recent 10 vs preceding 10.
- Game-specific error indicator frequency and improvement/regression deltas; sustained lead and later deterioration.
- Searchable archive and both game-level and move-level CSV exports.

**Game inspection page**
- FEN-derived board, move navigation, board flip, before/after position.
- Engine evaluation for every move, from your perspective. Click the graph or a move row. Charts cap extreme values at ±8 pawn units for legibility; exact evaluation and mate scores appear in the move detail.
- Actual and preferred move, engine principal variation and likely continuation, estimated per-move accuracy, expected-score loss, phase, clock and time spent when PGN clock data is present.
- Critical moments, accurate forcing moves and a training suggestion based on the most frequent heuristic indicator; click any to inspect the original position.
- Original game link.

### Interpretation and limitations

For Stockfish centipawns c from the **moving side's** perspective, the custom expected-score curve is E(c) = 100/(1+exp(-c/250)). Mate scores become ±10000 cp internally. Loss L = max(0, E(before) - E(after)); if the played move is the engine's preferred move, loss = 0. Estimated move accuracy = 100*exp(-L/35). Game accuracy = arithmetic mean of the player's move accuracies. These are original transparent metrics, not Chess.com's proprietary scores and not empirically calibrated win probabilities. A finite node budget can make neighboring evaluations disagree. ACPL uses engine centipawn loss capped at 1000 per move.

Move quality bands: Precise <1 pp loss, Sound 1–<5, Slip 5–<12, Major 12–<25, Critical ≥25. Error rates are per 40 own moves, not per game. A move can have multiple tags.
Heuristic tags:
- Material exposed: the engine's immediate continuation captures an enemy non-pawn.
- King under immediate pressure: the engine's immediate continuation checks the mover's king.
- Missed forcing opportunity: the preferred move was a check/capture while the actual move caused meaningful evaluation loss.
- Mate threat/missed mate: the search finds otherwise avoidable mate or a missed positive mate line.
- Pawn advance under pressure: a non-capturing pawn move caused meaningful loss.
- Low clock: tagged loss with less than 30 seconds remaining.
- Non-forcing positional error: significant loss without another explanatory positional/tactical tag.
- Accurate forcing/quiet move: an evaluation loss below 1 pp, split by actual check/capture.

These are evidence indicators, not a chess coach's verified explanation. A tag can represent an intermediate capture rather than a net loss. The engine cannot infer motivation or thoughts. The recent/prior comparison is descriptive and not a hypothesis test; rating, opponent strength, controls, and styles change. Phase assignment is a simple move/material heuristic. A sustained lead is +1.5 or more after two consecutive own moves; lead lost means a later own-move evaluation was below zero. Rating shown is the archived pre-game rating, not a live profile rating. All date displays are converted from recorded UTC to the browser's operating timezone.

## Project structure

- `evaluator.py` — API/PGN ingestion, legal replay, UCI engine, metrics, idempotent JSON storage, CSV.
- `server.py` — local HTTP dashboard + background poller.
- `web/index.html`, `web/style.css`, `web/app.js` — original responsive analytics interface, no external UI dependencies.
- `web/data/index.json`, `web/data/games/*.json`, `web/data/games.csv`, `web/data/moves.csv` — persistent portable archive and export.
- `imports/` — user-supplied PGNs.
- `.github/workflows/sync.yml` — optional unattended updater.
- `tests/` — verification scripts.

To erase the analysis, back up then remove web/data/games and run `python evaluator.py index`. Keep your archive folder private. No cloud, paid subscription, account password, or Google API key is required for the local version. If you want to analyse the data in Google Sheets, import the CSV; Sheets is not the computation engine.

## Tests

```bash
python -m unittest discover -s tests
node --check web/app.js
```

### Openings and on-demand refresh

The Openings tab groups completed games by side and early moves, not only ECO labels. Compare opening accuracy, score rate, capped engine evaluation after Black's tenth move, opening major errors, and early middlegame accuracy (moves 11–15). Recent change compares the five newest games with the preceding five within an opening family, requiring at least three in each window; use matching engine profiles and be cautious with small samples. Opening decisions are derived from existing analysis in `web/data/openings.json` every time the index is rebuilt (no additional engine analysis). The training queue prioritises decisions with repeated slips and high expected-score loss. Challenges replay actual recorded opponent replies; engine suggestions aren't automatically an exhaustive list of good moves. First practice attempts are saved in local browser storage, not in GitHub.

On GitHub Pages, the **Refresh** menu shows the last sync, warns after 90 minutes without success, and provides **Run sync on GitHub** and **Reload published data**. The former opens GitHub Actions: choose **Run workflow → Run workflow** with `main` selected, then reload the dashboard after the run's publish job succeeds. A public static site cannot securely start an authenticated GitHub workflow by itself, and no access token is embedded. The cron schedule offers four slots per hour (minutes 7, 22, 37, 52). A gate avoids installing dependencies, querying Chess.com, or publishing when both game and puzzle summary syncs were successful less than 50 minutes ago. GitHub can delay or drop schedules, so this is an hourly target, not a guarantee; a manual run is always available. A locally served dashboard also offers **Start local sync**.


### Puzzle performance

The **Puzzles** page automatically retrieves the documented public Chess.com `/pub/player/{username}/stats` summary via `puzzle_stats.py`. It contains rating extremes and Puzzle Rush best, not the current puzzle rating or individual attempt history. No undocumented endpoints, authentication cookies or private data are used.

For pass/fail analysis, users can log or import their own completed attempts in CSV/TSV or JSON format. Date and explicit result are required; optional fields include puzzle ID, difficulty, themes, time and target seconds, rating after, and mode. Multiple themes are separated by semicolons. JSON backup and restore preserve attempt IDs. Attempt records are stored only in the user's browser (not in the public GitHub repository). Export backups periodically, especially before clearing browser storage. Because date-only rows lack exact attempt times, same-day chronology is approximate. Theme and timing results are descriptive, and small samples are labelled. The public summary refreshes on the existing workflow. Private attempts can be imported by a user-triggered local browser capture (below); they are not collected by GitHub Actions.

**Local puzzle-history capture (desktop and mobile).** In the hosted Puzzles page, use Copy capture bookmark. Save it as a bookmark URL (on desktop drag the bookmark link to the bookmarks bar; on iOS Safari create a bookmark, then edit its address). Sign in directly to Chess.com, navigate to Stats → Puzzles → Recent Puzzles, and run the bookmark on that page. Review rows, correct any uncertain outcomes or optional fields, and choose Open Observatory & review. The batch is transferred in a URL fragment, immediately cleared from the address, then staged for explicit Save selected attempts. Alternatively Copy JSON and paste locally into the Puzzles import box; captured JSON is also staged before saving. On iOS the optional Shortcuts setup copies a standalone Run JavaScript on Web Page script to use from Safari’s share sheet, followed by Copy to Clipboard; it skips ambiguous outcomes for review on import.

The bookmarklet and Shortcut run entirely on the currently displayed Chess.com statistics page. They do not read cookies/passwords, call hidden APIs, download puzzle content, send background requests or write to Chess.com. Only the selected rows’ outcome, visible puzzle ID, difficulty, times, date, tags and related optional fields are transferred. The link handoff is not suitable if the browser syncs URL history and that is a concern: use Copy JSON instead. The archive is per-browser and device; export backups and import them on other devices as needed. The current Chess.com history is bounded to its recent attempts; capture after sessions regularly. Unknown play dates use the explicitly labelled capture time, not an invented attempt time. Stable IDs are derived from visible row fields; repeated identical undated attempts can be indistinguishable and may collapse across captures. Mobile bookmarklet restrictions, changes to Chess.com markup, and absent visible tags may require adjustment; unsupported layouts return a no-rows message rather than inventing results. The browser parser is validated with representative fixtures, not an authenticated live account.

**Lichess puzzle history (mobile and desktop).** In Puzzles, open Create read-only token, sign into Lichess, name the personal token, and check only Read puzzle activity (`puzzle:read`). Paste the token into Import from Lichess and click Import Lichess puzzles. The browser verifies the token's account is slanqui, then requests the newest 1,000 activity records directly from the official `/api/puzzle/activity` API as NDJSON. The field is cleared and the token is not retained. Refresh manually using the same token and export private backups regularly. Deduplication uses the activity timestamp and Lichess puzzle ID. Imported IDs, outcomes, themes, ratings, positions and solution lines remain in browser storage; replay links open Lichess. The API supplies no attempt time, target time, failed move index, or mode in this export, so those fields remain unknown. The platform filter deliberately prevents directly mixing rating scales. The full authenticated request requires the user's token; unit tests cover the documented response shape. On HTTP 429 wait at least one minute before retrying.

Chess.com screenshot imports may additionally include `moves_correct`, `moves_total`, `rating_delta`, `source`, and `source_order` (larger is newer for same-day records). In Calculation length & first-move misses, the first-error percentage only uses failed records with explicit progress; missing progress is never counted as zero. 


### Automatic Lichess puzzle retrieval (GitHub Actions)

For account `slanqui`, generate a personal access token at https://lichess.org/account/oauth/token/create with **Read puzzle activity** (`puzzle:read`) only. Do not use your account password. In the repository's Settings → Secrets and variables → Actions, add a **repository secret** named `LICHESS_PUZZLE_TOKEN` with the token as its value. Never put a credential into a file, variable, issue, or chat. The existing hourly-target sync includes `lichess_stats.py`; the manual workflow dispatch also runs it.

The account owner has explicitly authorized public publication of individual Lichess puzzle records. The workflow writes normalized records (timestamp, puzzle ID, rating, result, theme tags and solution length), their deduplicated archive (up to 5,000; pulls latest 1,000 per run), and aggregate stats to `web/data/lichess_stats.json`. Tokens, raw profiles and error bodies are never committed. The user may disable individual publication by setting the repository **variable** `LICHESS_PUBLISH_ATTEMPTS` to `false`; already published git history will remain public. Unconfigured or failed syncs show a status instead of invented data. Manual local imports are separate, only stored in the browser, and merged by stable attempt ID for display.

The Puzzles page includes links to suggested Lichess theme drills. A descriptive difficulty-matched gap compares results for a tactical theme with other puzzles in the same 200-point rating bands, requiring at least five other puzzles in each included band and five matched theme attempts; tags overlap and this is not a causal or statistically validated diagnosis. The full authenticated API call cannot be tested until the repository secret is installed.

### Training workspace

The Training tab builds a 30-minute daily practice routine from the published Lichess history and latest completed rapid games. It uses the latest active 30-day puzzle window (relative to the most recent attempt, displayed explicitly), gives same-band theme comparisons, prioritises recent failed puzzle replays with self-assessed 1/3/7/14-day intervals, and recommends fresh theme drills on Lichess. The board shows blind middlegame positions drawn from completed games only; reveal the recorded move and engine line after choosing candidates. The checklist and replay ratings remain in local browser storage. The automatic puzzle attempts remain governed by the existing publication setting; no additional credential or service is required. Game stats use up to 20 recent rapid games matching the latest engine profile. The training suggestions are provisional, not guaranteed improvements, and no assistant/engine should be used during a live game.
