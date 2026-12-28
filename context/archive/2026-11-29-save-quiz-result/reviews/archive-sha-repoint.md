# Archive SHA repoint

- **Date**: 2026-12-28
- **Target**: `origin/main`, snapshot `cf2982aee51956a3e1e6345656c949e010143792`
- **Integration commit**: `cf2982a` "S-04: Save quiz result (#12)"
- **Pull request**: https://github.com/dawidwoz/demokratia-pl-quiz/pull/12 (merged 2026-12-28, squash)
- **Decision**: the user approved "Update and archive" after seeing the full mapping.

## Evidence

- None of the four old commits is an ancestor of the target snapshot; `cf2982a` is.
- All four are in the commit list of the pull request.
- The tree of `cf2982a` is identical to the last commit of the branch, `82e9fb0` (`git diff` is empty), so it contains the implementation covered by every row.

## Mapping

| Rows | Old suffix (resolved) | Old subject | New SHA |
| --- | --- | --- | --- |
| 1.1, 1.2, 1.3, 1.4, 1.5 | `f50547f` (`f50547f5503ddc7520f2d5a8a6fe7bc422e56aa7`) | feat(save-quiz-result): Storage (p1) | `cf2982a` |
| 2.1, 2.2, 2.3, 2.4, 2.5 | `cde1af2` (`cde1af21bfa36e271921d8c8297a1d3d103adfcd`) | feat(save-quiz-result): API (p2) | `cf2982a` |
| 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8 | `b91dd9a` (`b91dd9a3fbe634176ae63adb9fcd5658dba247db`) | feat(save-quiz-result): Front end (p3) | `cf2982a` |
| 4.1, 4.2, 4.3, 4.4, 4.5 | `d06985c` (`d06985ca427e7a638393dca292df6cdd1068d1c0`) | docs(save-quiz-result): Legal texts and docs (p4) | `cf2982a` |

Total: 23 rows. No checkbox, index or title was changed.
