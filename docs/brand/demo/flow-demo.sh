#!/usr/bin/env bash
# A scripted, simulated session for the README GIF. It prints a short, made-up
# /relevo:think -> /relevo:go -> /relevo:review -> /relevo:ship exchange; it does not run Relevo or any model.
# Edit the text here, not in flow-demo.tape. Keep each line under 56 characters: the GIF is 960 px wide.
# No times, costs or counts of a real run appear: a real build takes minutes.

say() { printf '%s\n' "$1"; sleep "${2:-0.4}"; }
ask() { printf '\n%s\n' "$1"; sleep 0.4; }
reply() { printf '> '; sleep 0.5; printf '%s\n' "$1" | pv -qL 40 2>/dev/null || { printf '%s\n' "$1"; }; sleep 0.4; }
scene() { sleep 0.8; clear; }

# 1. You think
reply '/relevo:think add a discount code at checkout'
sleep 0.4
say 'Exploring the code...'
say '  checkout/cart.ts adds up the order total.' 0.5
say 'Now the questions, from what the project documents:' 0.4
ask 'Combine with other offers?  (recommended: no)'
reply 'no'
ask 'When does a code expire?'
reply 'at the end of the day'
say ''
say 'Decisions settled: 2 of 2. Nothing was changed.' 0.5
reply '/relevo:issue'
say 'Issue #12 is ready: "Discount code at checkout"' 0.6
scene

# 2. Agents deliver
reply '/relevo:go 12'
sleep 0.4
say 'One agent builds. Your checks run first:' 0.5
say '  analyze and tests: passed' 0.5
say 'Five reviewers that did not write the code:' 0.5
say '  Spec  Security  Code  Bugs  Interface' 0.5
say '  no blocking findings' 0.5
say 'Built. Next: /relevo:review 12' 0.6
scene

# 3. You decide
reply '/relevo:review 12'
sleep 0.4
say 'A checklist of 5 scenarios, for you to test.' 0.6
say 'You test each one on your device.' 0.6
say 'All 5 confirmed by you.' 0.6
reply '/relevo:ship 12'
say 'Merged. Issue #12 closed.' 1.5
