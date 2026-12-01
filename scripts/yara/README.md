# YARA rules for the second scanner (scripts/scan.mjs)

- `reversinglabs/`: a curated part of ReversingLabs' public rule set (MIT license, `reversinglabs/LICENSE`),
  https://github.com/reversinglabs/reversinglabs-yara-rules at commit e0a0be54aa1e11ccfd6854e4f19e9476f328fd84, the categories
  backdoor, downloader, infostealer, ransomware, rootkit, trojan and virus. Left out: `certificate` (a large
  certificate blocklist), `pua` (adware-style "potentially unwanted" hits) and `exploit` (document exploits, not
  game downloads). ReversingLabs write these to have no false positives.
- `decomp-buddy-selftest.yar`: our own rule, proven to fire before every run.

To update: copy the same folders from a newer commit, change the commit here and in `VERSION`.
