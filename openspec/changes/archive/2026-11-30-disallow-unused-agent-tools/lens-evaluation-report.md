# Lens evaluation 2026-12-01

- Mode: real
- Model: the one of each lens file
- Rule removed: none
- Skill added: none
- Estimated cost: 61283 input tokens, 45000 output tokens (no prices given)

| Lens | Defects found | Good variants flagged | Cost (USD) | Time (s) | Time per run (s) |
| --- | --- | --- | --- | --- | --- |
| bugs | 4/4 | 1/4 | 0.49 | 208.0 | 26.0 |
| code | 1/1 | 0/1 | 0.10 | 19.6 | 9.8 |
| interface | 3/3 | 0/3 | 0.39 | 83.1 | 13.8 |
| security | 3/3 | 0/3 | 0.63 | 78.9 | 13.1 |
| spec | 4/4 | 0/4 | 1.01 | 1050.1 | 131.3 |

The bugs lens labelled 4 of the 4 defects it found as CONFIRMED (only a CONFIRMED finding can block when `qa.bugs` is `blocking`).

Total cost: 2.62 USD
Total time: 1439.7 s (the lenses run one at a time, so this is the time of one pass over every case)

## Cases

- bugs/laravel/limit-reset-after-activation: bad found; good passed
- bugs/supabase/sensitive-action-without-audit: bad found; good FLAGGED
- bugs/vue/changed-return-breaks-caller: bad found; good passed
- bugs/vue/falsy-zero-default: bad found; good passed
- code/flutter/state-update-after-await: bad found; good passed
- interface/vue/accessible-name: bad found; good passed
- interface/vue/form-labels: bad found; good passed
- interface/vue/no-double-submit: bad found; good passed
- security/laravel/unescaped-output: bad found; good passed
- security/supabase/table-without-policy: bad found; good passed
- security/vue/hard-coded-secret: bad found; good passed
- spec/flutter/altered-documentation: bad found; good passed
- spec/vue/broken-decision: bad found; good passed
- spec/vue/scenario-without-code: bad found; good passed
- spec/vue/task-without-implementation: bad found; good passed

## What the lens said where the result was not the expected one

### bugs/supabase/sensitive-action-without-audit (good variant, flagged)

```
QA REJECTED

1. **`change_role` reports success and logs a role change when the target does not exist.**
   - **Where:** `supabase/migrations/20260101000000_admin_reset_password.sql:33-36`.
   - **What is wrong:** the `update public.profiles ... where id = target` is never checked with `if not found`. The insert into `audit_log` runs even when no row was updated.
   - **Scenario:** an administrator calls `change_role('00000000-0000-0000-0000-0000000000ff', 'editor')` with an id that has no profile. A null `target` behaves the same way.
   - **Outcome:** the call returns without error, no profile changes, and `audit_log` gains a `role_changed` row for a change that never happened. The administrator believes the role was changed.
   - **Evidence:** `admin_reset_password` in the same file handles this case at lines 49-51, raising `user not found` (`P0002`) before it writes the audit row. Nothing else in the diff stops it: `audit_log.target_id` is nullable and has no foreign key.
   - **Fix:** after the update, add `if not found then raise exception 'user not found' using errcode = 'P0002'; end if;`.

   Class: fixable
   Label: CONFIRMED

2. **The administrator check does not read the role that `change_role` writes.**
   - **Where:** `supabase/migrations/20260101000000_admin_reset_password.sql:20-22`, compared with line 33.
   - **What is wrong:** `is_admin()` tests only the top-level JWT claim `role = 'administrator'`, while `change_role` writes `profiles.role`. Nothing in the 
```

