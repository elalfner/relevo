#!/usr/bin/env bash
# A scripted, simulated session for the README GIF. It prints a short, made-up
# /relevo:think -> /relevo:go -> /relevo:review -> /relevo:ship exchange; it does not run Relevo or any model.
# Edit the text here, not in flow-demo.tape. Keep each line under 56 characters: the GIF is 960 px wide.
#
# What it follows from the real tool:
# - The interview asks one round of numbered questions, each with a recommended answer; the person confirms.
# - go runs unattended and ends with a hand-off message: what happened, what QA left and the next command.
# - review opens the pull request once the person has passed the checklist.
# - ship asks for a written confirmation before it merges: never show or suggest that it merges without asking.
# - No times, costs or counts of a real run appear: a real build takes minutes.
#
# The person's lines are shown as black blocks and the agents' lines as plain text: the circle of the logo
# is black only while a person holds the baton.

# The pauses are long on purpose: the reader has to be able to follow each line.
say() { printf '%s\n' "$1"; sleep "${2:-0.65}"; }
label() { printf '\033[1m%s\033[0m\n\n' "$1"; sleep 0.8; }
# Types one letter at a time, so that recording needs no extra tool.
type_out() { local i; for ((i = 0; i < ${#1}; i++)); do printf '%s' "${1:i:1}"; sleep 0.04; done; }
person() { printf '\033[7m> '; sleep 0.3; type_out "$1"; printf ' \033[0m\n'; sleep 0.6; }
ask() { printf '%s\n' "$1"; sleep 0.5; printf '   -> recommended: %s\n' "$2"; sleep 0.6; }
scene() { sleep 4; clear; }

# 1. You think
label '1  You think'
person '/relevo:think add a discount code at checkout'
sleep 0.3
say 'Exploring the code...'
say '  api/cart.ts, services/pricing.ts, web/Checkout.tsx' 0.6
ask 'Q1 Route: apply the code at POST /cart/discount?' 'yes'
ask 'Q2 Storage: codes and limits in the database?' 'yes, one row per code'
ask "Q3 Expiry: end of day, in the store's time zone?" 'yes'
ask 'Q4 Invalid code: 422 plus reason, shown in the field?' 'yes'
person 'yes'
say 'Decisions settled: 4 of 4. Nothing was changed.' 0.5
person '/relevo:issue'
say 'Issue #12 is ready: API, backend and interface.' 0.6
scene

# 2. Agents deliver
label '2  Agents deliver'
person '/relevo:go 12'
sleep 1.2
say '#12 is built.' 0.4
say 'What happened: 3 of 3 tasks done, QA passed.' 0.4
say '  API, pricing rules, checkout form' 0.4
say '  Five lenses, none of them wrote the code:' 0.3
say '  Spec  Security  Code  Bugs  Interface' 0.5
say 'QA left 1 note: interface, small screens.' 0.5
say 'Your next step: /relevo:review 12' 0.6
scene

# 3. You decide
label '3  You decide'
person '/relevo:review 12'
sleep 0.3
say 'A checklist of 5 scenarios to test:' 0.3
say '  valid code, invalid code, used-up code,' 0.2
say '  expired code, shipping without discount' 0.6
person 'all 5 pass'
say 'Pull request #13 opened.' 1.2
person '/relevo:ship 12'
say 'Merge pull request #13 and close issue #12?' 1.2
person 'yes'
# The tape stops recording during this last pause, so the shell prompt never shows.
say 'Spec archived. Squash-merged. Issue #12 closed.' 8
