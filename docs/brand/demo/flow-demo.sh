#!/usr/bin/env bash
# A scripted, simulated session for the README GIF. It prints a short, made-up
# /relevo:think -> /relevo:issue exchange; it does not run Relevo or any model.
# Edit the text here, not in flow-demo.tape. Keep each line short: the GIF is 960 px wide.

say() { printf '%s\n' "$1"; sleep "${2:-0.5}"; }
ask() { printf '\n%s\n' "$1"; sleep 0.6; }
reply() { printf '> '; sleep 0.5; printf '%s\n' "$1" | pv -qL 40 2>/dev/null || { printf '%s\n' "$1"; }; sleep 0.4; }

reply '/relevo:think add a reset button to the counter'
sleep 0.6
say ''
say 'Exploring the code...'
say '  lib/main.dart has the counter screen and its state.' 0.8
ask 'Should the button ask for confirmation first?  (recommended: no)'
reply 'no'
ask 'Reset to 0, or to the starting value?'
reply '0'
say ''
say 'Decisions settled: 2 of 2. Nothing was changed.' 0.9
sleep 0.3
printf '\n'
reply '/relevo:issue'
sleep 0.6
say ''
say 'Issue #12 is ready: "Add a reset button to the counter"' 0.8
say '  3 scenarios, 2 edge cases, 1 constraint.' 0.8
say '  Next: /relevo:go 12' 1.5
