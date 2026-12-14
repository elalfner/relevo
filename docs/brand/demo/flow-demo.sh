#!/usr/bin/env bash
# A scripted, simulated session for the README GIF. It prints a short, made-up
# /relevo:think -> /relevo:go -> /relevo:review -> /relevo:ship exchange; it does not run Relevo or any model.
# Edit the text here, not in flow-demo.tape. Keep each line under 56 characters: the GIF is 960 px wide.
# Like the real interview, every question comes with a recommended answer and the person only confirms
# it (or changes it). No times, costs or counts of a real run appear: a real build takes minutes.

say() { printf '%s\n' "$1"; sleep "${2:-0.4}"; }
ask() { printf '%s\n' "$1"; sleep 0.3; printf '%s\n' "$2"; sleep 0.5; }
reply() { printf '> '; sleep 0.4; printf '%s\n' "$1" | pv -qL 40 2>/dev/null || { printf '%s\n' "$1"; }; sleep 0.4; }
scene() { sleep 0.8; clear; }

# 1. You think
reply '/relevo:think add a discount code at checkout'
sleep 0.4
say 'Exploring the code...'
say '  api/cart.ts, services/pricing.ts, web/Checkout.tsx' 0.6
say 'Now the questions, from what the project documents:' 0.2
ask 'Which route applies the code?' '  Recommended: POST /cart/discount'
reply 'ok'
ask 'Can a code combine with other offers?' '  Recommended: no, pricing.ts applies one offer'
reply 'ok'
ask 'Limit per customer?' '  Recommended: once, kept in a new table'
reply 'make it 3 uses'
ask 'Invalid code: what does the field show?' '  Recommended: inline message, cart unchanged'
reply 'ok'

say 'Decisions settled: 4 of 4. Nothing was changed.' 0.5
reply '/relevo:issue'
say 'Issue #12 is ready: API, backend and interface.' 0.5
scene

# 2. Agents deliver
reply '/relevo:go 12'
sleep 0.4
say 'One agent builds: API, pricing rules, checkout form.' 0.6
say 'Your checks run first: analyze and tests passed.' 0.6
say 'Five reviewers that did not write the code:' 0.4
say '  Spec  Security  Code  Bugs  Interface' 0.4
say '  (Interface runs: the change has screens)' 0.5
say '  no blocking findings' 0.5
say 'Built. Next: /relevo:review 12' 0.6
scene

# 3. You decide
reply '/relevo:review 12'
sleep 0.4
say 'A checklist of 5 scenarios, for you to test:' 0.5
say '  valid code, invalid code, used up code,' 0.3
say '  expired code, shipping without discount' 0.6
say 'You test each one on your device.' 0.6
say 'All 5 confirmed by you.' 0.5
reply '/relevo:ship 12'
say 'Merged. Issue #12 closed.' 1.5
