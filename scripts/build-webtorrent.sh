#!/bin/zsh
# Rebuilds src/vendor/webtorrent.mjs: webtorrent bundled into one plain file, so the app has no BitTorrent packages of
# its own (npm "overrides" with file: links broke the packager in 0.38.0: it left electron-updater's fs-extra out).
# Plain BitTorrent only: the WebRTC layer is swapped for a stub at bundle time (it would pull in a native module), uTP
# and ws's optional native speed-ups are left out (both libraries fall back without them). Nothing native ships.
#   scripts/build-webtorrent.sh [version]
set -euo pipefail
V=${1:-3.0.21}
HERE=${0:A:h}/..; W=$(mktemp -d)
cd "$W"
npm init -y >/dev/null
npm install --ignore-scripts "webtorrent@$V" esbuild@0.25 >/dev/null 2>&1  # scripts off: node-datachannel never builds
cat > webrtc-stub.mjs <<'JS'
// No WebRTC in Decomp Buddy: every export is undefined, so simple-peer reports no support and webtorrent skips it.
export const RTCPeerConnection = undefined, RTCSessionDescription = undefined, RTCIceCandidate = undefined, RTCIceTransport = undefined,
  RTCDataChannel = undefined, RTCSctpTransport = undefined, RTCDtlsTransport = undefined, RTCCertificate = undefined, MediaStream = undefined,
  RTCRtpSender = undefined, RTCRtpReceiver = undefined, RTCRtpTransceiver = undefined, RTCError = undefined, RTCIceGatherer = undefined;
export default {};
JS
npx esbuild node_modules/webtorrent/index.js --bundle --platform=node --format=esm --target=node22 \
  --alias:webrtc-polyfill=./webrtc-stub.mjs --external:utp-native --external:bufferutil --external:utf-8-validate --external:node-datachannel \
  --banner:js="// webtorrent $V bundled by scripts/build-webtorrent.sh (MIT, https://github.com/webtorrent/webtorrent). Do not edit.
import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" \
  --outfile="$HERE/src/vendor/webtorrent.mjs" --log-level=warning
rm -rf "${W:?}"
echo "built src/vendor/webtorrent.mjs ($(du -h "$HERE/src/vendor/webtorrent.mjs" | cut -f1))"
