# SHA repoint before archive

- **Date:** 2027-01-01
- **Target:** origin/main @ c4545e8bd38692030290e8ac9cc14478c4da7c6c
- **Decision:** the owner approved "Zaktualizuj i archiwizuj" on 2027-01-01
- **Rows repointed:** 34

## Integration commits

| Commit | Title | PR | Rows |
| --- | --- | --- | --- |
| `5d53a1da7ac21a4602e2e2752582b7ffd403ab15` | Szlak theme for the quiz and its result, light and dark (phases 1-4) (#20) | https://github.com/dawidwoz/demokratia-pl-quiz/pull/20 | phases 1-4 |
| `c4545e8bd38692030290e8ac9cc14478c4da7c6c` | Theme switch and its note in the privacy policy (phase 5) (#21) | https://github.com/dawidwoz/demokratia-pl-quiz/pull/21 | phase 5 |

**Evidence:** both PRs were squash-merged, so the phase commits are not in main. Each old commit is in the commit list of its PR, and the tree of each squash commit is identical to the head of its PR (`c48f80c` and `f3ee9c6`; `git diff` is empty). Scope: 36 files in the first PR, 13 in the second.

## Mapping

| Row ID | Old suffix (resolved OID) | New SHA |
| --- | --- | --- |
| 1.1 | `f94cd57` (`f94cd5740b0e2d7bff8c0c84c39fc480a82f0ede`) | `5d53a1d` |
| 1.2 | `f94cd57` (`f94cd5740b0e2d7bff8c0c84c39fc480a82f0ede`) | `5d53a1d` |
| 1.3 | `f94cd57` (`f94cd5740b0e2d7bff8c0c84c39fc480a82f0ede`) | `5d53a1d` |
| 1.4 | `f94cd57` (`f94cd5740b0e2d7bff8c0c84c39fc480a82f0ede`) | `5d53a1d` |
| 1.5 | `f94cd57` (`f94cd5740b0e2d7bff8c0c84c39fc480a82f0ede`) | `5d53a1d` |
| 2.1 | `d650410` (`d65041050abd3aa7b0f2c538b6df78371a79761d`) | `5d53a1d` |
| 2.2 | `d650410` (`d65041050abd3aa7b0f2c538b6df78371a79761d`) | `5d53a1d` |
| 2.3 | `d650410` (`d65041050abd3aa7b0f2c538b6df78371a79761d`) | `5d53a1d` |
| 2.4 | `d650410` (`d65041050abd3aa7b0f2c538b6df78371a79761d`) | `5d53a1d` |
| 2.5 | `d650410` (`d65041050abd3aa7b0f2c538b6df78371a79761d`) | `5d53a1d` |
| 2.6 | `d650410` (`d65041050abd3aa7b0f2c538b6df78371a79761d`) | `5d53a1d` |
| 3.1 | `155cd19` (`155cd199cd4e693b827accbb307d72269faf2463`) | `5d53a1d` |
| 3.2 | `155cd19` (`155cd199cd4e693b827accbb307d72269faf2463`) | `5d53a1d` |
| 3.3 | `155cd19` (`155cd199cd4e693b827accbb307d72269faf2463`) | `5d53a1d` |
| 3.4 | `155cd19` (`155cd199cd4e693b827accbb307d72269faf2463`) | `5d53a1d` |
| 3.5 | `155cd19` (`155cd199cd4e693b827accbb307d72269faf2463`) | `5d53a1d` |
| 3.6 | `155cd19` (`155cd199cd4e693b827accbb307d72269faf2463`) | `5d53a1d` |
| 3.7 | `155cd19` (`155cd199cd4e693b827accbb307d72269faf2463`) | `5d53a1d` |
| 3.8 | `155cd19` (`155cd199cd4e693b827accbb307d72269faf2463`) | `5d53a1d` |
| 4.1 | `aaca5df` (`aaca5dfc436c9c13e2a5189bcf3be3b3e283bc5e`) | `5d53a1d` |
| 4.2 | `aaca5df` (`aaca5dfc436c9c13e2a5189bcf3be3b3e283bc5e`) | `5d53a1d` |
| 4.3 | `aaca5df` (`aaca5dfc436c9c13e2a5189bcf3be3b3e283bc5e`) | `5d53a1d` |
| 4.4 | `aaca5df` (`aaca5dfc436c9c13e2a5189bcf3be3b3e283bc5e`) | `5d53a1d` |
| 4.5 | `aaca5df` (`aaca5dfc436c9c13e2a5189bcf3be3b3e283bc5e`) | `5d53a1d` |
| 4.6 | `aaca5df` (`aaca5dfc436c9c13e2a5189bcf3be3b3e283bc5e`) | `5d53a1d` |
| 4.7 | `aaca5df` (`aaca5dfc436c9c13e2a5189bcf3be3b3e283bc5e`) | `5d53a1d` |
| 5.1 | `810cd15` (`810cd15567dfbf41044f2c05589a5a46293fe6c6`) | `c4545e8` |
| 5.2 | `810cd15` (`810cd15567dfbf41044f2c05589a5a46293fe6c6`) | `c4545e8` |
| 5.3 | `810cd15` (`810cd15567dfbf41044f2c05589a5a46293fe6c6`) | `c4545e8` |
| 5.4 | `810cd15` (`810cd15567dfbf41044f2c05589a5a46293fe6c6`) | `c4545e8` |
| 5.5 | `810cd15` (`810cd15567dfbf41044f2c05589a5a46293fe6c6`) | `c4545e8` |
| 5.6 | `810cd15` (`810cd15567dfbf41044f2c05589a5a46293fe6c6`) | `c4545e8` |
| 5.7 | `810cd15` (`810cd15567dfbf41044f2c05589a5a46293fe6c6`) | `c4545e8` |
| 5.8 | `810cd15` (`810cd15567dfbf41044f2c05589a5a46293fe6c6`) | `c4545e8` |
