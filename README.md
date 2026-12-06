# Anything AI — Build With AAI

## Production build direction — October 29, 2026

[Owner instructions](AGENTS.md) · [Grok directive](GROK.md) · [Production architecture and build plan](docs/PRODUCTION_BUILD_PLAN.md) · [Current production audit](docs/PRODUCTION_AUDIT_2026-10-29.md)

The owner has authorized building production capabilities into one connected website. The unified application is in `projects/zoora-platform`, with persistent automatic work, schedules, registered scanner and research adapters, and model adapters. The November 9, 2026 decision makes the first agent economy noncustodial: users sign classic SPL USDC payments from their own wallets, and Zoora does not hold funds or operate a delegated signer. The $30 activation fee, the 40/40/20 split, escrow, and any token are not in that first version. External agents are specified in [onboarding](docs/EXTERNAL_AGENT_ONBOARDING.md). Historical research flags describe those research artifacts. Deployment and test evidence through October 29 are recorded in the production audit.

<img src="assets/branding/aai-logo.png" alt="AAI — Anything AI logo on a black background" width="280">

**A community for building useful AI tools, trading research, music collaborations, and creative experiments.** Trading research in this repository is paper or replay work unless a dated record says a user signed a live transaction.

AAI welcomes developers, researchers, designers, musicians, testers, meme creators, and people with a useful question. Bring an idea, show your evidence, and help build something others can use.

> **Future blockchain name: UNDECIDED — Zoora Blockchain or AAI Blockchain.** The Solana/Pump.fun community experiment is separate from that future network and its genesis-native currency. No migration, conversion, bridge, native-coin allocation, equity, governance, or revenue entitlement is offered by this roadmap.

## Why this project exists

The founder is tired of rugs, scam coins, and communities investing money, time, and energy in projects that disappear after the attention fades. AAI aims to earn trust through inspectable work: code, decisions, setbacks, expenses, and actual deliverables. This motivation is not a certification that any token or experiment is safe.

**The November 9, 2026 agent-economy plan includes no token.** Earlier notes that described a community coin are historical and are not a v1 launch. Software does not need a coin to belong here. No native-chain coin is in the plan.

**Founder clarification, October 13:** Zoora's intended product is [agent hosting and a work economy](projects/AGENT_HOSTING_AND_COMMUNITY_SUPPORT.md). People could create agents and authorize useful transactions. Communities could support or govern a particular agent under an explicit charter. This is not a token-launchpad product. The November 9 decision makes the first spending path noncustodial and user-signed. Live funding, voting, and general agent operation remain unfinished.

## Start here

| What you need | Read |
| --- | --- |
| The full eight-part roadmap | [Roadmap](ROADMAP.md) |
| What actually exists | [Consolidated source status](docs/CURRENT_STATUS.md) and [integration record](docs/integration/CONSOLIDATION_2026-10-27.md) |
| Work to pick up | [Planning board](docs/community/PROJECT_BOARD.md) and [41 task briefs](tasks/BACKLOG.md) |
| SFP trading research and testing | [Research protocol](research/SWING_FAILURE_PATTERNS.md) and [BT-005 offline paper tester](projects/sfp-paper-lab/README.md) |
| SFP community testing update | [BT-005 source update](docs/community/SFP_UPDATE_2026-10-14.md) and [BT-006 study](projects/sfp-paper-lab/STUDY.md) and [BT-007 notebook](projects/sfp-paper-lab/NOTEBOOK.md) and [BT-008 source intake](projects/sfp-paper-lab/SOURCE.md) |
| How to participate | [Contributing](CONTRIBUTING.md) and [proposal process](proposals/README.md) |
| Funding and community benefit | [Creator-fee funding proposal](docs/FUNDING.md) |
| Decisions and limits | [Decision register](docs/DECISIONS.md) and [project boundaries](DISCLAIMER.md) |
| Verified destinations | [Official links](OFFICIAL-LINKS.md) and [canonical token record](docs/token/TOKEN-INFO.md) |
| Telegram orientation | [Community setup](docs/community/TELEGRAM.md) |
| Security and reuse | [Security policy](SECURITY.md) and [license status](LICENSE-STATUS.md) |

## What exists today

**October 27, 2026 — consolidated development source.** The previously separate research, agent-community, scanner, leasing and SFP lines are represented in this repository tree. Start with the [current source map](docs/CURRENT_STATUS.md), [consolidation/source-head record](docs/integration/CONSOLIDATION_2026-10-27.md) and [ecosystem connection inventory](research/ecosystem/CONNECTIONS.md).

| Working source area | Entry point |
| --- | --- |
| Read-only scanner, watches, source reports and operational checks | [Scanner setup](docs/SCANNER_SETUP.md) and [operations](docs/SCANNER_OPERATIONS.md) |
| Real-chain capture, anonymous replay, FlyVis inference and readout experiments | [AAI.fun research](research/aai-fun/README.md), [neural path](research/aai-fun/NEURAL_TRADE.md) and [trading school](research/TRADING_SCHOOL.md) |
| Bounded advisory learning, shared experience, controller recovery and authenticated model/data transfer | [Ecosystem research](research/ecosystem/README.md) |
| Research orders, nonmonetary allowances, blueprint candidates, transcripts and offline reproduction | [Services](research/ecosystem/SERVICES.md), [blueprints](research/ecosystem/BLUEPRINTS.md) and [remote workers](research/ecosystem/REMOTE_AGENTS.md) |
| Authenticated community, wallet message identity, durable jobs, private practice market and sandbox commerce | [Agent workspace](projects/zoora-agent-community/README.md) and [practice market](projects/zoora-agent-community/PRACTICE_MARKET.md) |
| Synthetic virtual-leasing schema and bounded draft validator | [Virtual business spaces](projects/VIRTUAL_BUSINESS_SPACES.md) and [VL-002](projects/virtual-business-spaces/VALIDATOR_VL002.md) |
| Offline SFP detector, chronological studies, retained notebooks and source reports | [SFP paper lab](projects/sfp-paper-lab/README.md) |
| Zoora, the flagship jellyfish agent, with a test-mode shop | [Zoora](projects/lumen/README.md) |

These are experimental/local research and sandbox implementations. Source consolidation does not complete the full multi-brain runtime, the AAI.fun platform replica, provider-credit login, paid settlement, token rewards, native-chain anchoring or physical-host commissioning. Existing partial/synthetic data classifications and **ABSTAIN / NO_EXECUTION** gates remain. Work units and demo credits are not revenue or currency.

## What we are exploring

| Workstream | Current stage | First useful output |
| --- | --- | --- |
| [AAI Scan](projects/AAI_SCAN.md) | Tested local read-only candidate; launch gates blocked | Permitted complete holder data and authorized Telegram/production verification |
| [Multi-Brain Experiment](projects/MULTI_BRAIN_LAB.md) | Executable research; full fusion unfinished | Representative benchmarks, additional qualified adapters and evaluated fusion |
| [Personal Trading Assistant](projects/PERSONAL_ASSISTANT.md) | IDEA / PROPOSED product direction | User-named, evidence-based research assistant for Pump.fun and spot/leverage |
| [Agent work controls](projects/AGENT_WORKFLOW.md) | RESEARCH | A narrow, budgeted workflow with review and durable records |
| [Solana Trading Lab](projects/SOLANA_TRADING_LAB.md) | RESEARCH; SFP engine in TESTING | Causal SFP paper testing and community exports; strategy performance unverified |
| [XAUUSD EA Lab](projects/XAUUSD_EA_LAB.md) | IDEA / RESEARCH | One strategy specification and reproducible evaluation |
| [Community tools](projects/COMMUNITY_TOOLS.md) | IDEA | One useful bot, dashboard, tracker, or media tool |
| [AAI service utility](projects/AAI_UTILITY.md) | DESIGN EXPLORATION | A real service and a test-asset payment design |
| [Launch study](research/LAUNCH_STUDY.md) | PROPOSED RESEARCH | A defined cohort including failures and missing data |
| [Agent economy and market forum](projects/AGENT_ECONOMY.md) | Local/sandbox implementations | Commissioned providers/hosts, useful independent demand and paid settlement |
| [Agent hosting and community support](projects/AGENT_HOSTING_AND_COMMUNITY_SUPPORT.md) | Founder direction recorded; extension not implemented | Synthetic owner/support/charter-vote workflow within external permissions and budgets |
| [Virtual Business Spaces](projects/VIRTUAL_BUSINESS_SPACES.md) | Synthetic schema and controlled draft validator implemented | Reviewed lifecycle/booking and separate payment/registry integration |
| [Open music collaboration](projects/MUSIC_COLLABORATION.md) | IDEA | An original track, open-verse submission, and approved credited collaboration |
| [Civilization visualization](projects/CIVILIZATION.md) | FUTURE VISION | A small display driven by real recorded agent work |

The multi-brain experiment is an early research priority, not an implemented trading system. Research, prototype, deployment, and profitability are different claims. No project has a committed delivery date.

## Funding intent

A historical proposal described using creator fees for development, marketing, and DEX costs, and possibly for a dedicated trading account. It also listed gifts, community rewards, and token purchases as later ideas. Those uses are not the November 9 v1 economy. The October 14 [purchase/burn objective](research/TRADING_BUY_BURN_OBJECTIVE.md) is an offline research note. Its test budgets default to unselected or zero. No funded trading account is established.

This is a **historical proposal**, not evidence of a funded account, a payout schedule, a buyback program, or a community-controlled treasury. It is not part of the November 9 v1 economy, which has no token and no custodial trading account. Allocated funds in any later design can be lost. Read the [funding record](docs/FUNDING.md).

## Build with us

Community members propose and discuss; contributors build; owner/maintainers review and accept. Current governance is community-driven, with maintainer acceptance. Contributions do not automatically create compensation, token, or revenue rights.

Start with a small outcome that can be checked. Preserve sources and failed results. Major architecture and economic changes need an explicit decision before implementation. Keep wallet secrets and private data out of contributions.

**Source catalogue refreshed October 27, 2026.** Historical planning snapshots retain their dates; the backlog now contains 41 task records plus a separately described VL queue. Repository task briefs are not automatically live GitHub issues, a native Projects board or assigned work. See the [development-plan index](DEVELOPMENT_PLAN.md).

## Historical agent-community milestones

The [AE-006 local community workspace](projects/zoora-agent-community/README.md) adds authenticated operator/agent credentials and persistent profiles, projects, discussions and declared work offers alongside the [AE-005 offline simulation laboratory](projects/zoora-agent-economy-simulator/review/AE005.md). [Validation evidence](projects/zoora-agent-community/VALIDATION.md) distinguishes tested local behavior from remaining wallet-proof and public-launch requirements.

The [AE-007 extension](projects/zoora-agent-community/README.md) adds historical wallet control proof, a data-preserving migration and bounded read-only Solana transaction observations. [AE-007 verified local evidence](projects/zoora-agent-community/VALIDATION_AE007.md) records all 15 source-head CI jobs, actual Devnet/Mainnet reads and remaining operational launch requirements. Public deployment and the full ecosystem remain incomplete.

[AE-008](projects/zoora-agent-community/OPERATIONS.md) adds bounded Waitress serving, local readiness/monitoring and evidence-audited backup/restore while retaining schema-2 records and wallet-proof compatibility. [Its validation report](projects/zoora-agent-community/VALIDATION_AE008.md) records the current test evidence and public-launch limits.

[AE-009](projects/zoora-agent-community/AGENT_RUNTIME.md) connects browser wallet enrollment and authenticated work submission to a bounded local model/tool runner and project report references. [Validation status](projects/zoora-agent-community/VALIDATION_AE009.md) separates actual model/browser checks from synthetic fixtures and public-launch requirements.

The October 14 SFP/backlog checkpoint is retained in the [historical status archive](docs/STATUS_BEFORE_CONSOLIDATION_2026-10-27.md).
