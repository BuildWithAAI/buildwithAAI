"""Regression tests for the two verifiers' findings on the 2026-11-28 fixes (2026-11-29).

Each case failed before its fix. Every name, handle and organisation in this file is made up.
"""

import datetime as dt
import json
import os
import unittest

from radarlib import cluster, general, pipeline

from .test_regressions import BYID, REAL, Scenario, llama, rss

PERSON_NICK, PERSON_HANDLE = "Jo Example", "jx_example"


def leaks(doc):
    text = json.dumps(doc, ensure_ascii=False).lower()
    return [n for n in (PERSON_NICK.lower(), PERSON_HANDLE.lower(), "jo example") if n in text]


def slowmist_case(target, description, day="2026-11-24", loss="$1,000,000", method="Private Key Leakage"):
    return (f'<li><span class="time">{day}</span>'
            f"<p><em>Hacked target:</em> {target}</p><p><em>Description of the event:</em> {description}</p>"
            f"<p><em>Amount of loss:</em> {loss}</p><p><em>Attack method:</em> {method}</p>"
            f'<p class="reference"><a href="https://x.com/{PERSON_HANDLE}/status/1">ref</a></p></li>')


def slowmist_page(*cases):
    return '<html><body><div class="case-content"><ul>' + "".join(cases) + "</ul></div></body></html>"


PERSON_CASE = slowmist_case(
    f"{PERSON_NICK} (@{PERSON_HANDLE})",
    f"Prominent Solana trader {PERSON_NICK} (@{PERSON_HANDLE}) had their Solana wallet compromised. The attacker sold "
    "large amounts of memecoins held in the wallet over several hours and moved the proceeds through several fresh "
    "addresses before bridging part of them to another chain, where the trail was lost. " f"{PERSON_NICK} "
    "suspected unauthorized access to their Acmepen profile, where the private key had been imported.")


def acmepen(day="2026-11-24", amount=1_000_000):
    record = llama(day, "Acmepen", amount, "Protocol Logic", "Unknown",
                   description="Acmepen disclosed unauthorized transfers affecting about 18 accounts created during its "
                               "early beta. One affected user reported that their Solana wallet had been compromised, "
                               "potentially through their Acmepen profile.")
    record["chain"] = ["Solana"]
    return record


class PersonScenario(Scenario):
    """The offline pipeline with DefiLlama records, a SlowMist page and news feeds."""

    def run_with_slowmist(self, run_date, records, page, feeds=None):
        root = os.path.join(self.tmp, "run")
        fixtures = os.path.join(root, "fixtures")
        os.makedirs(fixtures)
        with open(os.path.join(fixtures, "defillama-hacks.json"), "w", encoding="utf-8") as fh:
            json.dump(records, fh)
        with open(os.path.join(fixtures, "slowmist-hacked.html"), "w", encoding="utf-8") as fh:
            fh.write(page)
        sources = [dict(BYID["defillama-hacks"]), dict(BYID["slowmist-hacked"])]
        for sid, items in (feeds or {}).items():
            with open(os.path.join(fixtures, f"{sid}.xml"), "w", encoding="utf-8") as fh:
                fh.write(rss(items))
            sources.append(dict(BYID[sid], fixture=f"{sid}.xml"))
        sources_path = os.path.join(root, "sources.json")
        with open(sources_path, "w", encoding="utf-8") as fh:
            json.dump(dict(REAL, sources=sources), fh)
        doc, _, _ = pipeline.run_collect(dt.date.fromisoformat(run_date), offline=True, out_dir=os.path.join(root, "out"),
                                         cache_dir=None, sources_path=sources_path, fixtures_dir=fixtures,
                                         history_dir=None, log=lambda msg: None)
        with open(os.path.join(root, "out", f"{run_date}.md"), encoding="utf-8") as fh:
            markdown = fh.read()
        return doc, markdown


class PersonRecordJoinsTheOrganisation(PersonScenario):
    """Blocking 1: an incident database's person-subject record and an organisation's record of the same breach were
    two incidents in the top 5, so one loss counted twice and a private individual's loss had its own row."""

    def test_the_person_record_joins_the_organisations_incident(self):
        doc, markdown = self.run_with_slowmist("2026-11-26", [acmepen()], slowmist_page(PERSON_CASE))
        incidents = self.incidents(doc)
        self.assertEqual([i["protocol"] for i in incidents], ["Acmepen"], [i["title"] for i in incidents])
        (incident,) = incidents
        self.assertTrue(incident["title"].startswith("Acmepen"))
        self.assertEqual(sorted(s["id"] for s in incident["sources"]), ["defillama-hacks", "slowmist-hacked"])
        # the figure once per source, never summed
        self.assertEqual(sorted((e["by"], e["amountUsd"]) for e in incident["reportedLosses"]),
                         [("defillama-hacks", 1_000_000.0), ("slowmist-hacked", 1_000_000.0)])
        for inc in incidents:
            self.assertNotIn("named person", inc["protocol"])
            self.assertNotEqual(inc["protocol"], "Unknown subject")
        self.assertEqual(leaks(doc), [])
        self.assertEqual(leaks(markdown), [])
        self.assertEqual(doc["ownerReview"], [])

    def test_the_same_chain_and_figure_without_the_name_do_not_join(self):
        # repair round 4: the join with no textual link is gone; the person record is held for the owner
        page = slowmist_page(slowmist_case(f"{PERSON_NICK} (@{PERSON_HANDLE})",
                                           f"Trader {PERSON_NICK} had their Solana wallet drained."))
        doc, _ = self.run_with_slowmist("2026-11-26", [acmepen()], page)
        self.assertEqual([i["protocol"] for i in self.incidents(doc)], ["Acmepen"])
        self.assertEqual([s["id"] for s in self.incidents(doc)[0]["sources"]], ["defillama-hacks"])
        self.assertEqual([(r["sourceId"], r["held"]) for r in doc["ownerReview"]], [("slowmist-hacked", "person-subject")])

    def test_a_different_figure_and_no_name_do_not_join(self):
        page = slowmist_page(slowmist_case(f"{PERSON_NICK} (@{PERSON_HANDLE})",
                                           f"Trader {PERSON_NICK} had their Solana wallet drained.", loss="$400,000"))
        doc, markdown = self.run_with_slowmist("2026-11-26", [acmepen()], page)
        # the person's record is held for the owner: never in the top, a lane's best or the also-seen list
        self.assertEqual([i["protocol"] for i in self.incidents(doc)], ["Acmepen"])
        held = [r for r in doc["ownerReview"] if r.get("held") == "person-subject"]
        self.assertEqual([r["sourceId"] for r in held], ["slowmist-hacked"])
        self.assertEqual(leaks(doc), [])
        self.assertEqual(leaks(markdown), [])


class PersonRecordAlone(PersonScenario):
    def test_a_person_record_with_no_organisation_is_a_person_risk_held_for_the_owner(self):
        doc, markdown = self.run_with_slowmist("2026-11-26", [], slowmist_page(PERSON_CASE))
        self.assertEqual(self.incidents(doc), [])
        self.assertEqual(doc["laneTop"], {"crypto": [], "ai": []})
        (row,) = doc["ownerReview"]
        self.assertEqual((row["sourceId"], row["held"], row["date"]), ("slowmist-hacked", "person-subject", "2026-11-24"))
        self.assertEqual(doc["counts"]["ownerReview"], 1)
        self.assertEqual(leaks(doc), [])
        self.assertEqual(leaks(markdown), [])
        self.assertIn("Held back for the owner", markdown)

    def test_build_incident_marks_the_person_risk(self):
        from radarlib import parsers
        from .helpers import CTX
        ctx = dict(CTX, runDate=dt.date(2026, 11, 26))
        items, _ = parsers.parse_slowmist(slowmist_page(PERSON_CASE), BYID["slowmist-hacked"], ctx)
        mentions, _ = cluster.build_mentions({"slowmist-hacked": {"status": "ok", "items": items}}, BYID,
                                             dt.date(2026, 11, 26))
        clusters, _ = cluster.cluster_mentions(mentions)
        (members,) = clusters
        incident = cluster.build_incident(members, dt.date(2026, 11, 26))
        self.assertTrue(incident["personRisk"])
        self.assertFalse(incident["subjectKnown"])
        self.assertTrue(cluster.person_subject_incident(incident, members))


# ---------------------------------------------------------------- the crypto news lane (radarlib/general.py)

from .test_general_lane import SPAIN, collect, collect_outlets, item, kept  # noqa: E402


class NumericDatesInStages(unittest.TestCase):
    """Blocking 3: doubled escapes in raw strings made the date guards and the schedule word dead, so a numeric date
    still gave a final stage."""

    def test_a_rule_that_takes_effect_on_a_numeric_date_is_passed_not_in_force(self):
        for title in ("Fixture rules take effect on 1 April", "Fixture crypto tax rules take effect in 2027",
                      "EU stablecoin rules take effect in 2027", "Sampleland rules come into force from 2028"):
            with self.subTest(title=title):
                self.assertEqual(general.stage_of("regulation", title)[0], "passed")
        self.assertEqual(general.stage_of("regulation", "EU stablecoin rules take effect")[0], "in-force")

    def test_a_launch_date_set_or_scheduled_by_number_is_announced(self):
        for title in ("Network sets mainnet launch for 2027", "Samplechain schedules fork for 2027",
                      "Ethereum schedules Fusaka fork for 2027"):
            with self.subTest(title=title):
                self.assertEqual(general.stage_of("launch", title)[0], "announced")


class JudgmentNeedsADecision(unittest.TestCase):
    """Blocking 4: any mention of a judgment gave "decided", a request for one included."""

    def test_a_request_for_a_judgment_is_alleged(self):
        for title in ("Exchange files motion for summary judgment against SEC",
                      "Exchange seeks default judgment against founder",
                      "Fixture exchange asks court for summary judgment"):
            with self.subTest(title=title):
                self.assertEqual(general.stage_of("enforcement", title)[0], "alleged")

    def test_a_judgment_won_or_entered_is_decided(self):
        for title in ("New York AG secures $1.37B court judgment against NovaTech founders",
                      "Regulator wins $40 million judgment against Fixture exchange",
                      "Court enters judgment against Sample lender"):
            with self.subTest(title=title):
                self.assertEqual(general.stage_of("enforcement", title)[0], "decided")


class ResultsStayOut(unittest.TestCase):
    """Blocking 5: any legal word in an earnings headline let it into the news lane."""

    def test_earnings_headlines_with_a_legal_word_are_dropped(self):
        for title in ("Coinbase revenue jumps despite SEC charges", "Robinhood earnings beat as crypto fines fade",
                      "Bitcoin miner revenue hits record as lawsuit looms"):
            with self.subTest(title=title):
                self.assertEqual(kept(title, sid="decrypt", path="1/x", cats=["Law and Order"]),
                                 ("excluded", "financial-results"))

    def test_a_settlement_of_a_revenue_lawsuit_is_still_a_legal_story(self):
        self.assertEqual(kept("Nvidia to Pay $290 Million to Settle Long-Running Crypto Mining Revenue Lawsuit",
                              sid="decrypt", path="1/x", cats=["Law and Order"])[0], "enforcement")


class DifferentActsNeverMerge(unittest.TestCase):
    """Blocking 6: a licensing deadline and a reporting deadline of one central bank became one confirmed story."""

    def test_two_deadlines_of_one_authority_stay_two_stories(self):
        block, _, _ = collect({
            "wire": [item("Brazil central bank approves crypto exchange licensing deadline",
                          "Exchanges must obtain a licence by February under the new rule.", when="2026-11-24T09:00:00Z")],
            "ledger": [item("Brazil central bank approves crypto exchange reporting deadline",
                            "Exchanges must report client transfers by February under the new rule.", sid="ledger",
                            when="2026-11-24T11:00:00Z")],
        })
        self.assertEqual(len(block["stories"]), 2, [s["title"] for s in block["stories"]])
        self.assertTrue(all(s["status"] == "developing" for s in block["stories"]))

    def test_spain_is_still_one_story(self):
        block, _, _ = collect_outlets(SPAIN)
        self.assertEqual(len(block["stories"]), 1)
        self.assertEqual(len(block["stories"][0]["sources"]), 4)


class OtherCompaniesExcerptsNeverMerge(unittest.TestCase):
    """Blocking 7: one company's launch joined another company's because its excerpt named the first."""

    def setUp(self):
        general._name_book()
        saved = dict(general._BOOK)

        def restore():
            general._BOOK.clear()
            general._BOOK.update(saved)
            general._KNOWN_RX.clear()
        self.addCleanup(restore)
        general._BOOK["fixturex"] = ("Fixturex", "org")
        general._BOOK["samplehood"] = ("Samplehood", "org")
        general._KNOWN_RX.clear()

    def test_two_companies_launches_stay_apart(self):
        block, _, _ = collect({
            "wire": [item("Fixturex launches tokenized stock trading in Europe",
                          "Fixturex users in the EU can now trade tokenized shares.", when="2026-11-24T09:00:00Z")],
            "ledger": [item("Samplehood launches tokenized stock trading in Asia",
                            "Samplehood, which competes with Fixturex, opened tokenized stock trading for users in Asia.",
                            sid="ledger", when="2026-11-24T11:00:00Z")],
        })
        self.assertEqual(sorted(s["title"].split(":")[0] for s in block["stories"]), ["Fixturex", "Samplehood"])

    def test_a_link_that_repeats_the_headlines_own_organisation_is_kept(self):
        block, _, _ = collect_outlets({"thedefiant": [
            ("Fixturex to Shut Down Perpetual Futures on Sui Dec. 4",
             "Fixturex told traders to close positions before 4 p.m. ET.", "2026-11-27T10:00:00Z",
             "news/defi/fixturex-to-shut-down-perpetual-futures-on-sui-dec-4")]})
        (story,) = block["stories"]
        (entry,) = story["sources"]
        self.assertNotIn("urlWithheld", entry)
        self.assertIn("fixturex-to-shut-down", entry["url"])

    def test_a_headline_without_an_organisation_still_joins_by_the_excerpt(self):
        block, _, _ = collect({
            "wire": [item("Fixturex launches tokenized stock trading in Europe",
                          "Fixturex users in the EU can now trade tokenized shares.", when="2026-11-24T09:00:00Z")],
            "ledger": [item("Exchange launches tokenized stock trading in Europe",
                            "Users of Fixturex in the EU can now trade tokenized shares.", sid="ledger",
                            when="2026-11-24T11:00:00Z")],
        })
        self.assertEqual(len(block["stories"]), 1, [s["title"] for s in block["stories"]])




class RoundupsAreNoIncidentSource(Scenario):
    """Minor: a weekly recap and a newsletter round-up stayed in an incident's sources (with price talk in them)."""

    def test_a_recap_and_a_newsletter_never_join_an_incident(self):
        records = [llama("2026-11-24", "Foobar Finance", 3_000_000, "Access Control", "Private Key Compromised",
                         description="An attacker drained Foobar Finance's hot wallet on November 24, 2026.")]
        feeds = {
            "coindesk": [{"title": "Foobar Finance drained of $3 million in hot wallet hack",
                          "url": "https://www.coindesk.com/tech/2026/11/24/foobar-finance-drained",
                          "pub": "Tue, 24 Nov 2026 10:00:00 +0000",
                          "desc": "The exchange Foobar Finance said its hot wallet was drained of $3 million."}],
            "cryptonews": [{"title": "Bitcoin slips below $60K as Foobar Finance hack drains $3 million | Weekly recap",
                            "url": "https://crypto.news/weekly-recap-foobar-finance-hack/",
                            "pub": "Wed, 25 Nov 2026 10:00:00 +0000",
                            "desc": "Bitcoin slips below $60K as the Foobar Finance hack drains $3 million."}],
            "theblock": [{"title": "Foobar Finance hack, Fixture fund buys another 457 BTC, and more",
                          "url": "https://www.theblock.co/post/1/foobar-finance-hack-and-more",
                          "pub": "Wed, 25 Nov 2026 12:00:00 +0000",
                          "desc": "In today's newsletter, the Foobar Finance hack and more."}],
        }
        doc = self.run_radar("2026-11-25", records, feeds)
        (incident,) = self.only(doc, "Foobar Finance")
        self.assertEqual(sorted(s["id"] for s in incident["sources"]), ["coindesk", "defillama-hacks"])
        self.assertFalse(any("recap" in (u.get("title") or "").lower() for u in doc["unclustered"]))


class RoutedSecurityItemsAreListed(Scenario):
    """Minor: an item the news lane routes to the security lanes ("X Urges Immediate Upgrade") that those lanes reject
    was in no lane at all."""

    def test_an_in_window_upgrade_warning_is_listed_as_unclustered(self):
        # a known chain opens the headline: since repair round 2 an unknown opening word ("Samplechain") is held for the
        # owner instead (test_repair_round2.RoutedItemsWithAnUnplacedOpeningNameAreHeld)
        feeds = {"thedefiant": [{"title": "Solana Urges Immediate Validator Upgrade on Its Mainnet",
                                 "url": "https://thedefiant.io/news/blockchains/solana-urges-upgrade",
                                 "pub": "Wed, 25 Nov 2026 10:00:00 +0000",
                                 "desc": "Operators should upgrade their validator client before the next epoch."}]}
        doc = self.run_radar("2026-11-25", [], feeds)
        self.assertEqual(doc["general"]["counts"]["excluded"]["security-item"], 1)
        routed = [u for u in doc["unclustered"] if u.get("routed")]
        self.assertEqual([u["reason"] for u in routed], ["routed from the news lane; not an incident report"])
        self.assertEqual(routed[0]["sourceId"], "thedefiant")
        self.assertEqual(doc["counts"]["unclustered"], len(doc["unclustered"]))

    def test_an_item_outside_the_window_is_not_listed(self):
        feeds = {"thedefiant": [{"title": "Samplechain Urges Immediate Validator Upgrade on Its Mainnet",
                                 "url": "https://thedefiant.io/news/blockchains/samplechain-urges-upgrade",
                                 "pub": "Fri, 20 Nov 2026 10:00:00 +0000",
                                 "desc": "Operators should upgrade their validator client before the next epoch."}]}
        doc = self.run_radar("2026-11-25", [], feeds)
        self.assertFalse([u for u in doc["unclustered"] if u.get("routed")])


class NewsLaneMinors(unittest.TestCase):
    """Minor items of the verifiers on the crypto news lane."""

    def test_the_uk_treasury_is_the_uk_authority(self):
        block, _, _ = collect({"wire": [item("UK Treasury proposes stablecoin rules for issuers")]})
        (story,) = block["stories"]
        self.assertTrue(story["title"].startswith("HM Treasury:"), story["title"])
        self.assertEqual(story["jurisdictions"], ["UK"])
        block, _, _ = collect({"wire": [item("US Treasury proposes stablecoin rules for issuers")]})
        self.assertTrue(block["stories"][0]["title"].startswith("US Treasury:"))

    def test_a_multilateral_act_is_titled_several_countries(self):
        block, _, _ = collect({"wire": [item("China, Japan, South Korea and ASEAN to form working group on digital "
                                             "payments, crypto regulation")]})
        (story,) = block["stories"]
        self.assertTrue(story["title"].startswith("Several countries:"), story["title"])
        self.assertEqual(story["jurisdictions"][:3], ["China", "Japan", "South Korea"])

    def test_an_organisation_a_non_voting_headline_names_is_the_actor(self):
        # the stored texts of the cached day (organisations only)
        block, _, _ = collect_outlets({
            "cointelegraph": [("Brazil’s stock exchange pushes stablecoin launch back to 2027",
                               "Brazil’s stock exchange is working with six major financial institutions on a real-backed "
                               "stablecoin that could launch as early as the first quarter of 2027.",
                               "2026-11-27T12:39:54Z", "news/brazil-b3-stablecoin-tokenization-launch-2027")],
            "coindesk": [("Brazil’s stock exchange teams up with major banks to launch real-pegged stablecoin",
                          "Banco B3 will issue the token, backed one-to-one by reais, and other financial institutions "
                          "can join from launch.", "2026-11-27T10:51:27Z", "business/2026/11/27/x", ["Finance", "News"])],
            "cryptonews": [("Brazil’s stock exchange B3 partners with six financial firms to launch real-backed "
                            "stablecoin in Q1 2027", "Brazil’s stock exchange B3 partners with six financial institutions "
                            "to launch Open BRL in Q1 2027 for blockchain payments and digital asset settlement.",
                            "2026-11-27T11:50:00Z", "x", ("News",))],
        })
        story = next(s for s in block["stories"] if len(s["sources"]) == 3)
        self.assertTrue(story["title"].startswith("B3:"), story["title"])

    def test_a_launch_and_a_company_report_of_one_dated_act_are_cross_referenced(self):
        block, _, _ = collect_outlets({
            "thedefiant": [("XRP Ledger Lending Clears Vote Threshold, Eyes Dec. 11",
                            "The vaults that would fund the loans could go live Dec. 9 if their support holds.",
                            "2026-11-27T09:00:00Z", "news/defi/x")],
            "coindesk": [("Ripple's lending plan moves closer to tapping XRP Ledger's $800 million in stablecoins",
                          "The vaults that would hold lenders' money are on track to switch on Dec. 9.",
                          "2026-11-27T05:06:00Z", "markets/2026/11/27/x", ["Markets", "News"])],
        })
        self.assertEqual(len(block["stories"]), 2)
        a, b = block["stories"]
        self.assertEqual(a["relatedIds"], [b["id"]])
        self.assertEqual(b["relatedIds"], [a["id"]])

    def test_a_security_follow_up_filed_under_markets_says_security(self):
        self.assertEqual(kept("Fixture exchange restores withdrawals after $40 million hot wallet hack", sid="coindesk",
                              path="markets/2026/11/24/x", cats=["Markets"]), ("excluded", "security-incident"))
        self.assertEqual(kept("Bitcoin tops $61,000 as Nasdaq futures extend rebound", sid="coindesk",
                              path="markets/x", cats=["Markets"]), ("excluded", "price"))

    def test_under_consideration_adds_no_gloss(self):
        self.assertEqual(general.stage_label("considered"), "under consideration")


class NoNetworkRuns(unittest.TestCase):
    """Minor: an audit replay made live requests and rewrote the cache; --no-network never opens a connection."""

    def test_the_no_network_client_refuses_every_request(self):
        from radarlib import fetch
        client = fetch.NoNetworkClient()
        with self.assertRaises(fetch.FetchError):
            client.get("https://example.invalid/feed")
        self.assertEqual(client.requests, 0)

    def test_a_no_network_run_makes_no_request(self):
        import io
        import contextlib
        import tempfile
        import radar
        with tempfile.TemporaryDirectory() as tmp:
            out = io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
                code = radar.main(["collect", "--date", "2026-11-25", "--no-network", "--quiet",
                                   "--out-dir", os.path.join(tmp, "out"), "--cache-dir", os.path.join(tmp, "cache"),
                                   "--history-dir", os.path.join(tmp, "history"), "--only", "coindesk",
                                   # the live default public dir is the committed content/ tree: never from a test
                                   "--public-dir", os.path.join(tmp, "public")])
            self.assertEqual(code, 1, "no source could be read: nothing is cached")
            with open(os.path.join(tmp, "out", "2026-11-25.json"), encoding="utf-8") as fh:
                self.assertEqual(json.load(fh)["httpRequests"], 0)


if __name__ == "__main__":
    unittest.main()
