// Decomp Buddy's own rule: scripts/scan.mjs writes a file with this marker before every run and stops if YARA
// doesn't report it (a scanner that can't fire would call everything clean).
rule DecompBuddy_SelfTest
{
  strings:
    $marker = "DECOMP-BUDDY-YARA-SELF-TEST-7f3a19"
  condition:
    $marker
}
