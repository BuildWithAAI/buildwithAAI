"""The crypto news lane ("general"): item rules, stages, names, stories, status, figures, score, output, history.

Headlines in the unit tests are either the recorded headlines the spec names (none names a person) or made-up ones on
reserved example domains with invented outlets, companies (FixtureSwap, FixturePay ...) and people (Vexley, Quorrin,
Halvek ...). Real organisations appear in made-up headlines only as the party a rule needs (the SEC, Kraken, Coinbase).
"""

import contextlib
import datetime as dt
import io
import json
import os
import re
import tempfile
import unittest

import radar
from radarlib import general, pipeline, safety
from radarlib.textutil import day_start

from .helpers import FIXTURES, RUN_DATE, SOURCES, source

SYNTHETIC = os.path.join(FIXTURES, "general", "synthetic-sources.json")


def src(sid, tier="B", **cfg):
    return {"id": sid, "name": sid.title(), "publisher": {"wire": "Example Wire", "ledger": "Sample Ledger",
                                                          "post": "Fixture Post"}.get(sid, sid.title()),
            "tier": tier, "general": dict({"enabled": True, "native": True}, **cfg)}


TEST_SOURCES = {"wire": src("wire"), "ledger": src("ledger"), "post": src("post", tier="C")}


def item(title, excerpt="", sid="wire", when="2026-11-24T10:00:00Z", path=None, cats=()):
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:70]
    return {"kind": "news", "title": title, "excerpt": excerpt, "lead": excerpt, "categories": list(cats),
            "url": f"https://{sid}.example.invalid/{path or slug}", "publishedUtc": when}


def collect(by_sid, run_date=RUN_DATE, **kw):
    results = {sid: {"status": "ok", "items": items} for sid, items in by_sid.items()}
    return general.collect(results, TEST_SOURCES, run_date, day_start(run_date - dt.timedelta(days=2)),
                           day_start(run_date) + dt.timedelta(days=1), **kw)


def verdict(title, excerpt="", sid="decrypt", path="123456/x", cats=()):
    source_ = source(sid) if sid in ("coindesk", "decrypt", "cointelegraph", "theblock", "thedefiant", "dlnews",
                                     "cryptonews", "coinedition", "protos") else TEST_SOURCES[sid]
    host = {"coindesk": "www.coindesk.com", "theblock": "www.theblock.co", "thedefiant": "thedefiant.io",
            "dlnews": "www.dlnews.com", "cointelegraph": "cointelegraph.com"}.get(sid, "decrypt.co")
    it = {"kind": "news", "title": title, "excerpt": excerpt, "url": f"https://{host}/{path}", "categories": list(cats),
          "publishedUtc": "2026-11-24T10:00:00Z"}
    return general.assess_general(it, source_, run_date=RUN_DATE)


def kept(title, excerpt="", **kw):
    v = verdict(title, excerpt, **kw)
    return (v["category"], v["stage"]) if v["keep"] else ("excluded", v["reason"])


class Config(unittest.TestCase):
    def _load(self, **change):
        with open(SOURCES, encoding="utf-8") as fh:
            config = json.load(fh)
        coindesk = next(s for s in config["sources"] if s["id"] == "coindesk")
        coindesk.update(change)
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "sources.json")
            with open(path, "w", encoding="utf-8") as fh:
                json.dump(config, fh)
            return pipeline.load_sources(path)

    def test_a_malformed_general_block_is_refused(self):
        for bad in ("yes", {"enabled": "true"}, {"enabled": True, "native": 1}, {"enabled": True, "priceTags": "Markets"},
                    {"enabled": True, "priceTags": [1]}, {"enabled": True, "sectionCategory": {"/x/": "politics"}},
                    {"enabled": True, "unknownKey": []}, {"enabled": True, "fixture": ""}):
            with self.subTest(general=bad), self.assertRaises(ValueError):
                self._load(general=bad)
        with self.assertRaises(ValueError):
            self._load(securityLanes="no")

    def test_lane_validation_is_untouched(self):
        with self.assertRaises(ValueError):
            self._load(lane="general")
        self.assertTrue(self._load(lane="crypto"))

    def test_the_real_sources(self):
        config = pipeline.load_sources(SOURCES)
        lane = {s["id"]: s for s in config["sources"] if general.enabled(s)}
        self.assertEqual(set(lane), {"coindesk", "decrypt", "cointelegraph", "theblock", "thedefiant", "dlnews", "blockworks",
                                     "cryptonews", "coinedition", "protos"})
        self.assertIs(lane["protos"]["securityLanes"], False)
        self.assertEqual(lane["protos"]["tier"], "C")
        self.assertTrue(lane["protos"]["dropCategories"])
        # every other source still feeds the security lanes, with the lane it had
        self.assertTrue(all(s.get("securityLanes", True) for s in config["sources"] if s["id"] != "protos"))
        self.assertIn("general", config["policy"]["lanes"])
        # never the tags that sit on most of an outlet's items, whatever they are about
        self.assertNotIn("Markets", lane["theblock"]["general"].get("priceTags", []))
        self.assertNotIn("Market", lane["coinedition"]["general"].get("priceTags", []))


class Exclusions(unittest.TestCase):
    def test_sponsored_and_press_releases(self):
        self.assertEqual(kept("Seven traders, two hours, one final", sid="cryptonews", cats=["Sponsored"]), ("excluded", "sponsored"))
        self.assertEqual(kept("Binance Blockchain Week 2026: Main Stage Agenda", sid="coinedition", cats=["Press Release"]),
                         ("excluded", "sponsored"))
        self.assertEqual(kept("FixtureSwap launches custody service", "NEW YORK, Nov. 24, 2026 (GLOBE NEWSWIRE) FixtureSwap ..."),
                         ("excluded", "sponsored"))
        self.assertEqual(kept("FixtureSwap launches custody service", "Singapore, Nov. 24, 2026 FixtureSwap has launched ..."),
                         ("excluded", "sponsored"))
        # a release an outlet runs without a tag: the company's own voice, a bracketed dateline, the boilerplate
        for excerpt in ("FixtureChain today announced the launch of its network.",
                        "FixtureChain is pleased to announce the launch of its network.",
                        "[Singapore, Nov. 24, 2026] FixtureChain has launched its network.",
                        "The network is live. About FixtureChain: FixtureChain is a leading provider of payments."):
            with self.subTest(excerpt=excerpt):
                self.assertEqual(kept("FixtureChain launches custody network", excerpt), ("excluded", "sponsored"))
        self.assertEqual(kept("Kraken launches custody service for banks", "The exchange said customers can sign up now.")[0], "launch")

    def test_opinion_roundups_explainers(self):
        self.assertEqual(kept("Why regulators should act", sid="coindesk", path="opinion/2026/11/24/x"), ("excluded", "opinion"))
        self.assertEqual(kept("Regulators should act now", cats=["Opinion"]), ("excluded", "opinion"))
        self.assertEqual(kept("Opinion: regulators should act"), ("excluded", "opinion"))
        self.assertEqual(kept("Here’s what happened in crypto today", sid="cointelegraph", path="news/what-happened-in-crypto-today"),
                         ("excluded", "roundup"))
        self.assertEqual(kept("SEC sues Kraken, Coinbase opens custody arm, and more", sid="theblock",
                              path="newsletters/the-daily/x"), ("excluded", "roundup"))
        self.assertEqual(kept("Crypto Market Structure Basics", sid="theblock", path="learn/campus/x", cats=["101"]),
                         ("excluded", "explainer"))
        self.assertEqual(kept("What Is a Stablecoin Licence?"), ("excluded", "explainer"))
        self.assertEqual(kept("SEC approves custody rule: here's what to know"), ("excluded", "explainer"))

    def test_off_topic_and_out_of_scope(self):
        self.assertEqual(kept("Chipmaker launches new AI model", cats=["Artificial Intelligence"]), ("excluded", "off-topic"))
        self.assertEqual(kept("Nvidia launches new chips for data centers", "The chips ship next year."), ("excluded", "off-topic"))
        self.assertEqual(kept("CFTC Finalizes Reporting Rules for Event Contracts"), ("excluded", "out-of-scope"))
        self.assertEqual(kept("CFTC sets new prediction market rules as more firms seek US entry"), ("excluded", "out-of-scope"))
        old = general.PREDICTION_MARKETS_IN_SCOPE
        general.PREDICTION_MARKETS_IN_SCOPE = True
        try:
            # "prediction market" is not an asset that moves: with the owner's switch on it is a rule, not a price story
            self.assertEqual(kept("CFTC sets new prediction market rules as more firms seek US entry"), ("regulation", "passed"))
        finally:
            general.PREDICTION_MARKETS_IN_SCOPE = old

    def test_retrospectives(self):
        for title in ("One Year After MiCA Took Effect, EU Exchanges Count the Cost",
                      "A Look Back at the SEC's 2023 Lawsuit Against Coinbase",
                      "Two Years On: How the FTX Bankruptcy Court Ruled",
                      "SEC marks anniversary of its custody rule"):
            with self.subTest(title=title):
                self.assertEqual(kept(title), ("excluded", "retrospective"))
        # an old year that describes what changes NOW is not a retrospective
        self.assertEqual(kept("South Korea proposes ending 2017 ICO ban to boost jobs and onshore crypto investment"),
                         ("regulation", "proposed"))

    def test_price_and_market_stories(self):
        for title in ("Bitcoin hands back Monday's Nvidia-driven gains, liquidations triple",
                      "Ethereum price falls below $1,700 as rebound stalls at $1,845",
                      "Clarity Act odds surge on stablecoin compromise, Coinbase support",
                      "USDC Supply Falls 84% in Morpho’s USDe Market on Base",
                      "BlackRock's Bitcoin ETF Becomes Its Most Profitable Fund",
                      "Bitcoin ETFs Pull In $1 Billion in a Single Day",
                      "Aave Deposits Cross $50 Billion as DeFi Lending Booms",
                      "Coinbase Joins S&P 500 in Milestone for Crypto Industry",
                      "Circle Stock Debuts on NYSE After IPO Prices Above Range",
                      "Standard Chartered Raises Year-End Ether Target",
                      "Stablecoin Market Passes $300 Billion Milestone",
                      "Hyperliquid Flips Rival in Daily Perp Volume",
                      "Ether ETFs Notch Record Month",
                      "Bitcoin Treasury Firms Face Scrutiny as Premiums Vanish",
                      "Fund manager bets $91M on IPO while paring crypto exposure"):
            with self.subTest(title=title):
                self.assertEqual(kept(title)[0], "excluded")
                self.assertIn(kept(title)[1], ("price", "holdings", "financial-results"))

    def test_a_markets_section_never_lets_a_market_headline_in(self):
        # the authority exception needs the authority to OPEN the headline, with no asset or market word before it
        for title in ("Bitcoin Holds Steady Ahead of Federal Reserve Decision",
                      "Ether Options Signal Caution Before Senate Vote on Market Structure",
                      "Crypto Markets Brace for Treasury Refunding Announcement",
                      "Bitcoin Steady as Government Shutdown Enters Third Week",
                      "Altcoins Lag as Court Ruling on Tariffs Looms",
                      "XRP Leads Majors After SEC Decision",
                      "Dogecoin ETF Hopes Build as SEC Deadline Nears",
                      "Solana ETF Approval Seen as Near Certain by Analysts After SEC Filing",
                      "Bitcoin Options Traders Position for Central Bank Week"):
            with self.subTest(title=title):
                self.assertEqual(kept(title, sid="coindesk", path="markets/2026/11/24/x"), ("excluded", "price"))
                self.assertEqual(kept(title), ("excluded", "price"), "whatever the section")
        self.assertEqual(kept("California court terminates lawsuit against Coinbase over TerraUSD purchases", sid="theblock",
                              path="news/markets/2026-11-23-x"), ("enforcement", "decided"))
        self.assertTrue(verdict("California court terminates lawsuit against Coinbase over TerraUSD purchases", sid="theblock",
                                path="news/markets/2026-11-23-x")["flags"]["priceSection"])
        self.assertEqual(kept("Kraken opens custody service for banks", sid="theblock", path="news/markets/x"), ("excluded", "price"))

    def test_generic_tags_do_not_exclude(self):
        self.assertEqual(kept("CFTC approves Backpack to run derivatives exchange and clearinghouse", sid="theblock",
                              path="news/regulation/x", cats=["Markets", "Policy"]), ("regulation", "passed"))
        self.assertEqual(kept("Kraken opens custody service for banks", sid="coinedition", cats=["Market", "News"])[0], "launch")

    def test_treasury_is_an_authority_only_as_a_department(self):
        self.assertEqual(kept("Metaplanet Raises $500 Million to Expand Bitcoin Treasury"), ("excluded", "holdings"))
        self.assertEqual(kept("Solana Treasury Firm Unveils $1 Billion Buyback"), ("excluded", "holdings"))
        self.assertEqual(kept("Stablecoin Issuer Mints Another $1 Billion"), ("excluded", "holdings"))
        self.assertEqual(kept("Treasury Publishes Proposed Rule on Mixers"), ("regulation", "proposed"))
        self.assertEqual(kept("US Treasury sanctions crypto mixer over laundering")[0], "enforcement")

    def test_holdings_results_questions(self):
        self.assertEqual(kept("BTCS sells more than half its ether to repay $43.8 million in Aave debt"), ("excluded", "holdings"))
        self.assertEqual(kept("Strategy buys 457 Bitcoin, spends $212M on preferred share buybacks"), ("excluded", "holdings"))
        self.assertEqual(kept("DeFi lender Sky hits $124m revenue record. Yet token holders aren’t impressed"),
                         ("excluded", "financial-results"))
        self.assertEqual(kept("Bitcoin Miner Pivots to AI Hosting as Margins Shrink"), ("excluded", "financial-results"))
        self.assertEqual(kept("Where can Bitcoin count toward a US exchange’s operating reserves?"), ("excluded", "question"))

    def test_no_category_from_the_section_alone(self):
        self.assertEqual(kept("A quiet week for stablecoin issuers", sid="theblock", path="news/business/x"), ("excluded", "no-action"))
        self.assertEqual(kept("A quiet week for stablecoin issuers", sid="coindesk", path="policy/2026/11/24/x"),
                         ("excluded", "no-action"))
        # an official's remark with no act is not a rule
        self.assertEqual(kept("Central bank governor warns of zombie chains as tokenization grows"), ("excluded", "no-action"))

    def test_security_incidents_stay_in_the_security_lanes(self):
        self.assertEqual(kept("Binance hackers push $247 million through transactions designed to cloud the source",
                              sid="coindesk", path="business/2026/11/23/x"), ("excluded", "no-action"))
        self.assertEqual(kept("Kraken halts withdrawals after hack drains hot wallet"), ("excluded", "security-incident"))
        # a legal follow-up to a hack is an enforcement item (and a security follow-up)
        self.assertEqual(kept("Justice Department Moves to Forfeit $1.1B in USDC From North Korea's Binance Hack"),
                         ("enforcement", "alleged"))

    def test_token_promotion_is_not_a_launch(self):
        for title in ("Aster Launches ASTER Token on BNB Chain",
                      "World Liberty Financial debuts USD1 stablecoin on Solana",
                      "Pump.fun Rival Launches Memecoin Launchpad With Creator Rewards",
                      "Monad Token Goes Live as Mainnet Launches",
                      "Bored Ape Creator Launches New NFT Collection Mint",
                      "Coinbase Opens Token Generation Event for Base Token",
                      "Ethena launches points season four for USDe holders",
                      "Exchange Launches Zero-Fee Trading Campaign With $1 Million Prize Pool",
                      "Fidelity Crypto Adds AAVE, LINK and UNI to Its Lineup",
                      "Kraken’s Krak plans early 2027 launch of US credit cards with bitcoin cashback",
                      "Binance Launchpool Adds New Project With Farming Rewards"):
            with self.subTest(title=title):
                self.assertEqual(kept(title)[0], "excluded")
        self.assertEqual(kept("Aster Launches ASTER Token on BNB Chain"), ("excluded", "promotion"))
        # a regulated institution's token or fund is a product type
        self.assertEqual(kept("JPMorgan launches deposit token for institutional clients"), ("launch", "live"))
        self.assertEqual(kept("BlackRock launches tokenized money market fund accepting stablecoins in Hong Kong"), ("launch", "live"))
        # token-sale wording in a rule is what the rule is about: kept, with a note for the writer
        v = verdict("South Korea Moves to Lift Its ICO Ban After Nearly a Decade", "The draft would let projects sell tokens again.")
        self.assertEqual((v["category"], v["stage"]), ("regulation", "proposed"))


class LiveRunMisses(unittest.TestCase):
    """Headline shapes the first live run (2026-11-28) put in the wrong place. The headlines name no person."""

    def test_a_countrys_company_is_not_the_state(self):
        # "Russia's VTB Opens ..." is a bank's product, "Brazil's stock exchange pushes ... back" a company's delay
        self.assertEqual(kept("Russia’s VTB Opens Crypto Trading for Qualified Investors"), ("launch", "live"))
        self.assertEqual(kept("Brazil’s stock exchange pushes stablecoin launch back to 2027")[0], "launch")
        self.assertEqual(kept("Spain's financial watchdog proposes stablecoin reserve rules"), ("regulation", "proposed"))

    def test_a_state_selling_bonds_is_not_a_rule(self):
        self.assertEqual(kept("UAE Issues Its First Dirham-Denominated Digital Treasury Bonds via Euroclear"),
                         ("excluded", "no-action"))
        self.assertEqual(kept("Hong Kong Issues Consultation Paper on Stablecoin Licences"), ("regulation", "proposed"))

    def test_opinions_and_requests_are_nobodys_rule(self):
        for title in ("Next ECB chief favors tokenized bank deposits over stablecoins and bitcoin",
                      "Bank of Japan official says stablecoins need reserve rules to preserve ‘singleness of money’",
                      "Latvia's central bank pushes back on bitcoin reserve plans, takes cautious line on tokenization",
                      "Injective asks SEC to allow order books for tokenized stock trading",
                      "Nasdaq exec pushes for common EU rules on tokenized securities",
                      "South Korea regulator backs bank-controlled stablecoins after months of dispute"):
            with self.subTest(title=title):
                self.assertEqual(kept(title), ("excluded", "no-action"))
        # an act is still an act when the outlet adds what somebody said
        self.assertEqual(kept("SEC approves custody rule, says firms have a year to comply"), ("regulation", "passed"))

    def test_a_rule_that_grants_a_power_is_a_rule(self):
        for title, stage in (("Spain moves to grant financial watchdog power to freeze crypto accounts", "proposed"),
                             ("Spain gives anti-laundering unit power to freeze crypto accounts without a judge", "unstated"),
                             ("Spain Issues Decree to Allow Temporary Crypto Account Freezes", "passed"),
                             ("Spain Lets Its Financial Intelligence Unit Freeze Crypto Accounts Without a Court Order", "passed")):
            with self.subTest(title=title):
                self.assertEqual(kept(title), ("regulation", stage))
        self.assertEqual(kept("Japan Weighs Rules for DeFi Access and Self-Custody"), ("regulation", "considered"))

    def test_a_protocols_own_penalties_are_not_a_legal_action(self):
        self.assertNotEqual(kept("Lido Widens Operator Penalties After Slashing Exposed Gap")[0], "enforcement")
        self.assertEqual(kept("Court orders Binance to pay penalties over compliance failures")[0], "enforcement")
        v = verdict("New York AG secures $1.37B court judgment against NovaTech founders")
        self.assertEqual(v["category"], "enforcement")
        block, _, _ = collect({"wire": [item("New York AG secures $1.37B court judgment against NovaTech founders")]})
        self.assertEqual((block["stories"], [h["reason"] for h in block["held"]]), ([], ["person-target"]))

    def test_a_business_story_never_takes_a_place_as_its_actor(self):
        block, _, _ = collect({"wire": [item("Fixturia Partners opens New York office for custody clients")]})
        for story in block["stories"]:
            self.assertNotIn("New York", story["actors"])
            self.assertFalse(story["title"].startswith("New York"))

    def test_a_product_named_as_such_once_is_a_product_everywhere(self):
        block, _, private = collect({
            "wire": [item("Ethereum devs schedule Glamsterdam upgrade for Hoodi testnet on Dec. 15")],
            "ledger": [item("Ethereum devs set Glamsterdam’s Hoodi rollout for mid-December after delays", sid="ledger")],
        })
        self.assertEqual(block["counts"]["wordingWithheld"], 0)
        self.assertNotIn(safety.PERSON, json.dumps(block, ensure_ascii=False))
        # a postponed launch is not a live one, and a country is not the company
        self.assertEqual(kept("Brazil’s stock exchange pushes stablecoin launch back to 2027"), ("launch", "postponed"))
        block, _, _ = collect({"wire": [item("Brazil’s stock exchange pushes stablecoin launch back to 2027")]})
        self.assertFalse(any(s["title"].startswith("Brazil") for s in block["stories"]))
        # a product paused after a security review is a security item (audit 2026-11-28), never company news
        self.assertEqual(kept("Fluid Pauses DEX Swaps After Security Review"), ("excluded", "security-item"))

    def test_a_plan_with_a_first_step_approval_is_not_done(self):
        self.assertEqual(kept("Binance plans Asia hub in Bhutan, receives preliminary approval"), ("company", "announced"))
        self.assertEqual(kept("Binance wins preliminary approval for Bhutan crypto hub"), ("company", "announced"))
        self.assertEqual(kept("SEC gives preliminary approval to custody rule"), ("regulation", "advanced"))
        self.assertEqual(kept("Kraken receives licence in Bermuda"), ("company", "completed"))

    def test_ordinary_words_the_first_run_took_for_names(self):
        for title, category in (("Ethereum devs schedule Glamsterdam upgrade for Hoodi testnet on Dec. 15", "launch"),
                                ("Bluefin to shut down perps, refocus on spot trading and tokenized RWAs", "company"),
                                ("Binance plans Asia hub in Bhutan, receives preliminary approval", "company")):
            with self.subTest(title=title):
                self.assertEqual(general.read_names(title, "", category=category).unresolved, [])
        # a name after the last colon is somebody's name: still unresolved
        names = general.read_names("Binance to launch tokenized IPO program after regulatory approval: Vex Halvek", "", category="launch")
        self.assertTrue(names.unresolved)


class CategoryAndStage(unittest.TestCase):
    def test_the_spec_table(self):
        rows = {
            "South Korea proposes ending 2017 ICO ban to boost jobs and onshore crypto investment": ("regulation", "proposed"),
            "South Korea Moves to Lift Its ICO Ban After Nearly a Decade": ("regulation", "proposed"),
            # the headline says nothing of how far the ban is (audit 2026-11-28: "stage not stated", never a guess)
            "UK Qualifying Crypto Venues Face Own-Platform Market-Making Ban": ("regulation", "unstated"),
            "Czech Authorities Charge 15 Over $12M Unlicensed Crypto Casino": ("enforcement", "alleged"),
            "Fraudsters Used Fake Crypto Exchanges to Steal $37 Million, SEC Alleges": ("enforcement", "alleged"),
            "California court terminates lawsuit against Coinbase over TerraUSD purchases": ("enforcement", "decided"),
            "Justice Department Moves to Forfeit $1.1B in USDC From North Korea's Binance Hack": ("enforcement", "alleged"),
            "Stellar's Bell Upgrade Goes Live With Smart-Account Tools": ("launch", "live"),
            "Anchorage Digital to unveil new asset-management subsidiary": ("launch", "announced"),
            "Robinhood co-leads $5 million seed round for onchain trading platform Rialto": ("company", "completed"),
            "JPMorgan, HSBC complete their first trades of a new form of digital gold in London": ("company", "completed"),
            "Swiss central bank, UBS and SIX study ledger for tokenized settlement": ("regulation", "considered"),
            "Polygon PoS Plans 'Mini-Blocks' for Faster Inclusion": ("company", "announced"),
        }
        for title, want in rows.items():
            with self.subTest(title=title):
                self.assertEqual(kept(title), want)

    def test_a_step_is_not_a_law(self):
        rows = {
            "Senate Banking Committee Approves Crypto Market Structure Bill": "advanced",
            "House Passes Stablecoin Bill, Sending It to Senate": "advanced",
            "President to Sign Stablecoin Bill Next Week": "advanced",
            "Ukrainian parliament gives green flag to legalized crypto trading": "advanced",
            "SEC Issues Request for Comment on Custody Rule": "proposed",
            "FCA Confirms It Is Reviewing Stablecoin Rules": "considered",
            "EU Lawmakers Sign Off on Draft Crypto Tax Reporting Rules": "proposed",
            "Treasury Publishes Proposed Rule on Mixers": "proposed",
            "Hong Kong Issues Consultation Paper on Stablecoin Licences": "proposed",
            "SEC approves custody rule for crypto firms": "passed",
            "EU stablecoin rules take effect": "in-force",
            "Senate rejects stablecoin bill": "withdrawn",
        }
        for title, stage in rows.items():
            with self.subTest(title=title):
                self.assertEqual(kept(title), ("regulation", stage))
        for stage in ("proposed", "advanced"):
            self.assertEqual(general.stage_class("regulation", stage), "provisional")
        for stage in ("passed", "in-force", "withdrawn"):
            self.assertEqual(general.stage_class("regulation", stage), "final")

    def test_a_legal_action_says_who_a_decision_favours(self):
        rows = {
            "SEC Sues Coinbase Over Staking Program": ("alleged", "pending"),
            "SEC Seeks $10M Penalty From Coinbase Over Unregistered Offering": ("alleged", "pending"),
            # a future marker, a motion or an appeal beats a "decided" verb
            "SEC to Drop Case Against Coinbase, Example Wire Reports": ("alleged", "pending"),
            "Judge Denies Motion to Dismiss SEC Suit Against Coinbase": ("alleged", "pending"),
            "Coinbase appeals ruling in SEC case": ("alleged", "pending"),
            "Jury Acquits Coinbase of Fraud Charges": ("decided", "for"),
            "Appeals Court Overturns Fraud Conviction of Coinbase": ("decided", "for"),
            "Judge Dismisses SEC Lawsuit Against Kraken": ("decided", "for"),
            "California court terminates lawsuit against Coinbase over TerraUSD purchases": ("decided", "for"),
            "SEC drops probe into Kraken": ("decided", "for"),
            "Court Fines Binance $10 Million Over Compliance Failures": ("decided", "against"),
            "Jury convicts Coinbase of fraud": ("decided", "against"),
            "Binance obtains $6.5 billion freezing order for stolen crypto": ("decided", "unknown"),
            "Kraken Settles With SEC Without Admitting Wrongdoing": ("settled", "settled"),
            "Kraken agrees to pay $30 million in SEC case": ("settled", "settled"),
        }
        for title, (stage, outcome) in rows.items():
            with self.subTest(title=title):
                v = verdict(title)
                self.assertEqual((v["category"], v["stage"], v["outcome"]), ("enforcement", stage, outcome))
        self.assertIn("dismissed", general.stage_label("decided", "for"))
        self.assertIn("against", general.stage_label("decided", "against"))
        self.assertIn("not a finding of wrongdoing", general.stage_label("settled", "settled"))
        self.assertEqual(general.stage_class("enforcement", "alleged"), "provisional")

    def test_an_excerpt_never_gives_a_final_stage(self):
        # the headline has no stage word; the excerpt mentions "approved" and "blocked" in passing
        v = verdict("SEC and the custody rule for crypto firms",
                    "Rules approved last year were blocked by a court; the agency may revisit them.")
        self.assertEqual((v["category"], v["stage"]), ("regulation", "proposed"))
        v = verdict("Kraken and the stock-trading licence", "The firm, which launched in 2011, plans to apply.", sid="theblock",
                    path="news/business/x")
        self.assertIn(v.get("stage"), (None, "announced"))
        self.assertEqual(general.stage_of("launch", "Kraken stock trading service", "It went live on Monday.")[0], "unstated")
        self.assertEqual(general.stage_of("launch", "Kraken stock trading service", "It will go live next year.")[0], "announced")

    def test_a_final_headline_with_a_pending_excerpt_is_provisional(self):
        # the outlet's headline says "Issues Decree"; its own excerpt says the measure still waits for a vote
        v = verdict("Spain Issues Decree to Allow Temporary Crypto Account Freezes",
                    "The measure, scheduled for Jan. 25 pending a vote in Congress, would let the unit freeze accounts.")
        self.assertEqual((v["category"], v["stage"], v["stageField"]), ("regulation", "advanced", "excerpt"))
        self.assertIn("pending a vote", v["stageClause"])
        v = verdict("Kraken acquires FixturePay", "The deal is subject to regulatory approval and is expected to close in March.")
        self.assertEqual((v["category"], v["stage"]), ("company", "announced"))
        v = verdict("Kraken acquires FixturePay", "The deal closed on Monday, the exchange said in a statement.")
        self.assertEqual((v["category"], v["stage"]), ("company", "completed"))

    def test_defaults_are_the_least_final_stage(self):
        for category, stage in general.DEFAULT_STAGE.items():
            self.assertIn(stage, general.PROVISIONAL[category])
            self.assertEqual(general.stage_of(category, "Xyz")[0], stage)

    def test_company_rumours_are_the_stage_reported(self):
        for title in ("Kraken in Talks to Acquire Derivatives Platform", "Binance Weighs Sale of Stake to Sovereign Fund",
                      "Tether Exploring $20 Billion Raise, Example Wire Reports", "Ripple Nears Deal for Stablecoin Platform"):
            with self.subTest(title=title):
                v = verdict(title, sid="theblock", path="news/deals/x")
                self.assertEqual((v["category"], v["stage"]), ("company", "reported"))
                self.assertTrue(v["flags"]["rumour"])


class Rumours(unittest.TestCase):
    def test_rumour_phrases(self):
        for text in ("Coinbase Is Buying Deribit for $2.9 Billion: Report", "Kraken in talks to acquire X", "X is exploring a sale",
                     "X weighs IPO", "people with knowledge of the matter said", "citing people familiar with the matter",
                     "according to a Bloomberg report", "according to local media", "an internal memo shows",
                     "a person close to the company said", "X nears deal", "X poised to file", "X expected to announce a deal",
                     "sources close to the matter", "anonymous sources", "Tether Exploring $20 Billion Raise, Bloomberg Reports",
                     "SEC to Drop Case Against Exchange, Fox Business Reports", "the exchange is reportedly preparing a listing"):
            with self.subTest(text=text):
                self.assertTrue(general.RUMOUR.search(text) or general.RUMOUR_DEAL.search(text))
        # a filing and the acting side's own statement are on the record, not rumours
        for text in ("per a filing with the regulator", "The exchange said in a statement that it had bought the firm",
                     "according to the complaint", "Kraken acquires derivatives platform"):
            with self.subTest(text=text):
                self.assertFalse(general.RUMOUR.search(text) or general.RUMOUR_DEAL.search(text))
                self.assertTrue(general.ON_RECORD.search(text) or "acquires" in text)

    def test_deal_talk_is_a_rumour_only_in_a_business_story(self):
        # "weighs" and "explores" are how outlets say a regulator is at the proposal stage: no rumour there
        for title in ("Japan weighs tighter oversight of DeFi, self-custodial wallets",
                      "Bank of Japan explores stablecoin rules for banks"):
            with self.subTest(title=title):
                v = verdict(title)
                # weighing or exploring is "under consideration", not a proposal (audit 2026-11-28)
                self.assertEqual((v["category"], v["stage"], v["flags"]["rumour"]), ("regulation", "considered", False))
        self.assertTrue(verdict("Binance Weighs Sale of Stake to Sovereign Fund", sid="theblock", path="news/deals/x")["flags"]["rumour"])
        # a headline that ends with its source is a relayed report: it never votes
        self.assertTrue(verdict("SEC set to approve custody rule for crypto firms: FT")["flags"]["rumour"])

    def test_a_rumour_in_the_excerpt_keeps_the_item_from_voting(self):
        v = verdict("Kraken acquires derivatives platform in $1.5 billion deal",
                    "The deal has not been announced; two people with knowledge of the talks described the terms.",
                    sid="theblock", path="news/deals/x")
        self.assertTrue(v["flags"]["rumour"])


class Names(unittest.TestCase):
    """Fail closed: a capitalised word where a headline puts a name, that no list knows, is a person's."""

    BARE_SURNAMES = (
        "Sampleton-Fixture Appeals Fraud Conviction",
        "Vexley Faces SEC Probe Over Token Promotion",
        "Quorrin Conviction Overturned in Kraken Case",
        "Dunmarsh Pardoned in Binance Case",
        "Stone Sues Kraken Over Wealth Disclosure",          # a surname that is also an ordinary word
        "Halvek Defends Record at Senate Hearing",
        "Marrowby Signs Stablecoin Bill Into Law",
        "Tessaly Introduces Bitcoin Reserve Bill",
        "Brightwater: Coinbase Will Not Back Senate Bill",
        "Frost Verdict Leaves Tornado Cash Developers Uneasy",
        "Okonjo Released From Dutch Jail Pending Appeal",
        "Hartwell Pardoned by Marrowby, Returns to BitMEX",
        "Ellingsworth Gets 12 Years for Celsius Fraud",
    )

    def test_a_bare_surname_is_never_exported(self):
        for title in self.BARE_SURNAMES:
            with self.subTest(title=title):
                block, links, private = collect({"wire": [item(title, "The story continues on Tuesday.")]})
                text = json.dumps(block, ensure_ascii=False)
                surname = title.split()[0].rstrip(":")
                self.assertNotIn(surname, text)
                self.assertNotIn(surname.lower(), text.lower().replace("stone", "").replace("frost", "")
                                 if surname in ("Stone", "Frost") else text.lower())
                self.assertNotIn("Marrowby", text)
                self.assertNotIn(title, text)
                # held for the owner, or its wording withheld: never a candidate that carries the outlet's words
                for story in block["stories"]:
                    self.assertTrue(story["personRisk"])
                    self.assertTrue(story["headline"]["generated"])
                    self.assertTrue(all(s["textWithheld"] and s["title"] == story["title"] and s["excerpt"] == ""
                                        for s in story["sources"]))
                self.assertLessEqual(block["counts"]["candidates"] + block["counts"]["held"], 1)

    def test_all_thirteen_headlines_in_one_run(self):
        items = [item(t, "The story continues.", when=f"2026-11-24T{i:02d}:00:00Z") for i, t in enumerate(self.BARE_SURNAMES)]
        block, links, private = collect({"wire": items})
        text = json.dumps(block, ensure_ascii=False)
        for title in self.BARE_SURNAMES:
            self.assertNotIn(title.split()[0].rstrip(":"), text.replace("Stone", "Stone") if False else text)
        self.assertEqual(block["counts"]["confirmed"], 0)

    def test_the_unresolved_name_is_redacted_in_every_other_item(self):
        # the second headline has the name where no rule looks for one (Title Case, no legal or speech word next to it)
        second = "Kraken Opens Custody Service Despite Vexley Criticism"
        self.assertEqual(general.read_names(second, "", category="launch").unresolved, [])
        block, _, _ = collect({
            "wire": [item("Vexley Sues Kraken Over Wealth Disclosure", when="2026-11-24T08:00:00Z")],
            "ledger": [item(second, "The exchange said in a statement that Vexley had no claim.", sid="ledger")],
        })
        text = json.dumps(block, ensure_ascii=False)
        self.assertNotIn("Vexley", text)
        story = block["stories"][0]
        self.assertEqual(story["sources"][0]["title"], "Kraken Opens Custody Service Despite [named person] Criticism")
        self.assertIn(safety.PERSON, story["sources"][0]["excerpt"])

    def test_known_names_and_ordinary_words_are_not_people(self):
        for title, category in (
                ("Justice Department Moves to Forfeit $1.1B in USDC From North Korea's Binance Hack", "enforcement"),
                ("Stellar's Bell Upgrade Goes Live With Smart-Account Tools", "launch"),
                ("ECB Approves Wider Tokenized Collateral Access for 2027", "regulation"),
                ("Senate Banking Committee Approves Crypto Market Structure Bill", "regulation"),
                ("South Korea proposes ending 2017 ICO ban to boost jobs and onshore crypto investment", "regulation"),
                ("JPMorgan, HSBC and StoneX complete first digital gold trades in London", "company"),
                ("SEC Staff Give Molecule No-Action Relief for Token Sales", "regulation"),
                ("Hong Kong Gazettes Bill to Expand Crypto Licensing", "regulation"),
                ("Kraken’s Krak plans early 2027 launch of US credit cards", "launch"),
                ("OKX, ICE launch 113 tokenized assets despite issuer objections", "launch"),
                ("Ex-FTX executives join Kraken board", "company")):
            with self.subTest(title=title):
                names = general.read_names(title, "", category=category)
                self.assertEqual(names.unresolved, [])
                self.assertFalse(names.lead_person)

    def test_actors_come_from_lists_or_from_organisation_evidence(self):
        names = general.read_names("Stellar's Bell Upgrade Goes Live With Smart-Account Tools", "", category="launch")
        self.assertEqual([o[0] for o in names.orgs], ["Stellar"])
        names = general.read_names("Justice Department Moves to Forfeit $1.1B in USDC From North Korea's Binance Hack", "",
                                   category="enforcement")
        self.assertEqual(([a[0] for a in names.authorities], [o[0] for o in names.orgs]), (["DOJ"], ["Binance"]))
        # a coin's name is not an actor
        names = general.read_names("Kraken adds support for Ethereum staking in Europe", "", category="launch")
        self.assertEqual([o[0] for o in names.orgs], ["Kraken"])
        # an ordinary-word name counts only where the headline writes it as the name
        names = general.read_names("Regulators Signal Tougher Stance on Stablecoin Issuers", "", category="regulation")
        self.assertEqual(names.orgs, [])
        # evidence: a descriptor, an organisation word, a domain
        names = general.read_names("FixtureSwap opens custody service", "Crypto exchange FixtureSwap said customers can sign up.",
                                   category="launch")
        self.assertEqual((names.unresolved, names.evidenced), ([], ["FixtureSwap"]))
        names = general.read_names("Fixturia Labs opens custody service", "", category="launch")
        self.assertEqual((names.unresolved, names.evidenced), ([], ["Fixturia Labs"]))
        names = general.read_names("Fixture.fun opens custody service", "", category="launch")
        self.assertEqual(names.unresolved, [])
        # no evidence: the word stays unresolved, whatever its shape
        for title in ("Fixturia opens custody service", "FixtureSwap opens custody service", "Fixturia Partners With Kraken on Custody"):
            with self.subTest(title=title):
                self.assertTrue(general.read_names(title, "", category="launch").unresolved)
        # "the firm <Name> founded" is a person's firm, not evidence
        self.assertTrue(general.read_names("Vexley opens custody service", "The firm Vexley founded said it was ready.",
                                           category="launch").unresolved)

    def test_evidenced_actors_are_not_known_actors(self):
        block, _, _ = collect({"wire": [item("FixtureSwap opens custody service for banks",
                                             "Crypto exchange FixtureSwap said in a statement that customers can sign up.")]})
        story = block["stories"][0]
        self.assertEqual((story["actors"], story["actorsKnown"], story["personRisk"]), (["FixtureSwap"], False, False))
        self.assertIn("an actor is not a known organisation", story["shortReady"]["missing"])
        block, _, _ = collect({"wire": [item("Kraken opens custody service for banks")]})
        story = block["stories"][0]
        self.assertEqual((story["actors"], story["actorsKnown"]), (["Kraken"], True))

    def test_roles_stay_and_names_go(self):
        block, _, _ = collect({"wire": [item("SEC Chair Paul Sampleton Unveils Token Safe Harbor Rule",
                                             "Coinbase chief executive Brian Sampleton welcomed the rule.")]})
        text = json.dumps(block, ensure_ascii=False)
        self.assertNotIn("Sampleton", text)
        story = block["stories"][0]
        self.assertIn("SEC Chair", story["sources"][0]["title"])
        self.assertEqual(story["actors"], ["SEC"])

    def test_a_story_led_by_a_person_is_held(self):
        for title in ("Tessaly Introduces Bitcoin Reserve Bill", "Brightwater: Coinbase Will Not Back Senate Bill",
                      "Marrowby Signs Stablecoin Bill Into Law"):
            with self.subTest(title=title):
                block, _, private = collect({"wire": [item(title)]})
                self.assertEqual([h["reason"] for h in block["held"]], ["person-subject"])
                self.assertEqual(block["stories"], [])

    def test_wording_is_withheld_when_one_outlet_leads_with_a_person(self):
        block, _, private = collect({
            "wire": [item("Halvek: Kraken to open custody arm for banks", "The exchange announced the plan in a statement.")],
            "ledger": [item("Kraken plans custody arm for banks", "The exchange said in a statement that banks are first.",
                            sid="ledger", when="2026-11-24T11:00:00Z")],
        })
        story = block["stories"][0]
        self.assertEqual((story["status"], story["personRisk"], story["actors"]), ("confirmed", True, ["Kraken"]))
        self.assertTrue(all(s["title"] == story["title"] and s["excerpt"] == "" for s in story["sources"]))
        self.assertTrue(story["headline"]["generated"])
        self.assertEqual({f["quote"] for f in story["facts"]}, {story["title"]})
        self.assertFalse(story["shortReady"]["ready"])
        self.assertNotIn("Halvek", json.dumps(block))
        # the wording is kept for the owner, outside the committed file
        self.assertEqual(len(private["wordingWithheld"][story["id"]]), 2)
        # public copy, spec 2.5: a neutral counter per run, never a hash of the members' links (old form
        # "g-2026-11-24-company-<6 hex>"); personRisk never vets the actors
        self.assertRegex(story["id"], r"^g-2026-11-24-company-w20261124-\d+$")
        self.assertNotRegex(story["id"], r"^g-2026-11-24-company-[0-9a-f]{6}$")
        self.assertFalse(story["actorsVetted"])

    def test_links_are_withheld_with_the_wording(self):
        """An outlet's slug repeats its headline. A name of two-letter words is not a slug word the link check can
        match, so a story whose wording is withheld exports no article link at all: the outlet's address, a reference
        and, for the owner, the link in the withheld-links record."""
        block, links, private = collect({
            "wire": [item("Xu Li: Kraken to open custody arm for banks", "The exchange announced the plan in a statement.",
                          path="news/kraken-custody-arm-banks-approval-xu-li")],
            "ledger": [item("Kraken plans custody arm for banks", "The exchange said in a statement that banks are first.",
                            sid="ledger", when="2026-11-24T11:00:00Z", path="news/kraken-plans-custody-arm-xu-li-says")],
        })
        story = block["stories"][0]
        self.assertTrue(story["personRisk"])
        text = json.dumps(block, ensure_ascii=False).lower()
        self.assertNotIn("xu-li", text)
        self.assertNotIn("xu li", text)
        self.assertEqual(len(story["sources"]), 2)
        for entry in story["sources"] + story["facts"]:
            self.assertEqual(entry["urlWithheld"], "names a person")
            self.assertRegex(entry["url"], r"^https://(wire|ledger)\.example\.invalid/$")
            self.assertEqual(links[entry["urlRef"]].rsplit("-", 2)[-2:][0] in ("xu", "li"), True)
        self.assertEqual(sorted(links.values()), [
            "https://ledger.example.invalid/news/kraken-plans-custody-arm-xu-li-says",
            "https://wire.example.invalid/news/kraken-custody-arm-banks-approval-xu-li"])
        # a story whose wording is not withheld keeps its links
        block, links, _ = collect({"wire": [item("Kraken to open custody arm for banks",
                                                 "The exchange announced the plan in a statement.")]})
        self.assertEqual([("urlWithheld" in s, s["url"].startswith("https://wire.example.invalid/kraken-"))
                          for s in block["stories"][0]["sources"]], [(False, True)])
        self.assertEqual(links, {})


class Parties(unittest.TestCase):
    """A legal action is a candidate only when a known organisation is its party and no person is."""

    def held(self, title, excerpt=""):
        block, _, _ = collect({"wire": [item(title, excerpt)]})
        self.assertEqual(block["stories"], [], title)
        return [h["reason"] for h in block["held"]]

    def test_people_by_description_are_held(self):
        for title in ("DOJ Charges Brothers Over $25M Crypto Exploit", "Tornado Cash Dev Found Guilty on One Count",
                      "Ex-FTX Exec Sentenced to Seven Years", "SEC Sues Crypto YouTuber Over Token Promotion",
                      "Couple Pleads Guilty in Bitfinex Laundering Case", "Crypto Mogul Extradited to US to Face Fraud Charges",
                      "Czech Authorities Charge 15 Over $12M Unlicensed Crypto Casino",
                      "Fraudsters Used Fake Crypto Exchanges to Steal $37 Million, SEC Alleges",
                      "Delhi Police Arrest Four in Fraud Case Involving 4,985 USDT"):
            with self.subTest(title=title):
                self.assertIn(self.held(title)[0], ("person-target", "no-known-organisation"))

    def test_no_known_organisation_as_the_party_is_held(self):
        for title in ("SEC Sues Crypto Lender Over Unregistered Securities Offering",
                      "Europol Traces $28M in Crypto Behind Europe's Illegal Streaming Industry",
                      "Jury Acquits Exchange of Fraud Charges",
                      # the organisation names an event or a place, it is not the party
                      "Justice Department Moves to Forfeit $1.1B in USDC From North Korea's Binance Hack",
                      "DOJ seeks about $1B in USDC from Binance hack"):
            with self.subTest(title=title):
                self.assertEqual(self.held(title), ["no-known-organisation"])

    def test_a_known_organisation_as_the_party_is_a_candidate(self):
        for title in ("SEC Sues Coinbase Over Staking Program", "Court Fines Binance $10 Million Over Compliance Failures",
                      "Judge Dismisses SEC Lawsuit Against Kraken", "Kraken Settles With SEC for $30 Million",
                      "California court terminates lawsuit against Coinbase over TerraUSD purchases",
                      "Binance obtains $6.5 billion freezing order for stolen crypto"):
            with self.subTest(title=title):
                block, _, _ = collect({"wire": [item(title)]})
                self.assertEqual(block["held"], [])
                story = block["stories"][0]
                self.assertEqual(story["category"], "enforcement")
                self.assertIn(general.NOTE_IDENTIFY, story["notes"])
                self.assertIn(story["outcome"], ("pending", "for", "against", "settled", "unknown"))

    def test_the_title_never_guesses_the_role(self):
        block, _, _ = collect({"wire": [item("SEC Sues Coinbase Over Staking Program")]})
        self.assertEqual(block["stories"][0]["title"],
                         "SEC: legal action involving Coinbase, alleged (not decided by a court) (developing)")
        block, _, _ = collect({"wire": [item("Judge Dismisses SEC Lawsuit Against Kraken")]})
        story = block["stories"][0]
        self.assertIn("decided for the defending party", story["title"])
        self.assertIn(general.NOTE_FOR, story["notes"])
        block, _, _ = collect({"wire": [item("Kraken Settles With SEC for $30 Million")]})
        self.assertIn(general.NOTE_SETTLED, block["stories"][0]["notes"])


class Stories(unittest.TestCase):
    def ids(self, block):
        return [(s["id"], sorted(e["id"] for e in s["sources"])) for s in block["stories"]]

    def test_one_story_from_outlets_that_share_an_organisation(self):
        block, _, _ = collect({
            "wire": [item("Kraken opens custody service for banks", "The exchange announced the service in a statement.")],
            "ledger": [item("Kraken launches bank custody service in Europe", sid="ledger", when="2026-11-24T12:00:00Z")],
            "post": [item("Kraken custody service for banks goes live", sid="post", when="2026-11-24T13:00:00Z")],
        })
        # one story; decision D6: a news story has no structured organisation record, so its id is neutral
        self.assertEqual([sources for _id, sources in self.ids(block)], [["ledger", "post", "wire"]])
        self.assertRegex(block["stories"][0]["id"], r"^g-2026-11-24-launch-w20261124-\d+$")
        self.assertEqual((block["stories"][0]["actors"], block["stories"][0]["actorsVetted"]), (["Kraken"], False))

    def test_an_authority_or_a_country_alone_never_merges_two_reports(self):
        block, _, _ = collect({
            "wire": [item("SEC Sues Crypto Lender Over Unregistered Securities Offering"),
                     item("US Senators Propose Stablecoin Tax Bill", when="2026-11-24T11:00:00Z")],
            "ledger": [item("SEC Sues Token Issuer Over Unregistered Securities Offering", sid="ledger"),
                       item("US Lawmakers Propose Stablecoin Licensing Bill", sid="ledger", when="2026-11-24T11:30:00Z")],
        })
        self.assertEqual(block["counts"]["confirmed"], 0)
        self.assertEqual(block["counts"]["candidates"] + block["counts"]["held"], 4)
        self.assertTrue(all(len(s["sources"]) == 1 for s in block["stories"]))
        a = general.read_names("SEC Sues Crypto Lender Over Unregistered Securities Offering", "", category="enforcement")
        self.assertEqual(a.orgs, [])

    def test_authority_only_stories_need_the_same_measure_or_a_distinctive_word(self):
        block, _, _ = collect({
            "wire": [item("South Korea proposes ending 2017 ICO ban to boost jobs")],
            "ledger": [item("South Korea Moves to Lift Its ICO Ban After Nearly a Decade", sid="ledger")],
        })
        self.assertEqual(len(block["stories"]), 1)
        self.assertEqual(block["stories"][0]["docRef"], "measure:south-korea:ico-ban")
        self.assertEqual(block["stories"][0]["status"], "confirmed")
        block, _, _ = collect({
            "wire": [item("South Korea proposes ending 2017 ICO ban to boost jobs")],
            "ledger": [item("South Korea approves spot ETF trading rules for brokers", sid="ledger")],
        })
        self.assertEqual(len(block["stories"]), 2)
        # the same authority, two topic words and the same figure: one story (and, with no known organisation as its
        # party, a held one: never a confirmation)
        block, _, _ = collect({
            "wire": [item("EU fines unnamed exchanges $28 million over reporting failures")],
            "ledger": [item("EU regulators fine exchanges $28 million over reporting failures", sid="ledger")],
        })
        self.assertEqual([(h["reason"], h["publishers"]) for h in block["held"]],
                         [("no-known-organisation", ["Example Wire", "Sample Ledger"])])
        self.assertEqual(block["stories"], [])

    def test_unmerged_reports_of_one_authority_point_at_each_other(self):
        # two measures of one country that share two topic words and nothing else: two stories, cross-referenced
        block, _, _ = collect({
            "wire": [item("Spain proposes stablecoin licence regime for banks")],
            "ledger": [item("Spain approves stablecoin custody guidance for banks", sid="ledger")],
        })
        self.assertEqual(len(block["stories"]), 2, "a country alone never merges two reports")
        a, b = block["stories"]
        self.assertEqual((a["relatedIds"], b["relatedIds"]), ([b["id"]], [a["id"]]))
        self.assertTrue(all(s["status"] == "developing" for s in block["stories"]), "and they never confirm each other")
        self.assertTrue(any("Possibly the same act" in n for n in a["notes"]))

    def test_a_launch_and_a_lawsuit_of_one_company_never_merge(self):
        block, _, _ = collect({
            "wire": [item("Kraken opens custody service for banks"),
                     item("SEC sues Kraken over custody service for banks", when="2026-11-24T11:00:00Z")],
        })
        self.assertEqual(sorted(s["category"] for s in block["stories"]), ["enforcement", "launch"])

    def test_two_rulings_on_one_company_are_two_stories(self):
        block, _, _ = collect({
            "wire": [item("Court fines Coinbase $5 million over disclosure failures", when="2026-11-22T09:00:00Z"),
                     item("Judge dismisses class action against Coinbase over staking rewards", when="2026-11-24T09:00:00Z")],
        })
        self.assertEqual(len(block["stories"]), 2)

    def test_an_old_item_never_makes_a_story_fresh(self):
        block, _, _ = collect({"wire": [item("Kraken opens custody service for banks", when="2026-10-22T09:00:00Z")]})
        self.assertEqual((block["stories"], block["counts"]["outsideWindow"]), ([], 1))
        block, _, _ = collect({"wire": [item("Kraken opens custody service for banks", when="2026-11-25T09:00:00Z")]})
        self.assertEqual((block["stories"], block["counts"]["excluded"]["undated"]), ([], 1))

    def test_same_dollar_figure_and_organisation(self):
        block, _, _ = collect({
            "wire": [item("FixtureBank secures $150 million loan from Kraken", "The bank FixtureBank said in a statement.")],
            "ledger": [item("Kraken extends $150M credit line to FixtureBank", sid="ledger")],
        })
        self.assertEqual(len(block["stories"]), 1)


class Status(unittest.TestCase):
    def one(self, by_sid, **kw):
        block, _, _ = collect(by_sid, **kw)
        self.assertEqual(len(block["stories"]), 1, [s["id"] for s in block["stories"]])
        return block["stories"][0], block

    def test_two_outlets_that_do_not_credit_each_other_confirm(self):
        story, block = self.one({
            "wire": [item("Court fines Coinbase $5 million over disclosure failures", "The judge ruled that the exchange must pay, court records show.")],
            "ledger": [item("Coinbase fined $5 million by court over disclosure failures", sid="ledger", when="2026-11-24T11:00:00Z")],
        })
        self.assertEqual(story["status"], "confirmed")
        self.assertEqual(story["statusReason"], "confirmed: 2+ unhedged outlets that do not credit each other: ledger, wire")
        self.assertNotIn("developing", story["title"])
        self.assertTrue(all(s["votes"] for s in story["sources"]))

    def test_an_outlet_that_credits_another_is_the_same_group(self):
        story, _ = self.one({
            "wire": [item("FixtureSwap acquires FixturePay in $40 million deal",
                          "Crypto exchange FixtureSwap said in a statement it had acquired payments firm FixturePay.")],
            "ledger": [item("FixtureSwap buys FixturePay for $40 million",
                            "Crypto exchange FixtureSwap has bought payments firm FixturePay, according to Example Wire.",
                            sid="ledger", when="2026-11-24T11:00:00Z")],
        })
        self.assertEqual(story["status"], "developing")
        self.assertIn("only 1 outlet group", story["statusReason"])
        self.assertIn("(developing)", story["title"])
        self.assertEqual([s.get("credits") for s in story["sources"]], ["example wire", None])

    def test_a_credit_the_radar_cannot_place_shares_one_group(self):
        story, _ = self.one({
            "wire": [item("Kraken acquires FixturePay in $40 million deal", "The deal closed, according to Fixture Business Daily.")],
            "ledger": [item("Kraken buys FixturePay for $40 million", "Kraken said in a statement, citing Fixture Morning Report.",
                            sid="ledger", when="2026-11-24T11:00:00Z")],
        })
        self.assertEqual(story["status"], "developing")
        self.assertEqual({s.get("credits") for s in story["sources"]}, {"unresolved"})
        # the acting organisation is never an origin: "according to the SEC" credits nobody
        story, _ = self.one({
            "wire": [item("SEC sues Coinbase over staking program", "According to the SEC, the program was not registered; "
                          "the complaint was filed on Tuesday.")],
            "ledger": [item("SEC Sues Coinbase Over Staking Program", "The regulator filed a complaint.", sid="ledger")],
        })
        self.assertEqual((story["status"], [s.get("credits") for s in story["sources"]]), ("confirmed", [None, None]))

    def test_a_company_or_legal_story_needs_an_on_record_source(self):
        story, _ = self.one({
            "wire": [item("Kraken acquires FixturePay in $40 million deal")],
            "ledger": [item("Kraken buys FixturePay for $40 million", sid="ledger")],
        })
        self.assertEqual(story["status"], "developing")
        self.assertIn("no outlet cites the acting organisation's own statement, a filing or a court record", story["statusReason"])
        story, _ = self.one({
            "wire": [item("Kraken acquires FixturePay in $40 million deal", "Kraken said in a statement that the deal had closed.")],
            "ledger": [item("Kraken buys FixturePay for $40 million", sid="ledger")],
        })
        self.assertEqual(story["status"], "confirmed")
        self.assertEqual(story["statusReason"], "confirmed: announced by the company, relayed by 2 outlets that do not credit each "
                                                "other: ledger, wire")
        self.assertTrue(any(n.startswith(general.NOTE_OWN_CLAIM) for n in story["notes"]))

    def test_the_stage_reported_is_never_confirmed(self):
        block, _, _ = collect({
            "wire": [item("Kraken considers buying FixturePay", "Kraken said in a statement it was looking at options.")],
            "ledger": [item("Kraken considers FixturePay purchase", sid="ledger")],
        })
        self.assertEqual((block["stories"], {h["reason"] for h in block["held"]}), ([], {"rumour-only"}))
        # one outlet reports the talk, another the announcement: a candidate, never confirmed while the stage is reported
        story, _ = self.one({
            "wire": [item("Kraken considers FixturePay purchase", "Payments firm FixturePay declined to comment.",
                          when="2026-11-24T11:00:00Z")],
            "ledger": [item("Kraken announces FixturePay purchase, to close the deal in March", "Kraken announced the purchase.",
                            sid="ledger", when="2026-11-24T10:00:00Z")],
        })
        self.assertEqual((story["stage"], story["status"]), ("reported", "developing"))
        self.assertIn("a report is never confirmed", story["statusReason"])

    def test_rumours_tier_c_and_hedged_headlines_never_vote(self):
        block, _, _ = collect({"ledger": [item("Kraken in talks to buy FixturePay, sources say", sid="ledger")]})
        self.assertEqual([h["reason"] for h in block["held"]], ["rumour-only"])
        block, _, _ = collect({"post": [item("Kraken opens custody service for banks", sid="post")]})
        self.assertEqual([h["reason"] for h in block["held"]], ["tier-c-only"])
        story, _ = self.one({
            "wire": [item("Kraken opens custody service for banks", "Kraken announced the service.")],
            "ledger": [item("Kraken reportedly opens custody service for banks", sid="ledger")],
            "post": [item("Kraken custody service for banks opens", sid="post")],
        })
        self.assertEqual(story["status"], "developing")
        self.assertEqual({s["id"]: s["votes"] for s in story["sources"]}, {"wire": True, "ledger": False, "post": False})
        self.assertIn("tier C adds nothing", story["score"]["factors"]["outlets"]["reason"])

    def test_a_stage_disagreement_is_developing_and_takes_the_least_final_stage(self):
        story, _ = self.one({
            "wire": [item("Kraken plans custody service for banks", "Kraken announced the plan.")],
            "ledger": [item("Kraken launches custody service for banks", sid="ledger", when="2026-11-24T11:00:00Z")],
        })
        self.assertEqual((story["stage"], story["stageClass"], story["status"]), ("announced", "provisional", "developing"))
        self.assertIn("sources disagree on the stage", story["stageNote"])
        self.assertIn("sources disagree on the stage", story["shortReady"]["missing"])

    def test_a_walk_back_returns_a_story_to_developing(self):
        story, _ = self.one({
            "wire": [item("Kraken acquires FixturePay in $40 million deal", "Kraken said in a statement that the deal had closed.")],
            "ledger": [item("Kraken denies the report that it acquires FixturePay in $40 million deal", sid="ledger",
                            when="2026-11-24T12:00:00Z")],
        })
        self.assertEqual(story["status"], "developing")
        self.assertIn("walks the report back", story["statusReason"])
        # a defendant who denies the allegations walks nothing back
        story, _ = self.one({
            "wire": [item("SEC sues Coinbase over staking program", "Coinbase denies the allegations, according to the complaint.")],
            "ledger": [item("SEC Sues Coinbase Over Staking Program", sid="ledger")],
        })
        self.assertEqual(story["status"], "confirmed")

    def test_a_decision_two_outlets_read_differently(self):
        story, _ = self.one({
            "wire": [item("Court dismisses SEC lawsuit against Coinbase", "The ruling was published on Tuesday, court records show.")],
            "ledger": [item("Court rules against Coinbase in SEC lawsuit", sid="ledger")],
        })
        self.assertEqual((story["outcome"], story["status"]), ("unknown", "developing"))
        self.assertIn("who the decision favours", story["stageNote"])


class FiguresAndFacts(unittest.TestCase):
    def story(self, *items):
        block, _, _ = collect({"wire": list(items)})
        return block["stories"][0]

    def test_a_figure_has_a_role_and_a_qualifier_and_is_never_a_loss(self):
        story = self.story(item("SEC sues Kraken over staking program",
                                "The regulator is seeking a $30 million penalty, according to the complaint."))
        self.assertEqual([(f["amount"], f["currency"], f["role"], f["qualifier"], f["field"]) for f in story["figures"]],
                         [(30e6, "USD", "fine", "sought", "excerpt")])
        self.assertNotIn("reportedLosses", story)
        story = self.story(item("Court fines Coinbase $5 million over disclosure failures"))
        self.assertEqual([(f["role"], f["qualifier"]) for f in story["figures"]], [("fine", None)])
        story = self.story(item("Kraken agrees to pay $30 million to settle SEC case"))
        self.assertEqual([(f["role"], f["qualifier"]) for f in story["figures"]], [("settlement", "agreed")])
        story = self.story(item("Court orders Binance to pay up to $10 million"))
        self.assertEqual([f["qualifier"] for f in story["figures"]], ["ordered"])
        story = self.story(item("Robinhood co-leads $5 million seed round for onchain trading platform Rialto"))
        self.assertEqual([(f["role"], f["amount"]) for f in story["figures"]], [("raise", 5e6)])

    def test_a_figure_keeps_how_exact_the_source_is(self):
        """"Nearly" is not "at least" and "about" is neither a floor nor a ceiling: each sense keeps its own label."""
        cases = (("approximately", "about"), ("about", "about"), ("roughly", "about"), ("an estimated", "about"),
                 ("nearly", "nearly"), ("almost", "nearly"), ("just under", "nearly"),
                 ("at least", "at least"), ("more than", "more than"), ("over", "more than"),
                 ("up to", "up to"), ("as much as", "up to"), ("less than", "less than"))
        for words, bound in cases:
            story = self.story(item("Kraken opens tokenized fund for Hong Kong clients",
                                    f"Kraken said the fund launched with {words} $100 million in assets."))
            self.assertEqual([(f["amount"], f["bound"]) for f in story["figures"]], [(100e6, bound)], words)
        story = self.story(item("Kraken opens tokenized fund for Hong Kong clients",
                                "Kraken said the fund launched with $100 million in assets."))
        self.assertEqual([f["bound"] for f in story["figures"]], [None])
        # the two are independent: an order (how firm) with a ceiling (how exact)
        story = self.story(item("Court orders Binance to pay up to $10 million"))
        self.assertEqual([(f["qualifier"], f["bound"]) for f in story["figures"]], [("ordered", "up to")])
        # "over" after the amount is a reason, not a bound
        story = self.story(item("Court fines Coinbase $5 million over disclosure failures"))
        self.assertEqual([(f["qualifier"], f["bound"]) for f in story["figures"]], [(None, None)])

    def test_valuations_prices_and_coin_amounts_are_not_figures(self):
        story = self.story(item("Kraken raises funding for custody arm", "The round values the firm at $1 billion, a valuation "
                                "that doubled in a year."))
        self.assertEqual(story["figures"], [])
        self.assertTrue(any("discusses prices or market moves" in n for n in story["notes"]))
        story = self.story(item("Kraken to shut down futures platform", "Kraken will close the platform, where it once handled "
                                "over $500 million in daily trades."))
        self.assertEqual(story["figures"], [])

    def test_every_quote_is_in_the_stored_text(self):
        block, _, _ = collect({
            "wire": [item("Court fines Coinbase $5 million over disclosure failures", "The judge ruled that the exchange must "
                          "pay $5 million within 30 days, court records show.")],
            "ledger": [item("Coinbase fined $5 million by court over disclosure failures", "Coinbase was ordered to pay.",
                            sid="ledger")],
        })
        for story in block["stories"]:
            stored = {(s["id"], s["url"]): s for s in story["sources"]}
            self.assertLessEqual(len(story["facts"]), general.MAX_FACTS)
            for fact in story["facts"]:
                entry = stored[(fact["sourceId"], fact["url"])]
                self.assertIn(fact["quote"], entry["title"] if fact["field"] == "title" else entry["excerpt"])
                self.assertEqual(safety.check_generated(fact["text"].split(":")[0]), [])
            for fig in story["figures"]:
                entry = stored[(fig["by"], fig["url"])]
                self.assertIn(fig["quote"], entry["title"] if fig["field"] == "title" else entry["excerpt"])
            self.assertTrue(any("stage" in f["text"] for f in story["facts"]))

    def test_a_story_without_a_dated_act_says_so(self):
        story = self.story(item("Kraken opens custody service for banks"))
        self.assertEqual(story["timing"], {"stated": False})
        self.assertIn(general.NOTE_NO_TIME, story["notes"])
        story = self.story(item("Kraken opens custody service for banks", "The service went live on Tuesday."))
        self.assertTrue(story["timing"]["stated"])
        self.assertIn("on Tuesday", story["timing"]["quote"])
        self.assertNotIn(general.NOTE_NO_TIME, story["notes"])

    def test_a_companys_own_claims_are_flagged(self):
        story = self.story(item("FixtureChain Labs launches network", "The network is the fastest and is fully backed, FixtureChain "
                                "Labs said in a statement."))
        note = next(n for n in story["notes"] if n.startswith(general.NOTE_OWN_CLAIM))
        self.assertIn("fastest", note)
        self.assertIn("fully backed", note)


class Score(unittest.TestCase):
    def test_weights_and_factors(self):
        self.assertEqual(sum(general.WEIGHTS.values()), 100)
        block, _, _ = collect({"wire": [item("SEC approves custody rule for crypto customers")]})
        story = block["stories"][0]
        self.assertEqual(set(story["score"]["factors"]), {"importance", "outlets", "recency", "reach", "novelty"})
        self.assertNotIn("loss", story["score"]["factors"])
        self.assertAlmostEqual(story["score"]["total"], sum(f["points"] for f in story["score"]["factors"].values()), delta=0.11)
        f = story["score"]["factors"]
        self.assertEqual((f["importance"]["value"], f["recency"]["value"], f["novelty"]["value"]), (0.9, 1.0, 1.0))
        self.assertEqual(f["outlets"]["value"], 0.25)
        self.assertEqual(story["reach"]["value"], 1.0, "a passed rule in a large jurisdiction with a user cue")
        self.assertEqual(story["jurisdictions"], ["US"])

    def test_a_figure_never_changes_the_score(self):
        a, _, _ = collect({"wire": [item("Court fines Coinbase $5 million over disclosure failures")]})
        b, _, _ = collect({"wire": [item("Court fines Coinbase $5 billion over disclosure failures")]})
        self.assertEqual(a["stories"][0]["score"]["total"], b["stories"][0]["score"]["total"])

    def test_importance_follows_the_stage(self):
        totals = {}
        for title in ("SEC proposes custody rule for crypto firms", "SEC approves custody rule for crypto firms"):
            block, _, _ = collect({"wire": [item(title)]})
            totals[block["stories"][0]["stage"]] = block["stories"][0]["score"]["factors"]["importance"]["value"]
        self.assertLess(totals["proposed"], totals["passed"])

    def test_the_short_bar(self):
        block, _, _ = collect({"wire": [item("Kraken opens custody service for banks")]})
        missing = block["stories"][0]["shortReady"]["missing"]
        self.assertEqual(missing, ["not confirmed", "fewer than 2 independent outlets", "no source says who it affects"])
        block, _, _ = collect({
            "wire": [item("Kraken opens custody service for customers", "Kraken announced the service.")],
            "ledger": [item("Kraken launches custody service for retail customers", sid="ledger")],
        })
        self.assertEqual(block["stories"][0]["shortReady"], {"ready": True, "missing": []})


class OfflineRun(unittest.TestCase):
    """The recorded fixtures (fixtures/general/*.xml, fixtures/protos.xml) through the whole pipeline."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.cache = os.path.join(cls.tmp.name, "cache")
        cls.doc, cls.json_path, cls.md_path = pipeline.run_collect(
            RUN_DATE, offline=True, out_dir=os.path.join(cls.tmp.name, "out"), cache_dir=cls.cache, sources_path=SOURCES,
            fixtures_dir=FIXTURES, log=lambda m: None)
        cls.block = cls.doc["general"]

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def story(self, story_id):
        return next(s for s in self.block["stories"] if s["id"] == story_id)

    def withheld_story(self, actors, old_id):
        """Public copy, spec 2.5: a story whose actors do not all vet (a place, an agency or a name the news gate's
        allowlist does not list as an organisation, protocol, security firm or chain) has a neutral id; the old
        name-bearing id is gone."""
        story = next(s for s in self.block["stories"] if s["actors"] == actors)
        self.assertFalse(story["actorsVetted"])
        self.assertRegex(story["id"], r"^g-\d{4}-\d{2}-\d{2}-(?:regulation|enforcement|launch|company)-w20261124-\d+$")
        ids = {s["id"] for s in self.block["stories"]} | {h["id"] for h in self.block["held"]}
        self.assertNotIn(old_id, ids)
        return story

    def test_block_shape(self):
        self.assertEqual(set(self.block), {"schema", "lane", "window", "rules", "history", "counts", "sources", "top", "stories",
                                           "singles", "held", "corrections"})
        self.assertEqual((self.block["schema"], self.block["lane"]), ("zoora-security/radar-general@1", "general"))
        self.assertEqual(self.block["window"]["freshFrom"], self.doc["window"]["freshFrom"])
        counts = self.block["counts"]
        self.assertEqual(counts["sources"], 10)
        self.assertEqual(counts["items"], sum(r["items"] for r in self.block["sources"]))
        self.assertEqual(counts["kept"] + sum(counts["excluded"].values()), counts["items"])
        self.assertEqual(counts["candidates"], len(self.block["stories"]) + len(self.block["singles"]))
        self.assertEqual(counts["confirmed"] + counts["developing"], counts["candidates"])
        self.assertEqual(counts["held"], len(self.block["held"]))
        self.assertLessEqual(set(general.EXCLUSION_REASONS), set(counts["excluded"]))
        self.assertEqual(self.block["top"], [s["id"] for s in self.block["stories"]][:general.TOP_N])
        scores = [s["score"]["total"] for s in self.block["stories"]]
        self.assertEqual(scores, sorted(scores, reverse=True))

    def test_story_schema(self):
        keys = {"id", "lane", "category", "categoryLabel", "stage", "stageLabel", "stageClass", "stageNote", "stageHistory",
                "title", "headline", "actors", "actorsKnown", "personRisk", "jurisdictions", "docRef", "dateUtc", "timing",
                "status", "statusReason", "sources", "facts", "figures", "notes", "relatedIncidentIds", "relatedIds", "followUp",
                "firstRadarDate", "reach", "keys", "score", "shortReady"}
        for story in self.block["stories"]:
            with self.subTest(story=story["id"]):
                self.assertLessEqual(keys, set(story))
                self.assertFalse([k for k in story if k.startswith("_")])
                self.assertRegex(story["id"], r"^g-\d{4}-\d{2}-\d{2}-[a-z0-9-]+$")
                self.assertIn(story["category"], general.CATEGORIES)
                self.assertIn(story["stage"], general.STAGE_ORDER[story["category"]])
                self.assertIn(story["status"], ("confirmed", "developing"))
                self.assertEqual("(developing)" in story["title"], story["status"] == "developing")
                self.assertNotIn("reportedLosses", story)
                self.assertEqual("outcome" in story, story["category"] == "enforcement")
                for entry in story["sources"]:
                    self.assertLessEqual({"id", "url", "title", "excerpt", "publishedUtc", "tier", "publisher", "kind", "lane",
                                          "category", "stage", "votes", "citeAs"}, set(entry))
                    self.assertEqual(entry["lane"], "general")
                    self.assertLessEqual(len(entry["excerpt"]), 280)
                    self.assertRegex(entry["citeAs"], r"^.+ article, \d{4}-\d{2}-\d{2}$")
                    self.assertNotIn("categories", entry)

    def test_the_recorded_stories(self):
        # "South Korea" is a place: places never vet an actor (rule 1 uses organisations, protocols, security firms and
        # chains only)
        korea = self.withheld_story(["South Korea"], "g-2026-11-24-south-korea-regulation")
        self.assertEqual((korea["status"], korea["stage"], korea["title"]),
                         ("confirmed", "proposed", "South Korea: rule or law change, proposed (not passed)"))
        self.assertEqual(korea["statusReason"], "confirmed: 2+ unhedged outlets that do not credit each other: coindesk, decrypt")
        self.assertEqual(sorted(s["id"] for s in korea["sources"]), ["coindesk", "cryptonews", "decrypt"])
        self.assertTrue(any("token-sale or yield wording" in n for n in korea["notes"]))
        # D6: an allowlisted actor of a news story is never vetted (no structured organisation record): neutral id
        blackrock = self.withheld_story(["BlackRock"], "g-2026-11-24-blackrock-launch")
        self.assertEqual((blackrock["status"], blackrock["stage"], blackrock["actors"]), ("confirmed", "live", ["BlackRock"]))
        # neither outlet cites BlackRock itself: "reported by", never "announced by the company" (audit 2026-11-28)
        # The Block's "BlackRock opens tokenized money market fund ... to Hong Kong investors" is the same act and now
        # joins the story (the lane's stemmer and the union pass of cluster_items)
        self.assertEqual(blackrock["statusReason"],
                         "confirmed: reported by 3 outlets that do not credit each other: cointelegraph, theblock, thedefiant")
        self.assertGreaterEqual(len({s["id"] for s in blackrock["sources"]}), 2)
        # "California" is a place, so the pair does not vet although Coinbase does
        court = self.withheld_story(["California", "Coinbase"], "g-2026-11-24-california-coinbase-enforcement")
        self.assertEqual((court["stage"], court["outcome"], court["status"]), ("decided", "for", "developing"))
        self.assertTrue(any("markets section" in n for n in court["notes"]))
        self.assertTrue(court["sources"][0]["priceSection"])
        self.assertIn(safety.PERSON, court["sources"][0]["excerpt"])
        stellar = self.withheld_story(["Stellar"], "g-2026-11-23-stellar-launch")
        self.assertEqual((stellar["stage"], stellar["actors"]), ("live", ["Stellar"]))
        rialto = next(s for s in self.block["stories"] if "Rialto" in s["actors"])
        self.assertEqual([(f["role"], f["amount"], f["by"]) for f in rialto["figures"]], [("raise", 5e6, "theblock")])
        self.assertFalse(rialto["actorsKnown"])

    def test_held_stories_carry_no_words_and_no_links(self):
        reasons = {h["reason"] for h in self.block["held"]}
        self.assertLessEqual({"person-target", "no-known-organisation", "tier-c-only"}, reasons)
        for entry in self.block["held"]:
            self.assertEqual(set(entry), {"id", "category", "stage", "reason", "publishers", "dateUtc", "tiers"})
        text = json.dumps(self.block["held"])
        self.assertNotIn("http", text)
        self.assertNotIn("Charge 15", text)
        with open(os.path.join(self.cache, "general-private", "2026-11-24.json"), encoding="utf-8") as fh:
            private = json.load(fh)
        self.assertEqual({h["id"] for h in private["held"]}, {h["id"] for h in self.block["held"]})
        self.assertTrue(any("Czech Authorities Charge 15" in s["title"] for h in private["held"] for s in h["sources"]))
        with open(self.md_path, encoding="utf-8") as fh:
            md = fh.read()
        self.assertNotIn("Charge 15", md)

    def test_months_old_and_future_items(self):
        ids = json.dumps([s["id"] for s in self.block["stories"]])
        self.assertNotIn("bank-of-russia", ids)
        self.assertGreaterEqual(self.block["counts"]["outsideWindow"], 1)
        self.assertEqual(self.block["counts"]["excluded"]["undated"], 1, "the Protos item dated after the run date")
        protos = next(r for r in self.block["sources"] if r["id"] == "protos")
        self.assertEqual((protos["items"], protos["kept"]), (3, 0))

    def test_generated_text_is_clean(self):
        for story in self.block["stories"]:
            texts = [story["title"], story["statusReason"]] + story["notes"] + [f["text"].split(":")[0] for f in story["facts"]]
            texts += [f["reason"] for f in story["score"]["factors"].values()] + [story["reach"]["reason"]]
            for text in texts:
                problems = [p for p in safety.check_generated(text) if p != "contains price or investment talk"
                            or "prices or market moves" not in text]
                self.assertEqual(problems, [], text)
        for story in self.block["stories"]:
            self.assertEqual(safety.check_generated(story["title"]), [], story["title"])

    def test_no_names_or_code_in_output(self):
        for story in self.block["stories"]:
            for entry in story["sources"]:
                self.assertEqual(safety.redact_people(entry["title"])[1], 0, entry["title"])
                self.assertEqual(safety.redact_people(entry["excerpt"])[1], 0, entry["excerpt"])
                self.assertEqual(safety.redact_code(entry["excerpt"])[1], 0, entry["excerpt"])
                self.assertEqual(general.read_names(entry["title"], entry["excerpt"]).unresolved, [], entry["title"])

    def test_every_fact_and_figure_is_in_a_stored_excerpt(self):
        for story in self.block["stories"]:
            stored = {(s["id"], s["url"]): s for s in story["sources"]}
            for fact in story["facts"]:
                entry = stored[(fact["sourceId"], fact["url"])]
                self.assertIn(fact["quote"], entry["title"] if fact["field"] == "title" else entry["excerpt"])
            for fig in story["figures"]:
                entry = stored[(fig["by"], fig["url"])]
                self.assertIn(fig["quote"], entry["title"] + " " + entry["excerpt"])
                self.assertIn(fig["role"], ("fine", "settlement", "forfeiture", "raise", "acquisition", "loan", "fund-size", "other"))

    def test_deterministic(self):
        doc, _, _ = pipeline.run_collect(RUN_DATE, offline=True, cache_dir=None, write=False, sources_path=SOURCES,
                                         fixtures_dir=FIXTURES, log=lambda m: None)
        self.assertEqual(json.dumps(doc["general"], sort_keys=True), json.dumps(self.block, sort_keys=True))

    def test_markdown_and_cli(self):
        with open(self.md_path, encoding="utf-8") as fh:
            md = fh.read()
        self.assertTrue(md.startswith("# Security radar: 2026-11-24"))
        self.assertLess(md.index("## AI security lane"), md.index("## Crypto news lane (general: not security incidents)"))
        self.assertLess(md.index("## Crypto news lane"), md.index("## Also seen"))
        self.assertIn("South Korea: rule or law change, proposed", md)
        self.assertIn("### Held for the owner", md)
        self.assertIn("never a loss", md)
        self.assertNotRegex(md, r"\]\((?!https?://)")
        with tempfile.TemporaryDirectory() as out:
            stdout = io.StringIO()
            with contextlib.redirect_stdout(stdout):
                code = radar.main(["collect", "--date", "2026-11-24", "--offline-fixtures", "--out-dir", out, "--no-cache", "--quiet"])
        lines = stdout.getvalue().splitlines()
        self.assertEqual(code, 0)
        self.assertRegex(lines[0], r"^radar 2026-11-24 \(offline-fixtures\): \d+/\d+ sources ok, \d+ items, \d+ security-relevant, "
                                   r"\d+ candidate incidents$")
        self.assertRegex(lines[1], r"^general: \d+ stories, \d+ confirmed, \d+ held, \d+ items excluded$")


class SyntheticRun(unittest.TestCase):
    """Invented outlets, companies and people through the whole pipeline (fixtures/general/synthetic-*.xml)."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.doc, cls.json_path, cls.md_path = pipeline.run_collect(
            RUN_DATE, offline=True, out_dir=os.path.join(cls.tmp.name, "out"), cache_dir=os.path.join(cls.tmp.name, "cache"),
            sources_path=SYNTHETIC, fixtures_dir=FIXTURES, log=lambda m: None)
        with open(cls.json_path, encoding="utf-8") as fh:
            cls.raw = fh.read()
        with open(cls.md_path, encoding="utf-8") as fh:
            cls.raw += fh.read()
        cls.block = cls.doc["general"]

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_invented_people_never_reach_the_output(self):
        for secret in ("Jane Example", "Vexley", "Quorrin", "Halvek", "jane-example", "Jane Reporter"):
            self.assertNotIn(secret, self.raw)
        # held stories export no link at all; a candidate's links are withheld exactly when its wording is
        for story in self.block["stories"]:
            self.assertEqual({bool(s.get("urlRef")) for s in story["sources"]}, {story["personRisk"]}, story["id"])
        self.assertTrue(any(story["personRisk"] for story in self.block["stories"]))
        with open(os.path.join(self.tmp.name, "cache", "withheld-links", "2026-11-24.json"), encoding="utf-8") as fh:
            links = json.load(fh)
        refs = {s["urlRef"] for story in self.block["stories"] for s in story["sources"] if s.get("urlRef")}
        self.assertTrue(refs and refs <= set(links), "the owner finds every withheld link in the gitignored cache")
        with open(os.path.join(self.tmp.name, "cache", "general-private", "2026-11-24.json"), encoding="utf-8") as fh:
            private = json.load(fh)
        self.assertTrue(any("Jane Example" in s["url"] or "jane-example" in s["url"] for h in private["held"] for s in h["sources"]))

    def test_the_security_lanes_see_nothing_of_a_general_only_source(self):
        self.assertEqual((self.doc["top"], self.doc["alsoSeen"], self.doc["unclustered"]), ([], [], []))
        self.assertEqual(self.doc["counts"]["securityRelevant"], 0)

    def test_statuses(self):
        by_title = {s["title"]: s for s in self.block["stories"]}
        self.assertEqual(by_title["Coinbase: legal action, court or regulator decision against the defending party"]["status"],
                         "confirmed")
        self.assertEqual(by_title["SEC: legal action involving Kraken, alleged (not decided by a court)"]["status"], "confirmed")
        merger = by_title["FixtureSwap and FixturePay: company event, completed (developing)"]
        self.assertIn("only 1 outlet group", merger["statusReason"])
        self.assertFalse(merger["actorsKnown"])
        custody = by_title["Kraken: company event, announced (not done)"]
        self.assertTrue(custody["personRisk"])
        self.assertEqual(self.block["counts"]["wordingWithheld"], 1)
        self.assertEqual(self.block["counts"]["heldByReason"], {"no-known-organisation": 1, "person-subject": 1,
                                                                "person-target": 2, "rumour-only": 1, "tier-c-only": 2})
        self.assertEqual(self.block["counts"]["excluded"]["sponsored"], 1, "the press release an outlet ran without a tag")
        self.assertEqual(self.block["counts"]["excluded"]["retrospective"], 1)
        self.assertEqual(self.block["counts"]["excluded"]["price"], 1)

    def test_figures_keep_their_qualifier(self):
        suit = next(s for s in self.block["stories"] if s["title"].startswith("SEC: legal action involving Kraken"))
        self.assertEqual({(f["qualifier"], f["amount"]) for f in suit["figures"]}, {("sought", 30e6)})
        self.assertEqual(suit["timing"]["stated"], True)


class History(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def write(self, block, day, mode="live"):
        with open(os.path.join(self.tmp.name, f"{day}.json"), "w", encoding="utf-8") as fh:
            json.dump({"mode": mode, "general": block}, fh)

    def test_a_follow_up_keeps_its_id_and_logs_the_stage_change(self):
        day1 = dt.date(2026, 11, 23)
        first, _, _ = collect({
            "wire": [item("SEC proposes custody rule for crypto customers", "The agency published the proposal.",
                          when="2026-11-23T10:00:00Z")],
            "ledger": [item("SEC Proposes Custody Rule for Crypto Customers", sid="ledger", when="2026-11-23T11:00:00Z")],
        }, run_date=day1)
        # "SEC" is an agency, never a vetted actor (spec 3): the id is neutral, the old "g-2026-11-23-sec-regulation"
        # is gone, and the follow-up keeps the neutral id
        self.assertEqual(first["stories"][0]["id"], "g-2026-11-23-regulation-w20261123-1")
        self.assertNotEqual(first["stories"][0]["id"], "g-2026-11-23-sec-regulation")
        self.assertEqual(first["stories"][0]["docRef"], "measure:sec:custody-rule")
        self.write(first, "2026-11-23")
        second, _, _ = collect({"wire": [item("SEC approves custody rule for crypto customers", "The rule was published.")]},
                               history_dir=self.tmp.name)
        story = second["stories"][0]
        self.assertEqual((story["id"], story["followUp"], story["firstRadarDate"]),
                         ("g-2026-11-23-regulation-w20261123-1", True, "2026-11-23"))
        self.assertEqual(story["stage"], "passed")
        self.assertEqual(story["stageHistory"], [{"stage": "proposed", "radarDate": "2026-11-23"}])
        self.assertEqual(second["corrections"], [{"storyId": story["id"], "previousRadarDate": "2026-11-23",
                                                  "changes": ["stage proposed -> passed"], "correctionCandidate": False}])
        self.assertEqual(story["score"]["factors"]["novelty"]["value"], 0.8)
        # the outlets of the first day have left their feeds: they are carried, and they still vote
        carried = [s for s in story["sources"] if s.get("carried")]
        self.assertEqual(sorted(s["id"] for s in carried), ["ledger", "wire"])
        self.assertTrue(all(s["carriedFrom"] == "2026-11-23" for s in carried))
        self.assertEqual(second["history"], {"files": ["2026-11-23.json"], "previousStories": 1})

    def test_a_known_story_is_never_new_again(self):
        first, _, _ = collect({"wire": [item("Kraken opens custody service for banks", when="2026-11-23T10:00:00Z")]},
                              run_date=dt.date(2026, 11, 23))
        self.write(first, "2026-11-23")
        again, _, _ = collect({"wire": [item("Kraken opens custody service for banks", when="2026-11-23T10:00:00Z")]},
                              history_dir=self.tmp.name)
        self.assertEqual(again["stories"][0]["score"]["factors"]["novelty"]["value"], 0.1)
        more, _, _ = collect({"wire": [item("Kraken opens custody service for banks", when="2026-11-23T10:00:00Z")],
                              "ledger": [item("Kraken custody service for banks opens in Europe", sid="ledger")]},
                             history_dir=self.tmp.name)
        self.assertEqual(more["stories"][0]["score"]["factors"]["novelty"]["value"], 0.3)
        self.assertTrue(more["stories"][0]["followUp"])

    def test_offline_outputs_are_never_history(self):
        first, _, _ = collect({"wire": [item("Kraken opens custody service for banks", when="2026-11-23T10:00:00Z")]},
                              run_date=dt.date(2026, 11, 23))
        self.write(first, "2026-11-23", mode="offline-fixtures")
        again, _, _ = collect({"wire": [item("Kraken opens custody service for banks", when="2026-11-23T10:00:00Z")]},
                              history_dir=self.tmp.name)
        self.assertEqual((again["history"]["files"], again["stories"][0]["followUp"]), ([], False))
        self.assertEqual(general.load_history(self.tmp.name, RUN_DATE)["stories"], [])

    def test_correction_candidates(self):
        first, _, _ = collect({"wire": [item("SEC sues Coinbase over staking program", when="2026-11-23T10:00:00Z")]},
                              run_date=dt.date(2026, 11, 23))
        self.write(first, "2026-11-23")
        second, _, _ = collect({"wire": [item("Judge dismisses SEC lawsuit against Coinbase over staking program")]},
                               history_dir=self.tmp.name)
        change = second["corrections"][0]
        self.assertTrue(change["correctionCandidate"])
        self.assertIn("stage alleged -> decided", change["changes"])
        self.assertTrue(any(c.startswith("outcome pending -> for") for c in change["changes"]))
        # a final stage that goes back to a provisional one, and a confirmed story that is developing again
        previous = {"radarDate": "2026-11-23", "category": "regulation", "stage": "passed", "status": "confirmed", "figures": []}
        story = {"category": "regulation", "stage": "proposed", "status": "developing", "figures": []}
        changes, candidate = general.corrections(story, previous)
        self.assertEqual((changes, candidate), (["status confirmed -> developing", "stage passed -> proposed"], True))
        previous = {"radarDate": "2026-11-23", "category": "regulation", "stage": "proposed", "status": "developing", "figures": []}
        self.assertEqual(general.corrections(dict(story, stage="passed", status="confirmed"), previous),
                         (["status developing -> confirmed", "stage proposed -> passed"], False))
        # the same article now states another figure
        fig = {"by": "wire", "url": "https://wire.example.invalid/a", "amount": 5e6}
        previous = {"radarDate": "2026-11-23", "category": "enforcement", "stage": "decided", "outcome": "against",
                    "status": "developing", "figures": [fig]}
        story = {"category": "enforcement", "stage": "decided", "outcome": "against", "status": "developing",
                 "figures": [dict(fig, amount=7e6)]}
        changes, candidate = general.corrections(story, previous)
        self.assertEqual((changes, candidate), (["wire now states 7,000,000 USD (previously 5,000,000 USD)"], True))

    def test_related_incidents_share_an_article(self):
        article = item("Court fines Coinbase $5 million over disclosures after hack")
        incident = {"id": "2026-11-20-coinbase", "sources": [{"id": "wire", "url": article["url"]}]}
        block, _, _ = collect({"wire": [article]}, incidents=[incident])
        self.assertEqual(block["stories"][0]["relatedIncidentIds"], ["2026-11-20-coinbase"])
        self.assertFalse(block["stories"][0]["id"].startswith("2026"))


if __name__ == "__main__":
    unittest.main()


# ---------------------------------------------------------------- live audit of 2026-11-28 (crypto news lane)

AUDIT_DAY = dt.date(2026, 11, 28)


def collect_outlets(by_sid, run_date=AUDIT_DAY):
    """The real outlets' sources.json entries (tiers, sections), each item a (title, excerpt, when, path, cats) row."""
    sources_ = {sid: source(sid) for sid in by_sid}
    results = {}
    for sid, rows in by_sid.items():
        items_ = []
        for row in rows:
            title, excerpt, when = row[0], row[1], row[2]
            path = row[3] if len(row) > 3 else None
            cats = row[4] if len(row) > 4 else ()
            items_.append(item(title, excerpt, sid=sid, when=when, path=path, cats=cats))
        results[sid] = {"status": "ok", "items": items_}
    return general.collect(results, sources_, run_date, day_start(run_date - dt.timedelta(days=2)),
                           day_start(run_date) + dt.timedelta(days=1))


SPAIN = {
    "coindesk": [("Spain gives anti-laundering unit power to freeze crypto accounts without a judge",
                  "Under existing rules, Sepblac could only suspend accounts when requested by a foreign financial "
                  "intelligence unit.", "2026-11-26T14:05:00Z", "policy/2026/11/26/spain-unit")],
    "decrypt": [("Spain Lets Its Financial Intelligence Unit Freeze Crypto Accounts Without a Court Order",
                 "Sepblac can now suspend crypto, bank and payment accounts for up to five working days, with courts "
                 "deciding on any extension.", "2026-11-26T16:43:00Z", "384100/spain-unit", ["Law and Order"])],
    "cointelegraph": [("Spain moves to grant financial watchdog power to freeze crypto accounts",
                       "A new decree would allow Spain’s financial intelligence unit to suspend crypto accounts, with "
                       "firms facing fines for noncompliance.", "2026-11-26T18:26:00Z", "news/spain-moves")],
    "thedefiant": [("Spain Issues Decree to Allow Temporary Crypto Account Freezes",
                    "The measure, scheduled for Jan. 25 pending a vote in Congress, would let Sepblac freeze accounts for "
                    "up to five business days without prior court approval.", "2026-11-26T14:31:00Z",
                    "news/regulation/spain-decree")],
}
GLAMSTERDAM = {
    "coindesk": [("Ethereum's much-awaited Glamsterdam upgrade cleared for December test. Here's what to know",
                  "Developers have agreed to keep the planned storage charges despite concerns about some existing "
                  "smart contracts, ending seven weeks of delays to the next major test.", "2026-11-27T04:29:00Z",
                  "tech/2026/11/27/glamsterdam", ["Tech", "News"])],
    "decrypt": [("Ethereum Sets December 15 Date for Delayed Glamsterdam Testnet Upgrade",
                 "Core developers will ship Glamsterdam's contested gas changes unaltered, after security concerns halted "
                 "the Hoodi fork in October.", "2026-11-27T10:15:00Z", "384150/glamsterdam", ["Technology"])],
    "cointelegraph": [("Ethereum devs set Glamsterdam’s Hoodi rollout for mid-December after delays",
                       "Glamsterdam’s Hoodi upgrade was delayed in October after concerns that changes to gas pricing "
                       "could break some existing smart contracts.", "2026-11-27T04:47:00Z", "news/glamsterdam")],
    "theblock": [("Ethereum devs schedule Glamsterdam upgrade for Hoodi testnet on Dec. 15",
                  "Developers also discussed whether post-quantum readiness should trump other proposals set for the "
                  "subsequent Ethereum upgrade.", "2026-11-27T07:51:00Z", "post/447051/glamsterdam")],
}
JAPAN = {
    "cointelegraph": [("Japan weighs tighter oversight of DeFi, self-custodial wallets",
                       "Japan’s financial regulator is exploring measures to curb illicit finance risks, including "
                       "potential restrictions on access to DeFi services.", "2026-11-26T20:05:00Z", "news/japan-defi")],
    "thedefiant": [("Japan Weighs Rules for DeFi Access and Self-Custody",
                    "The Financial Services Agency asks whether to deter access to DeFi without anti-money-laundering "
                    "controls and how to curb illicit finance when no responsible party can be identified.",
                    "2026-11-26T10:56:00Z", "news/regulation/japan-defi")],
}


class LiveAudit20261128(unittest.TestCase):
    """Regression cases from the live audit of 2026-11-28 (liveAudit.blocking 4 and 5 and the lane's minor items).
    Every headline and excerpt is the stored text of the cached day; none names a person."""

    # -- blocking 4: one act, one story with all its outlets

    def test_one_act_of_one_country_is_one_story_with_every_outlet(self):
        block, _, _ = collect_outlets(SPAIN)
        self.assertEqual(len(block["stories"]), 1, [s["id"] for s in block["stories"]])
        story = block["stories"][0]
        self.assertEqual(sorted(e["id"] for e in story["sources"]), ["coindesk", "cointelegraph", "decrypt", "thedefiant"])
        # four outlets, three stages and one that states none: developing, and the title says the sources disagree
        self.assertEqual(story["status"], "developing")
        self.assertIn("sources disagree on the stage", story["statusReason"])
        self.assertIn("sources disagree on the stage", story["title"])
        by = {b["sourceId"]: b for b in story["stageBySource"]}
        self.assertEqual({k: v["stage"] for k, v in by.items()},
                         {"coindesk": "unstated", "cointelegraph": "proposed", "decrypt": "passed", "thedefiant": "advanced"})
        self.assertIsNone(by["coindesk"]["quote"], "the old rule is no stage")
        self.assertEqual(by["thedefiant"]["quote"], "scheduled for Jan. 25 pending a vote in Congress")
        for entry in story["sources"]:
            quote = by[entry["id"]]["quote"]
            if quote:
                self.assertIn(quote, entry["title"] if by[entry["id"]]["field"] == "title" else entry["excerpt"])
        self.assertTrue(any(n.startswith("Stage by source:") for n in story["notes"]))

    def test_glamsterdams_testnet_date_is_one_story_confirmed_by_its_outlets(self):
        block, _, _ = collect_outlets(GLAMSTERDAM)
        self.assertEqual(len(block["stories"]), 1, [s["id"] for s in block["stories"]])
        story = block["stories"][0]
        self.assertEqual((story["stage"], story["stageNote"], story["status"]), ("announced", None, "confirmed"))
        self.assertEqual(story["statusReason"], "confirmed: reported by 4 outlets that do not credit each other: "
                                                "coindesk, cointelegraph, decrypt, theblock")
        self.assertEqual(story["actors"], ["Ethereum"])

    def test_japans_review_is_one_story_under_consideration(self):
        block, _, _ = collect_outlets(JAPAN)
        self.assertEqual(len(block["stories"]), 1)
        story = block["stories"][0]
        # one story, but joined by same_act's topic words alone (no shared document or organisation): never confirmed
        # by that link (repair round 2; it was confirmed before, which said more than the link supports)
        self.assertEqual((story["stage"], story["stageLabel"], story["status"]),
                         ("considered", "under consideration", "developing"))
        self.assertIn("joined by topic words only", story["statusReason"])

    def test_a_merged_story_never_counts_outlets_that_credit_one_another(self):
        japan = {sid: [list(r) for r in rows] for sid, rows in JAPAN.items()}
        japan["thedefiant"][0][1] += " The proposal was first reported by Cointelegraph."
        block, _, _ = collect_outlets(japan)
        self.assertEqual(len(block["stories"]), 1)
        story = block["stories"][0]
        self.assertEqual(story["status"], "developing")
        self.assertIn("only 1 outlet group", story["statusReason"])

    def test_a_report_that_states_no_stage_never_makes_the_second_vote(self):
        block, _, _ = collect_outlets({
            "theblock": [("House Committee advances Strategic Bitcoin Reserve bill with narrow path to passage",
                          "The current 119th Congress is expected to adjourn in the coming weeks, leaving little time for "
                          "full passage before the session ends.", "2026-11-27T03:03:00Z", "post/446778/bill")],
            "thedefiant": [("US Bitcoin Reserve Bill Reaches House Union Calendar",
                            "Section 5 calls for federally acquired reserve bitcoin to be held for 20 years from "
                            "enactment. House passage remains pending.", "2026-11-26T19:05:00Z", "news/regulation/bill")],
        })
        self.assertEqual(len(block["stories"]), 1, "a legislature's bill and its country's bill are one document")
        story = block["stories"][0]
        self.assertEqual(story["docRef"], "measure:us:reserve-bill")
        self.assertEqual((story["stage"], story["status"]), ("advanced", "developing"))
        self.assertIn("only 1 outlet group states the stage", story["statusReason"])

    def test_the_lanes_stemmer(self):
        same = (("Glamsterdam’s", "Glamsterdam"), ("self-custodial", "self-custody"), ("freeze", "freezes"),
                ("freezing", "froze"), ("accounts", "account"), ("regulations", "regulation"), ("mid-December", "December"),
                ("delays", "delayed"))
        for a, b in same:
            with self.subTest(a=a, b=b):
                self.assertEqual(general._gstem(a), general._gstem(b))
        self.assertNotEqual(general._gstem("delay"), general._gstem("deal"))

    def test_two_named_measures_of_one_country_never_merge(self):
        block, _, _ = collect_outlets({
            "coindesk": [("US senators propose stablecoin tax bill for issuers", "The bill would require stablecoin issuers "
                          "to report holders.", "2026-11-27T10:00:00Z", "policy/x")],
            "decrypt": [("US lawmakers propose stablecoin licensing bill for issuers", "The bill would require stablecoin "
                         "issuers to hold a licence.", "2026-11-27T11:00:00Z", "1/x", ["Law and Order"])],
        })
        self.assertEqual(len(block["stories"]), 2)

    # -- blocking 5: stages only from words that say them

    def test_stages_only_from_the_clause_about_the_act(self):
        rows = (
            ("regulation", "Spain gives anti-laundering unit power to freeze crypto accounts without a judge",
             "Under existing rules, Sepblac could only suspend accounts when requested by a foreign financial intelligence "
             "unit.", "unstated"),
            ("launch", "Ethereum devs set Glamsterdam’s Hoodi rollout for mid-December after delays",
             "Glamsterdam’s Hoodi upgrade was delayed in October after concerns that changes to gas pricing could break "
             "some existing smart contracts.", "announced"),
            ("launch", "Ethereum Sets December 15 Date for Delayed Glamsterdam Testnet Upgrade", "", "announced"),
            ("regulation", "China, Japan, South Korea and ASEAN to form working group on digital payments, crypto regulation",
             "The decision comes after the group met in May in Uzbekistan and identified cross-border digital payments "
             "as a new area of cooperation.", "unstated"),
            ("regulation", "US Bitcoin Reserve Bill Reaches House Union Calendar",
             "Section 5 calls for federally acquired reserve bitcoin to be held for 20 years from enactment.", "unstated"),
            ("regulation", "Japan weighs tighter oversight of DeFi, self-custodial wallets", "", "considered"),
            ("enforcement", "New York AG secures $1.37B court judgment against NovaTech founders", "", "decided"),
            ("launch", "Halogen’s Shariah Bitcoin ETF Set for Dec. 2 Bursa Debut", "", "announced"),
            ("regulation", "China’s blockchain identity rules take effect March 1", "", "passed"),
            ("regulation", "EU stablecoin rules take effect", "", "in-force"),
            ("launch", "Brazil’s stock exchange pushes stablecoin launch back to 2027", "", "postponed"),
            ("launch", "FixtureChain cancels its token bridge launch", "", "cancelled"),
        )
        for category, title, excerpt, want in rows:
            with self.subTest(title=title):
                self.assertEqual(general.stage_of(category, title, excerpt)[0], want)
        # a clause is never cut at an abbreviation
        self.assertEqual(general.stage_of("launch", "Halogen’s Shariah Bitcoin ETF Set for Dec. 2 Bursa Debut")[2],
                         "Halogen’s Shariah Bitcoin ETF Set for Dec. 2 Bursa Debut")
        self.assertEqual(general.stage_label("postponed"), "postponed")
        self.assertEqual(general.stage_label("unstated"), "stage not stated")

    def test_a_story_whose_stage_is_not_stated_stays_developing(self):
        block, _, _ = collect_outlets({
            "coindesk": [("Hong Kong-based crypto trading firm Auros is winding down operations",
                          "The firm previously estimated it handled 4% of global crypto exchange trading volume.",
                          "2026-11-27T11:27:00Z", "markets/2026/11/27/auros", ["Markets", "News"])],
            "theblock": [("Auros crypto trading firm winding down operations", "The firm told clients on Thursday.",
                          "2026-11-27T12:00:00Z", "post/1/auros")],
        })
        story = block["stories"][0]
        self.assertEqual((story["stage"], story["status"]), ("unstated", "developing"))
        self.assertIn("stage not stated", story["statusReason"])
        self.assertIn("stage not stated", story["title"])

    def test_settled_needs_a_legal_object(self):
        self.assertNotEqual(kept("Aon says it settled two stablecoin insurance premiums on Solana", sid="cryptonews")[0],
                            "enforcement")
        self.assertEqual(kept("Kraken settles with SEC over staking program"), ("enforcement", "settled"))
        self.assertEqual(kept("Block Discloses Proposed $442.5M Investor Settlement", sid="thedefiant",
                              path="converge/regulation/block-settlement"), ("enforcement", "alleged"))

    # -- the lane's minor item: wrongly rejected news

    def test_wrongly_rejected_news_is_kept(self):
        rows = (
            ("XRP Ledger Lending Clears Vote Threshold, Eyes Dec. 11", "thedefiant", "news/defi/x", (), "launch"),
            ("XRP Ledger lending clears vote threshold, eyes Dec. 11", "cryptonews", "x", ("News", "XRPL"), "launch"),
            ("BNB Chain details new layer-1 for trading, private finance and AI", "cointelegraph", "news/x", (), "launch"),
            ("BNB Chain Names Woori Bank in Planned Stablecoin Pilot", "thedefiant", "converge/x", (), "launch"),
            ("Ripple's lending plan moves closer to tapping XRP Ledger's $800 million in stablecoins", "coindesk",
             "markets/2026/11/27/x", ("Markets", "News"), "company"),
            ("Hong Kong-based crypto trading firm Auros is winding down operations", "coindesk", "markets/2026/11/26/x",
             ("Markets", "News"), "company"),
            ("KuCoin to Delist Monero, Ending Spot Trading Nov. 30", "thedefiant", "news/cefi/x", (), "company"),
            ("Block Discloses Proposed $442.5M Investor Settlement", "thedefiant", "converge/regulation/x", (), "enforcement"),
            ("ESMA to overhaul EU’s MiCA crypto register in 2027", "cointelegraph", "news/x", (), "regulation"),
            ("China’s blockchain identity rules take effect March 1", "cryptonews", "x", ("News", "China"), "regulation"),
            ("Chiliz Urges Holders to Bridge USDC Off Its Chain Before ChainPort Shutdown", "thedefiant", "news/x", (),
             "company"),
            ("UK Regulator Cites Binance Hack as It Plans Tougher DeFi Rules Than US and EU: Report", "decrypt", "1/x",
             ("Law and Order",), "regulation"),
            ("Ethereum Sets December 15 Date for Delayed Glamsterdam Testnet Upgrade", "decrypt", "1/x", ("Technology",),
             "launch"),
            ("Ethereum's much-awaited Glamsterdam upgrade cleared for December test. Here's what to know", "coindesk",
             "tech/2026/11/27/x", ("Tech", "News"), "launch"),
            ("Brazil’s stock exchange teams up with major banks to launch real-pegged stablecoin", "coindesk",
             "business/2026/11/27/x", ("Finance", "News"), "launch"),
            ("Brazil’s stock exchange B3 partners with six financial firms to launch real-backed stablecoin in Q1 2027",
             "cryptonews", "x", ("News",), "launch"),
            ("Israel Discount Bank Adds Bitcoin and Ether Trading", "thedefiant", "converge/x", (), "launch"),
            ("Nvidia to Pay $290 Million to Settle Long-Running Crypto Mining Revenue Lawsuit", "decrypt", "1/x",
             ("Law and Order",), "enforcement"),
        )
        for title, sid, path, cats, category in rows:
            with self.subTest(title=title):
                self.assertEqual(kept(title, sid=sid, path=path, cats=list(cats))[0], category)
        # the UK report ends with ": Report": kept, but it never votes
        self.assertTrue(verdict("UK Regulator Cites Binance Hack as It Plans Tougher DeFi Rules Than US and EU: Report",
                                cats=["Law and Order"])["flags"]["rumour"])

    def test_rightly_rejected_items_stay_rejected(self):
        rows = (
            ("Bitcoin tops $61,000 as Nasdaq futures extend Wednesday’s rebound", "coindesk", "markets/x", ("Markets",)),
            ("Spot bitcoin ETFs on track for worst month on record as bear market drags on", "theblock", "post/x", ()),
            ("Here’s what happened in crypto today", "cointelegraph", "news/what-happened-in-crypto-today", ()),
            ("Extended Sets XTEN Airdrop for Nov. 29 Ahead of Trading", "thedefiant", "news/defi/x", ()),
            ("Injective asks SEC to allow order books for tokenized stock trading", "coindesk", "policy/x", ()),
            ("Russian venture capitalist revealed as multibillion-dollar stakeholder in Tether: FT", "theblock", "post/x", ()),
            ("KuCoin to delist Monero on Nov. 30 as XMR price falls over 11%", "cryptonews", "x", ("News",)),
            ("Monero Sinks Below $400 as Privacy Rival Zcash Rallies", "thedefiant", "news/markets/x", ()),
            ("Tether adds $10 million in Bitdeer stock after holding through an 87% drop", "coindesk", "business/x", ()),
            ("Tether buys $10 million in Bitdeer shares, bringing its holdings to 41.4 million", "cryptonews", "x", ()),
            ("XRP Ledger token jumps 12% as traders pile in", "cryptonews", "x", ()),
            ("BNB Chain token hits record high", "cointelegraph", "news/x", ()),
            ("Nvidia's Blackwell Chips Turn Up in China as Officials Float Government Stake", "decrypt", "1/x",
             ("Artificial Intelligence",)),
            ("Fixture exchange delists XRP, BNB and DOGE in new listings review", "cryptonews", "x", ()),
            ("SEC approves custody rule: here's what to know", "decrypt", "1/x", ()),
        )
        for title, sid, path, cats in rows:
            with self.subTest(title=title):
                self.assertEqual(kept(title, sid=sid, path=path, cats=list(cats))[0], "excluded")

    # -- the lane's minor item: security precautions are security items

    def test_security_precautions_and_fixes_go_to_the_security_lanes(self):
        for title, path in (("Fluid Pauses DEX Swaps After ‘Mythos 5.2’ Security Review", "news/defi/x"),
                            ("Fluid Restores Swaps on All Smart Collateral Pools", "news/security/x"),
                            ("RISC Zero Patch Fixes Critical Proof-Forgery Flaw", "news/infrastructure/x"),
                            ("Anza Urges Immediate Agave Upgrade on Solana Mainnet", "news/blockchains/x")):
            with self.subTest(title=title):
                self.assertEqual(kept(title, sid="thedefiant", path=path), ("excluded", "security-item"))
        self.assertEqual(kept("Stellar's Bell Upgrade Goes Live With Smart-Account Tools", sid="thedefiant",
                              path="news/blockchains/x")[0], "launch")

    # -- the lane's minor item: statements no stored text supports

    def test_a_countrys_company_never_scores_as_the_state(self):
        block, _, _ = collect_outlets({"thedefiant": [("Russia’s VTB Opens Crypto Trading for Qualified Investors",
                                                       "Qualified investors can trade through the bank's app.",
                                                       "2026-11-27T17:23:00Z", "converge/x")]})
        reason = block["stories"][0]["score"]["factors"]["importance"]["reason"]
        self.assertNotIn("national or supranational authority", reason)

    def test_whole_claims_only_and_staking_deposits_touch_no_user(self):
        self.assertFalse(general.CLAIM_WORDS.search("could launch as early as the first quarter of 2027"))
        self.assertTrue(general.CLAIM_WORDS.search("the first regulated stablecoin in Brazil"))
        self.assertFalse(general.USER_CUE.search("validators post a staking deposit"))
        self.assertTrue(general.USER_CUE.search("customer deposits are frozen"))

    def test_a_funds_asset_and_its_venue_are_not_actors(self):
        names = general.read_names("Fidelity Files for Spot Chainlink Fund on Nasdaq", "", category="company")
        self.assertIn("Fidelity", [o[0] for o in names.orgs])
        self.assertNotIn("Chainlink", [o[0] for o in names.orgs])
        block, _, _ = collect_outlets({"thedefiant": [
            ("Fidelity Files for Spot Chainlink Fund on Nasdaq", "The proposed LINK product would hold tokens directly "
             "without staking them, joining a market already served by Grayscale and Bitwise. The filing is not a launch.",
             "2026-11-27T19:05:00Z", "converge/tradfi-and-fintech/x")]})
        story = block["stories"][0]
        self.assertEqual(story["actors"], ["Fidelity"])
        self.assertTrue(story["title"].startswith("Fidelity: company event"))

    def test_a_market_size_is_not_a_figure(self):
        block, _, _ = collect_outlets({"coindesk": [
            ("Ripple's lending plan moves closer to tapping XRP Ledger's $800 million in stablecoins",
             "The vaults that would hold lenders' money are on track to switch on Dec. 9.", "2026-11-27T05:06:00Z",
             "markets/2026/11/27/x", ["Markets", "News"])]})
        self.assertEqual(block["stories"][0]["figures"], [])
