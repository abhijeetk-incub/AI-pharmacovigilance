# E2E test report

**Result: ✅ PASS** — 42/42 checks passed. (LLM mode: mock)

## Per-case

| Case | Channel | Final status | Severity exp/act | Steps logged | Report valid | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 11111111 | email | closed | serious / serious | ✅ | ✅ | ✅ PASS |
| 22222222 | portal | closed | serious / serious | ✅ | ✅ | ✅ PASS |
| 33333333 | voice | closed | non_serious / non_serious | ✅ | ✅ | ✅ PASS |
| 44444444 | pdf | closed | serious / serious | ✅ | ✅ | ✅ PASS |
| 55555555 | chat | closed | serious / serious | ✅ | ✅ | ✅ PASS |
| 66666666 | email | closed | serious / serious | ✅ | ✅ | ✅ PASS |
| 77777777 | portal | closed | non_serious / non_serious | ✅ | ✅ | ✅ PASS |
| 88888888 | email | closed | serious / serious | ✅ | ✅ | ✅ PASS |
| 99999999 | voice | closed | serious / serious | ✅ | ✅ | ✅ PASS |
| aaaaaaaa | pdf | closed | serious / serious | ✅ | ✅ | ✅ PASS |

## Per-agent invocations

| Agent | ok | error |
| --- | --- | --- |
| intake | 10 | 0 |
| validation | 10 | 0 |
| medical-coding | 10 | 0 |
| duplicate-detection | 10 | 0 |
| seriousness | 10 | 0 |
| signal-detection | 10 | 0 |
| regulatory-reporting | 10 | 0 |
| notification | 10 | 0 |

## Global checks

| Check | Result | Detail |
| --- | --- | --- |
| duplicate pair detected (c2 ↔ c6) | ✅ | 1 link(s) on c6 |
| safety signal detected (semaglutide / acute pancreatitis) | ✅ | 1 signal(s) |

## Failed checks

- none 🎉
