#!/usr/bin/env bash
# A scripted, simulated session for the README GIF. It prints a short, made-up
# /relevo:think -> /relevo:issue exchange; it does not run Relevo or any model.
# Edit the text here, not in flow-demo.tape. Keep each line short: the GIF is 960 px wide.

say() { printf '%s\n' "$1"; sleep "${2:-0.5}"; }
ask() { printf '\n%s\n' "$1"; sleep 0.6; }
reply() { printf '> '; sleep 0.5; printf '%s\n' "$1" | pv -qL 40 2>/dev/null || { printf '%s\n' "$1"; }; sleep 0.4; }

reply '/relevo:think add a discount code at checkout'
sleep 0.6
say ''
say 'Exploring the code...'
say '  checkout/cart.ts adds up the order total.' 0.8
ask 'Combine with other offers?  (recommended: no)'
reply 'no'
ask 'Does it also discount the shipping?'
reply 'no, only the items'
ask 'When does a code expire?'
reply 'at the end of the day'
say ''
say 'Decisions settled: 3 of 3. Nothing was changed.' 0.9
sleep 0.3
printf '\n'
reply '/relevo:issue'
sleep 0.6
say ''
say 'Issue #12 is ready: "Discount code at checkout"' 0.8
say '  4 scenarios, 3 edge cases, 1 constraint.' 0.8
say '  Next: /relevo:go 12' 1.5
