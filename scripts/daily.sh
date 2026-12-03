#!/bin/zsh
# The daily Decomp Buddy run - the parts a script can do. docs/DAILY.md is the whole run: it says what Claude does
# between these steps (sorting new repos, checking play picks for bait, writing install steps and AI labels).
#   scripts/daily.sh find      search every source for new repos -> sorter batches in ~/.decomp-buddy-triage/jobs
#   scripts/daily.sh steps     import the sorted batches, rebuild the catalog, prepare install-step jobs
#                              (new games + games whose new release changed shape) -> ~/.decomp-buddy-ccplans/batches/daily-*
#   scripts/daily.sh gates     import the install steps; follow new releases; malware-scan; follow again; AI-label prep
#   scripts/daily.sh publish   import AI labels, rebuild the catalog, deploy both sites, IndexNow, commit + push
#   scripts/daily.sh ping      every 10 minutes (launchd): follow + scan + publish just the games developers pinged
#   scripts/daily.sh lock      start of a run: refuses (exit 3) while another run holds the lock; unlock at the end
# Each step stops at the first failure; publish never runs on a half-done day (it checks the earlier steps' marks).
set -euo pipefail
cd "$(dirname "$0")/.."
SITE=~/Documents/GitHub/TanookiStudios-Site
WEB=~/Documents/GitHub/DecompBuddy-Site
DAY=$(date +%F)
LOG=~/.decomp-buddy-scan/daily-$DAY.txt
mkdir -p ~/.decomp-buddy-scan
# The Tanooki Studios account token: pushes, and the gh command (it reads GH_TOKEN first), e.g. triage's notes to authors.
export GH_TOKEN=$(gh auth token -u TanookiStudios)
# Reading GitHub (follow, scan, stars...) uses the hourly run's own GitHub App when it's set up (scripts/gh-app-token.mjs,
# its own 5,000 an hour), else the account token as before. GitLab is signed in with a read-only token when there is one.
APP_TOKEN=$(node scripts/gh-app-token.mjs 2>>"$LOG" || true)
export GITHUB_TOKEN=${APP_TOKEN:-$GH_TOKEN}
[[ -s ~/.decomp-buddy-scan/gitlab-token ]] && export GITLAB_TOKEN=$(tr -d '[:space:]' < ~/.decomp-buddy-scan/gitlab-token)
say() { echo "$*" | tee -a "$LOG"; }
mark() { touch ~/.decomp-buddy-scan/daily-$DAY.$1; }
need() { [[ -f ~/.decomp-buddy-scan/daily-$DAY.$1 ]] || { say "✗ run '$1' first today"; exit 1; }; }

# Rebuild the catalog, deploy both sites, check the live copies, commit and push (publish, and ping for single games).
ship() {
  node scripts/build-catalog.mjs --site "$SITE" 2>&1 | grep -E "^(catalog|renames|waiting.json|steamgriddb|✗ steamgriddb)" | tee -a "$LOG"
  node scripts/newgames-check.mjs --site "$SITE" 2>&1 | tee -a "$LOG"
  npm --prefix "$SITE" run deploy 2>&1 | grep -E "Deployment complete|✘|ERROR" | tee -a "$LOG"
  npm --prefix "$WEB" run deploy 2>&1 | grep -E "^built|Deployment complete|✘|ERROR" | tee -a "$LOG"
  python3 ~/Documents/Tanooki-Business/tools/indexnow.py decompbuddy.com 2>&1 | tail -1 | tee -a "$LOG"
  # Live check: the catalog the app reads must be the one just built.
  want=$(python3 -c "import json;print(json.load(open('$SITE/public/decomp-buddy/catalog.json'))['count'])")
  got=$(curl -fsS https://tanookistudios.com/decomp-buddy/catalog.json | python3 -c "import json,sys;print(json.load(sys.stdin)['count'])")
  [[ "$want" == "$got" ]] || { say "✗ live catalog has $got games, built $want"; exit 1; }
  say "live catalog: $got games"
  # The app's own copy (app-catalog.json): same build, or every app shows yesterday's list.
  want=$(python3 -c "import json;d=json.load(open('$SITE/public/decomp-buddy/app-catalog.json'));print(d['generatedAt'],len(d['games']))")
  got=$(curl -fsS "https://tanookistudios.com/decomp-buddy/app-catalog.json?t=$(date +%s)" | python3 -c "import json,sys;d=json.load(sys.stdin);print(d['generatedAt'],len(d['games']))")
  [[ "$want" == "$got" ]] || { say "✗ live app catalog is '$got', built '$want'"; exit 1; }
  say "live app catalog: ${got#* } games"
  # Emails people who submitted a game that's now live or can't be listed (each once; the address is then deleted).
  curl -fsS -X POST https://tanookistudios.com/api/decomp-notify | tee -a "$LOG"; echo >> "$LOG"
  # Stuck games (Maddie hears once about each), developers' "New Release" notices, and the Weekly Email (each address at
  # most once in 6.5 days, so calling it every run is safe).
  for ep in decomp-stuck-alert decomp-release-notify decomp-weekly-send; do curl -fsS -X POST "https://tanookistudios.com/api/$ep" | tee -a "$LOG"; echo >> "$LOG"; done
  # Only Decomp Buddy's files: the studio site can hold other projects' unfinished work.
  git -C "$SITE" add public/decomp-buddy; git -C "$WEB" add -A
  for r in "$SITE" "$WEB"; do git -C "$r" diff --cached --quiet || git -C "$r" commit -qm "Daily Decomp Buddy update $DAY

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; done
  # Everything lives on the Tanooki Studios account; push as it, whichever gh account is active.
  for r in "$SITE" "$WEB"; do git -C "$r" -c credential.helper= -c "credential.helper=!GH_TOKEN=$GH_TOKEN gh auth git-credential" push -q 2>&1 | tail -1 || say "push failed: $r"; done
}

# A step refreshes the lock it runs under, so `lock` can tell a live run from a dead one.
[[ "${1:-}" == (find|steps|gates|publish) && -f ~/.decomp-buddy-scan/run.lock ]] && touch ~/.decomp-buddy-scan/run.lock
case "${1:-}" in
  find)
    say "== $DAY find"
    node scripts/triage.mjs prep --scan 2>&1 | grep -E "^(queue|prep|reddit|bluesky|github|recomphaven|unbaked|awesome|recomp.fyi|player suggestions|admin actions|admin queue)" | tee -a "$LOG"
    ls ~/.decomp-buddy-triage/jobs/*.md 2>/dev/null | sed 's#.*/##;s#\.md$##' | tr '\n' ' ' | sed 's/^/batches: /' | tee -a "$LOG"; echo | tee -a "$LOG"
    mark find ;;
  steps)
    need find; say "== $DAY steps"
    node scripts/triage.mjs import --site "$SITE" 2>&1 | grep -E "^import" | tee -a "$LOG"
    # Our own copy of every download and its source code (scripts/mirror.mjs): new files this hour, then mark what we hold.
    node scripts/mirror.mjs --site "$SITE" --limit-gb 30 2>&1 | grep -E "^mirror|^failures" | tee -a "$LOG"
    # Source zips: 40 a run; big ones the Worker can't take are saved by .github/workflows/mirror-source.yml instead.
    node scripts/mirror.mjs --site "$SITE" --source --max 40 2>&1 | grep -E "^mirror|^failures" | tee -a "$LOG"
    node scripts/mirror.mjs --site "$SITE" --apply 2>&1 | grep -E "^mirror" | tee -a "$LOG"
    node scripts/build-catalog.mjs --site "$SITE" 2>&1 | grep -E "^(catalog|renames|waiting.json|steamgriddb|✗ steamgriddb)" | tee -a "$LOG"
    touch ~/.decomp-buddy-scan/follow-replan.txt
    node scripts/ccplans.mjs prep --site "$SITE" --replan ~/.decomp-buddy-scan/follow-replan.txt 2>&1 | grep -E "^prep" | tee -a "$LOG"
    # New jobs (the ones without an answer yet) into batches of 10 for the plan agents.
    J=~/.decomp-buddy-ccplans; find $J/batches -name "daily-*" -delete
    python3 - "$J" <<'PY'
import json, os, sys
J = sys.argv[1]; m = json.load(open(os.path.join(J, "manifest.json")))
ids = [w["id"] for w in m if not os.path.exists(os.path.join(J, "out", w["id"] + ".json"))]
for n in range(0, len(ids), 10): open(os.path.join(J, "batches", f"daily-{n // 10:02d}.txt"), "w").write("\n".join(ids[n:n + 10]) + "\n")
print(f"plan jobs: {len(ids)} in {(len(ids) + 9) // 10} batch(es)")
PY
    mark steps ;;
  gates)
    need steps; say "== $DAY gates"
    node scripts/ccplans.mjs import --site "$SITE" 2>&1 | grep -E "^import" | tee -a "$LOG"
    node scripts/trust.mjs --site "$SITE" 2>&1 | grep -E "^trust" | tee -a "$LOG"
    node scripts/credits.mjs --site "$SITE" 2>&1 | grep -E "^credits" | tee -a "$LOG"
    node scripts/follow.mjs --site "$SITE" 2>&1 | grep -E "^(follow|gone)" | tee -a "$LOG"
    node scripts/scan.mjs --site "$SITE" 2>&1 | grep -E "^(scan|another scan|FLAGGED|  FLAGGED|[0-9]+ published)" | tee -a "$LOG"
    node scripts/follow.mjs --site "$SITE" 2>&1 | grep -E "^(follow|gone)" | tee -a "$LOG"
    node scripts/ailabel.mjs prep --site "$SITE" 2>&1 | grep -E "^ailabel" | tee -a "$LOG"
    node scripts/features.mjs prep --site "$SITE" 2>&1 | grep -E "^features" | tee -a "$LOG"
    node scripts/genres.mjs prep --site "$SITE" 2>&1 | grep -E "^genres" | tee -a "$LOG"
    # How It Runs: plain computer details show by themselves; every note waits for the reader (docs/DAILY.md 6d).
    # A failure here must not hold new games back.
    node scripts/reports-screen.mjs prep --site "$SITE" 2>&1 | grep -E "^reports" | tee -a "$LOG" || say "✗ report screening failed (reports wait for the next run)"
    # Covers the strict matcher couldn't settle: wider searches, then batches for the cover-picking agent.
    # A failed cover search must not hold new games back: say so and go on.
    node scripts/boxart-picks.mjs widen --site "$SITE" 2>&1 | grep -E "^boxart" | tee -a "$LOG" || say "✗ box art search failed (covers wait for the next run)"
    node scripts/boxart-picks.mjs prep --site "$SITE" 2>&1 | grep -E "^boxart" | tee -a "$LOG"
    mark gates ;;
  publish)
    need gates; say "== $DAY publish"
    # Stars and download totals (Most GitHub Stars, Popular, the sitemap cut): once a day, about half an hour.
    # A failed run keeps yesterday's numbers.
    [[ -n $(find "$WEB/stars.json" -mmin -1200 2>/dev/null) ]] || (cd "$WEB" && GH_TOKEN=$GITHUB_TOKEN node stars.mjs 2>&1 | tail -1 | tee -a "$LOG") || say "✗ star run failed (yesterday's numbers stay)"
    # Renamed projects (renamed.json): once a day, so the catalog build can fold one listed under two names into one card.
    # A crash says so with its own last line (3 Dec: one died silently behind the grep and nothing was folded).
    if [[ -z $(find "$SITE/public/decomp-buddy/renamed.json" -mmin -1200 2>/dev/null) ]]; then
      R=$(node scripts/renames.mjs --site "$SITE" 2>&1) && say "$(print -r -- "$R" | grep -E '^renames' | tail -1)" || say "✗ rename check failed, yesterday's list stays: $(print -r -- "$R" | tail -1 | cut -c1-200)"
    fi
    node scripts/bestversion.mjs --site "$SITE" 2>&1 | grep -E "^(bestversion|  github)" | tee -a "$LOG"
    [[ -f ~/.decomp-buddy-ailabel/answers.json ]] && node scripts/ailabel.mjs import --site "$SITE" 2>&1 | grep -E "^ailabel" | tee -a "$LOG"
    [[ -f ~/.decomp-buddy-reports/answers.json ]] && { node scripts/reports-screen.mjs import --site "$SITE" 2>&1 | grep -E "^reports" | tee -a "$LOG" || say "✗ report answers not applied (they wait for the next run)"; }
    f=(~/.decomp-buddy-features/answers-*.json(N)); (( ${#f} )) && node scripts/features.mjs import --site "$SITE" 2>&1 | grep -E "^features" | tee -a "$LOG"
    # Genres for new games (agents answer ~/.decomp-buddy-genres/pending.json), then the regex-only passes: the README's
    # video + screenshots and Discord invite; once a day the developers' .decompbuddy.json claims and Coming Soon progress;
    # Decomp Of The Month's winner (does nothing until a month is over with 10+ votes).
    [[ -f ~/.decomp-buddy-genres/answers.json ]] && { node scripts/genres.mjs --from ~/.decomp-buddy-genres/answers.json --site "$SITE" 2>&1 | grep -E "^genres" | tee -a "$LOG"; mv ~/.decomp-buddy-genres/answers.json ~/.decomp-buddy-genres/answers-done-$(date +%s).json; }
    node scripts/features.mjs media --site "$SITE" 2>&1 | grep -E "^features" | tee -a "$LOG"
    node scripts/features.mjs discord --site "$SITE" 2>&1 | grep -E "^features" | tee -a "$LOG"
    if [[ -z $(find "$SITE/public/decomp-buddy/claims.json" -mmin -1200 2>/dev/null) ]]; then
      R=~/.decomp-buddy-scan/claim-reverts.json
      (cd "$SITE" && npx wrangler d1 execute tanooki-site --remote --json --command "SELECT repo, sha FROM decomp_claim_reverts" > $R 2>/dev/null) \
        && node scripts/claims.mjs --site "$SITE" --reverts $R 2>&1 | grep -E "^claims" | tee -a "$LOG" || say "✗ claims not refreshed (yesterday's stay)"
      node scripts/progress.mjs --site "$SITE" 2>&1 | grep -E "^progress" | tee -a "$LOG" || say "✗ progress bars not refreshed (yesterday's stay)"
    fi
    node scripts/winners.mjs --site "$SITE" 2>&1 | grep -E "^winners" | tee -a "$LOG"
    f=(~/.decomp-buddy-boxart/answers/*.json(N)); (( ${#f} )) && { node scripts/boxart-picks.mjs import 2>&1 | grep -E "^boxart" | tee -a "$LOG"; mkdir -p ~/.decomp-buddy-boxart/answers-done; mv $f ~/.decomp-buddy-boxart/answers-done/; }
    # Games named in GitHub's legal notices, for decompbuddy.com/taken-down.
    node scripts/takedowns.mjs --site "$SITE" 2>&1 | grep -E "^takedowns" | tee -a "$LOG" || say "✗ takedown list not refreshed (the last one stays)"
    # Fix My Listing fixes Maddie approved (checked against each README first), the Official Add-On List (every 6 hours:
    # downloads, checks and virus-scans each approved add-on), and the Stuck Alarm's list.
    node scripts/fixes.mjs --site "$SITE" 2>&1 | grep -E "^(fixes|  )" | tee -a "$LOG" || say "✗ listing fixes not applied (tried again next run)"
    [[ -n $(find "$SITE/public/decomp-buddy/addons.json" -mmin -360 2>/dev/null) ]] || node scripts/addonlist.mjs --site "$SITE" 2>&1 | grep -E "^(addonlist|  )" | tee -a "$LOG" || say "✗ add-on list not refreshed (the last one stays)"
    node scripts/stuck.mjs --site "$SITE" 2>&1 | grep -E "^stuck" | tee -a "$LOG"
    ship
    mark publish; say "✓ $DAY published" ;;
  ping)
    # Instant Listing (decompbuddy.com/developers): developers' release workflows ping the site (D1 decomp_pings); launchd
    # runs this every 10 minutes. Never alongside a run: if anything holds the lock it quietly waits for next time.
    # Otherwise it takes the lock (made atomically, so two can't both get it), runs follow + scan + follow for just
    # the pinged games, publishes, marks those pings done and unlocks.
    L=~/.decomp-buddy-scan/run.lock
    [[ -f $L ]] && exit 0
    since=$(date +%s)000
    repos=(${(f)"$(node scripts/pings.mjs pick --site "$SITE" 2>>"$LOG")"})
    (( ${#repos} )) || exit 0
    ( set -C; : > $L ) 2>/dev/null || exit 0
    trap 'rm -f $L' EXIT
    say "== $DAY ping $(date '+%-I:%M %p'): ${repos[*]}"
    for r in $repos; do
      node scripts/follow.mjs --site "$SITE" --only "$r" 2>&1 | grep -E "^(follow|gone)" | tee -a "$LOG" || true
      node scripts/scan.mjs --site "$SITE" --only "$r" 2>&1 | grep -E "^(scan|another scan|FLAGGED|  FLAGGED|[0-9]+ published)" | tee -a "$LOG" || true
      node scripts/follow.mjs --site "$SITE" --only "$r" 2>&1 | grep -E "^(follow|gone)" | tee -a "$LOG" || true
    done
    ship
    node scripts/pings.mjs done --site "$SITE" --since $since $repos 2>&1 | tee -a "$LOG"
    say "✓ ping published: ${repos[*]}" ;;
  yara)
    # Second Scanner backfill (Wave 5): YARA on 25 older clean files a night, read-only for players while shadow mode is on.
    # launchd runs it nightly; like ping, it never runs alongside anything holding the lock.
    L=~/.decomp-buddy-scan/run.lock
    [[ -f $L ]] && exit 0
    ( set -C; : > $L ) 2>/dev/null || exit 0
    trap 'rm -f $L' EXIT
    say "== $DAY yara backfill $(date '+%-I:%M %p')"
    node scripts/scan.mjs --site "$SITE" --yara-backfill 25 2>&1 | grep -iE "^(scan|yara)" | tee -a "$LOG" ;;
  lock)
    # The run is hourly and a full one takes 2-3 hours: one at a time. Every step touches the lock (top of this
    # file), so its age is how long ago a step last started. A dead run is one with no step started for 2 hours
    # and none of the run's programs alive - 18 Nov 2026: a run killed by a full disk blocked every run for 3.5
    # hours under the old flat 6-hour rule and nobody was told.
    L=~/.decomp-buddy-scan/run.lock
    if [[ -f $L ]]; then
      if [[ -n $(find $L -mmin -120) ]] || pgrep -f "scripts/(daily\.sh (find|steps|gates|publish|ping)|scan\.mjs|follow\.mjs|mirror\.mjs|triage\.mjs|credits\.mjs)|clamd|clamdscan|clamscan" >/dev/null; then
        echo "busy: another run started $(date -r $L '+%-I:%M %p')"; exit 3
      fi
      echo "TOOK OVER A DEAD RUN: its last step started $(date -r $L '+%-I:%M %p') and nothing of it is running. Tell Maddie (docs/DAILY.md, Final reply)."
    fi
    touch $L; echo "locked" ;;
  unlock) rm -f ~/.decomp-buddy-scan/run.lock; echo "unlocked" ;;
  *) echo "usage: scripts/daily.sh find|steps|gates|publish|ping|yara|lock|unlock"; exit 2 ;;
esac
