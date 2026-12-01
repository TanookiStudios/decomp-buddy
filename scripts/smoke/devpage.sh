#!/bin/zsh
# Game page developer bits + month vote + Coming Soon progress bar (scripts/smoke/devpage.js). Fabricated games only,
# throwaway profile, hidden window; headless means the vote never leaves this computer.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/devpage; rm -rf $W; mkdir -p $W/fx/lib $W/fx/xfer $W/profile
cat > $W/profile/settings.json <<JSON
{"installDir":"$W/fx/lib","transferDir":"$W/fx/xfer","sawLegal":true,"nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
cp scripts/smoke/devpage.js $W/script.js
SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-90000} scripts/smoke.sh $W/script.js $W/profile
