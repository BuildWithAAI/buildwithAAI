"""Regression tests for the independent check of the repair (2026-11-29, repair round 1).

Each case failed before its fix. Every name, handle, organisation and outlet in this file is made up.
"""

import datetime as dt
import json
import unittest

import time

from radarlib import cluster, fetch, general, safety

from .test_general_lane import collect, collect_outlets, item
from .test_regressions import Scenario, llama
from .test_verifier_fixes import PERSON_CASE, PERSON_HANDLE, PERSON_NICK, PersonScenario, acmepen, leaks, slowmist_case, \
    slowmist_page


def _all_text(doc, markdown):
    return json.dumps(doc, ensure_ascii=False) + "\n" + markdown


def _by_protocol(incidents):
    return {i["protocol"]: i for i in incidents}


class PersonRecordNeverBridges(PersonScenario):
    """A person-subject record joins at most ONE organisation's incident, only on the same chain, figure and kind of
    attack, or when its text names the organisation as the place of the key or account."""

    def test_a_person_record_never_merges_two_organisations(self):
        beta = llama("2026-11-24", "Betaswap", 5_000_000, description="Betaswap's bridge was exploited.")
        page = slowmist_page(slowmist_case(f"{PERSON_NICK} (@{PERSON_HANDLE})",
                                           f"Trader {PERSON_NICK} had their Solana wallet drained; the thief later "
                                           "swapped the funds on Betaswap."))
        doc, markdown = self.run_with_slowmist("2026-11-26", [acmepen(), beta], page)
        incidents = _by_protocol(self.incidents(doc))
        self.assertEqual(sorted(incidents), ["Acmepen", "Betaswap"])
        self.assertEqual(sorted(e["amountUsd"] for e in incidents["Betaswap"]["reportedLosses"]), [5_000_000.0])
        self.assertNotIn(5_000_000.0, [e["amountUsd"] for e in incidents["Acmepen"]["reportedLosses"]])
        self.assertEqual(leaks(doc), [])
        self.assertEqual(leaks(markdown), [])

    def test_a_name_in_passing_does_not_join_a_different_figure(self):
        page = slowmist_page(slowmist_case(f"{PERSON_NICK} (@{PERSON_HANDLE})",
                                           f"Trader {PERSON_NICK} signed a phishing permit and lost funds; the thief "
                                           "swapped them on Acmepen.", loss="$300,000"))
        doc, _ = self.run_with_slowmist("2026-11-26", [acmepen()], page)
        (incident,) = self.incidents(doc)
        self.assertEqual([(e["by"], e["amountUsd"]) for e in incident["reportedLosses"]],
                         [("defillama-hacks", 1_000_000.0)])
        self.assertEqual([r["sourceId"] for r in doc["ownerReview"] if r.get("held") == "person-subject"],
                         ["slowmist-hacked"])

    def test_a_phishing_loss_never_joins_a_protocol_hack_on_chain_and_figure(self):
        record = acmepen()
        record["description"] = "Acmepen lending market oracle manipulation."
        page = slowmist_page(slowmist_case(f"{PERSON_NICK} (@{PERSON_HANDLE})",
                                           f"Trader {PERSON_NICK} lost funds to a wallet drainer on Solana.",
                                           day="2026-11-25", loss="$1,005,000", method="Phishing"))
        doc, _ = self.run_with_slowmist("2026-11-26", [record], page)
        (incident,) = self.incidents(doc)
        self.assertEqual([e["by"] for e in incident["reportedLosses"]], ["defillama-hacks"])
        self.assertEqual([r["sourceId"] for r in doc["ownerReview"] if r.get("held") == "person-subject"],
                         ["slowmist-hacked"])

    def test_two_organisations_that_both_fit_hold_the_person_record(self):
        other = llama("2026-11-24", "Cobaltfi", 1_000_000, "Protocol Logic", "Unknown",
                      description="Cobaltfi reported unauthorized transfers from user accounts after a compromised key.")
        other["chain"] = ["Solana"]
        page = slowmist_page(slowmist_case(f"{PERSON_NICK} (@{PERSON_HANDLE})",
                                           f"Trader {PERSON_NICK} had their Solana wallet drained."))
        doc, _ = self.run_with_slowmist("2026-11-26", [acmepen(), other], page)
        incidents = _by_protocol(self.incidents(doc))
        self.assertEqual(sorted(incidents), ["Acmepen", "Cobaltfi"])
        for incident in incidents.values():
            self.assertEqual([e["by"] for e in incident["reportedLosses"]], ["defillama-hacks"])
        self.assertEqual([r["sourceId"] for r in doc["ownerReview"] if r.get("held") == "person-subject"],
                         ["slowmist-hacked"])


class JoinedPersonRecordKeepsOnlyItsStructuredFields(PersonScenario):
    """A person-subject record that joins an organisation's incident ships its date, figure, method and chains only:
    none of its description, qualifier or cited link."""

    DESCRIPTION_WORDS = ("Prominent", "memecoins", "fresh addresses", "trail was lost", "suspected unauthorized",
                         "private key had been imported", "trader")

    def test_no_description_word_of_the_joined_record_reaches_the_json_or_the_markdown(self):
        doc, markdown = self.run_with_slowmist("2026-11-26", [acmepen()], slowmist_page(PERSON_CASE))
        (incident,) = self.incidents(doc)
        self.assertEqual(sorted(s["id"] for s in incident["sources"]), ["defillama-hacks", "slowmist-hacked"])
        (source,) = [s for s in incident["sources"] if s["id"] == "slowmist-hacked"]
        self.assertEqual(source["textWithheld"], "person-subject record")
        self.assertNotIn("qualifier", source)
        self.assertNotIn("referenceUrl", source)
        self.assertIn("reported loss $1,000,000", source["excerpt"])
        self.assertIn("attack method: Private Key Leakage", source["excerpt"])
        text = _all_text(doc, markdown)
        for word in self.DESCRIPTION_WORDS:
            self.assertNotIn(word, text, word)
        # it votes for the figure and the date only: no fact quotes its words, the mechanism note is not its
        slow_facts = [f for f in incident["facts"] if f["sourceId"] == "slowmist-hacked"]
        self.assertTrue(slow_facts)
        for fact in slow_facts:
            self.assertIn(fact["quote"], source["excerpt"])
        self.assertNotEqual((incident.get("mechanismNote") or {}).get("sourceId"), "slowmist-hacked")
        self.assertNotIn("slowmist-hacked", incident["typeReason"])
        self.assertEqual(leaks(doc), [])
        self.assertEqual(leaks(markdown), [])


class DescriptorsNextToARedactedNameAreDropped(PersonScenario):
    """The redaction keeps a private person's name out; a sentence that still says WHO he is ("Prominent example trader
    and KOL ...", a wallet label) is dropped whole."""

    def test_the_identifying_sentence_is_dropped(self):
        text = ("Prominent example trader and KOL [named person] had his wallet (Pump.fun label [named person]) "
                "compromised. The attacker moved the funds to a fresh address.")
        out, dropped = safety.drop_identifying_sentences(text)
        self.assertEqual(dropped, 1)
        self.assertEqual(out, "The attacker moved the funds to a fresh address.")

    def test_text_without_a_redacted_name_is_untouched(self):
        text = "A prominent trader lost funds. Acmepen paused deposits."
        self.assertEqual(safety.drop_identifying_sentences(text), (text, 0))

    def test_an_organisations_record_never_ships_the_description(self):
        record = acmepen()
        record["description"] = ("Acmepen disclosed unauthorized transfers. Prominent example trader and KOL "
                                 "Tamsin Quarrel had his wallet compromised through his Acmepen profile.")
        doc, markdown = self.run_with_slowmist("2026-11-26", [record], slowmist_page())
        (incident,) = self.incidents(doc)
        text = _all_text(doc, markdown)
        for word in ("Prominent", "KOL", "trader", "Tamsin", "Quarrel"):
            self.assertNotIn(word, text, word)
        self.assertIn("Acmepen disclosed unauthorized transfers", text)
        self.assertEqual(leaks(doc), [])




class RoleWordsBeforeANameAreRedacted(unittest.TestCase):
    def test_a_kol_or_a_content_creator_before_a_name_is_a_person(self):
        for text in ("KOL Tamsin Quarrel had his wallet compromised.",
                     "Prominent example trader and KOL Tamsin Quarrel had his wallet compromised.",
                     "Content creator Tamsin Quarrel lost funds."):
            out, flags = safety.sanitize(text)
            self.assertNotIn("Tamsin", out, text)
            self.assertNotIn("Quarrel", out, text)


class RoutedItemsGetTheNewsLaneNameReading(Scenario):
    """Blocking 3: items the news lane routes to the security lanes skipped its fail-closed name check, and a speaker
    named at the end of a Title Case headline was printed."""

    def run_one(self, title, slug):
        feeds = {"thedefiant": [{"title": title, "url": "https://thedefiant.io/news/blockchains/" + slug,
                                 "pub": "Wed, 25 Nov 2026 10:00:00 +0000",
                                 "desc": "Operators should upgrade their validator client before the next epoch."}]}
        return self.run_radar("2026-11-25", [], feeds, name=slug)

    def test_a_speaker_at_the_end_of_the_headline_is_held_not_listed(self):
        doc = self.run_one("Samplechain Pauses Bridge After Security Review, Says Mira Tollbridge",
                           "mira-tollbridge-samplechain-pauses-bridge")
        text = json.dumps(doc)
        self.assertNotIn("Tollbridge", text)
        self.assertNotIn("mira-tollbridge", text.lower())
        self.assertFalse([u for u in doc["unclustered"] if u.get("routed")])
        self.assertEqual([r["held"] for r in doc["ownerReview"]], ["routed-name"])
        self.assertEqual(doc["counts"]["ownerReview"], 1)

    def test_a_name_the_radar_cannot_place_is_held_not_listed(self):
        doc = self.run_one("Samplechain dev Quillfeather Urges Immediate Validator Upgrade", "quillfeather-urges-upgrade")
        text = json.dumps(doc)
        self.assertNotIn("Quillfeather", text)
        self.assertNotIn("quillfeather", text)
        self.assertEqual([r["held"] for r in doc["ownerReview"]], ["routed-name"])

    def test_the_speaker_pattern_never_takes_a_status_phrase(self):
        self.assertEqual(safety.sanitize("Stake DAO Warns of Forum Breach, Says Funds Unaffected")[0],
                         "Stake DAO Warns of Forum Breach, Says Funds Unaffected")
        self.assertIn("[named person]", safety.sanitize("Exchange Halts Withdrawals, Says Tamsin Quarrel")[0])
        self.assertEqual(safety.sanitize("Bridge Paused, Says Acmepen Labs")[0], "Bridge Paused, Says Acmepen Labs")


class AJudgmentNeedsADecisionVerb(unittest.TestCase):
    """Blocking 4: "judgment against" alone, or after a hedge or a future word, is not a decision."""

    def test_hedged_or_future_judgments_stay_alleged(self):
        for title in ("Judge weighs default judgment against Fixture founder", "Fixture faces possible judgment against it",
                      "Fixture could get default judgment against rival", "Lawyers expect judgment against Fixture next week",
                      "Fixture hopes to win judgment against SEC", "SEC to obtain judgment against Fixture",
                      "Judgment against Fixture expected Monday", "Fixture issues statement on SEC judgment"):
            self.assertEqual(general.stage_of("enforcement", title)[0], "alleged", title)

    def test_a_judgment_won_or_entered_is_decided(self):
        for title in ("Fixture Wins $1.37B Judgment Against Rival", "Court enters default judgment against Fixture",
                      "Fixture obtained summary judgment against SEC", "Fixture awarded $5 million judgment"):
            self.assertEqual(general.stage_of("enforcement", title)[0], "decided", title)


class FutureOrPossibleStagesAreNotFinal(unittest.TestCase):
    def test_a_possible_cancellation_is_not_cancelled(self):
        for title in ("Fixturechain may cancel upgrade", "Fixturechain plans to cancel upgrade"):
            self.assertNotEqual(general.stage_of("launch", title)[0], "cancelled", title)
        self.assertEqual(general.stage_of("launch", "Fixturechain cancels planned upgrade")[0], "cancelled")

    def test_a_rule_that_takes_effect_later_or_on_a_condition_is_not_in_force(self):
        for title in ("Fixtureland rules take effect Monday", "Fixtureland crypto tax takes effect this week",
                      "Fixtureland stablecoin rules come into force once signed"):
            self.assertNotEqual(general.stage_of("regulation", title)[0], "in-force", title)
        self.assertEqual(general.stage_of("regulation", "Fixtureland rules took effect")[0], "in-force")


class TwoActsOfOneAuthorityStayApart(unittest.TestCase):
    """Blocking 5: the authority's own words and different act objects made two acts one confirmed story."""

    def pair(self, a, ea, b, eb):
        block, _, _ = collect({"wire": [item(a, ea, when="2026-11-24T09:00:00Z")],
                               "ledger": [item(b, eb, sid="ledger", when="2026-11-24T11:00:00Z")]})
        return block["stories"]

    def test_two_deadlines_of_one_central_bank(self):
        stories = self.pair("Brazil central bank sets deadline for crypto exchange licensing",
                            "Exchanges must obtain a licence by February under the new rule.",
                            "Brazil central bank sets deadline for crypto exchange reporting",
                            "Exchanges must report client transfers by February under the new rule.")
        self.assertEqual(len(stories), 2, [s["title"] for s in stories])
        self.assertFalse([s for s in stories if s["status"] == "confirmed"])

    def test_licensing_rules_and_capital_requirements(self):
        stories = self.pair("Brazil central bank approves crypto exchange licensing rules",
                            "Exchanges must obtain a licence by February under the new rule.",
                            "Brazil central bank approves crypto exchange capital requirements",
                            "Exchanges must hold capital by February under the new rule.")
        self.assertEqual(len(stories), 2, [s["title"] for s in stories])


class ASpeakersDateOfANewAttack(Scenario):
    """Blocking 6: a report of a NEW attack dated by its speaker joined an older record."""

    def test_a_new_attack_dated_by_its_speaker_never_joins_an_older_record(self):
        records = [llama("2026-11-12", "Foobar Finance", 3_000_000, "Access Control", "Private Key Compromised",
                         description="An attacker drained Foobar Finance's hot wallet.")]
        feeds = {"coindesk": [{"title": "Foobar Finance hot wallet drained, exchange says",
                               "url": "https://www.coindesk.com/tech/2026/11/28/foobar-finance-drained",
                               "pub": "Sat, 28 Nov 2026 10:00:00 +0000",
                               "desc": "Foobar Finance said on Nov. 27 that attackers drained its hot wallet overnight."}]}
        doc = self.run_radar("2026-11-28", records, feeds)
        for incident in doc["top"] + doc["alsoSeen"]:
            if incident["dateUtc"] == "2026-11-12":
                self.assertNotIn("coindesk", [s["id"] for s in incident["sources"]])
        self.assertTrue(any(u["sourceId"] == "coindesk" for u in doc["unclustered"])
                        or any(i["dateUtc"] == "2026-11-27" for i in doc["top"] + doc["alsoSeen"]))

    def test_the_rule(self):
        ref = dt.date(2026, 11, 28)
        text = "Foobar Finance said on Nov. 27 that attackers drained its hot wallet overnight."
        self.assertEqual(cluster._event_dates(text, ref), [dt.date(2026, 11, 27)])
        self.assertEqual(cluster._event_dates(text, ref, follow_up=True), [])
        earlier = "The founder said on Nov. 28 that the exchange paid too little attention to security before an October breach."
        self.assertEqual(cluster._event_dates(earlier, ref), [])


class HistoryMatchesOneToOne(unittest.TestCase):
    """Blocking 8: one previous id passed to two of today's stories, and one carried the other's articles."""

    @staticmethod
    def story(category, urls, topic):
        return {"category": category, "docRef": None,
                "keys": {"orgs": ["fixturex"], "authorities": [], "topic": topic, "distinct": []},
                "sources": [{"url": u} for u in urls]}

    def test_the_story_that_shares_the_articles_takes_the_id(self):
        prev = {"id": "g-2026-11-27-fixturex-launch", "radarDate": "2026-11-28", "group": "business",
                "category": "launch", "urls": {"https://a.example/1", "https://b.example/2", "https://c.example/3"},
                "docRef": None, "orgs": frozenset({"fixturex"}), "auth": frozenset(),
                "topic": frozenset({"stablecoin", "bank"}), "distinct": frozenset()}
        history = {"stories": [prev]}
        other = self.story("company", ["https://d.example/4"], ["stablecoin", "bank", "plan"])
        same = self.story("launch", sorted(prev["urls"]), ["stablecoin", "bank"])
        assigned = general.assign_previous([other, same], history)
        self.assertIs(assigned.get(id(same)), prev)
        self.assertNotIn(id(other), assigned)


class ExcerptRedactedNamesKeepTheLinkWithheld(unittest.TestCase):
    def test_a_name_only_the_excerpt_redacted_still_withholds_the_link(self):
        block, _, _ = collect_outlets({"thedefiant": [
            ("Kraken Opens Custody Desk With Quillby", "Quillby said the desk opens to banks on Monday.",
             "2026-11-27T10:00:00Z", "news/kraken-quillby-custody-desk")]})
        for story in block["stories"]:
            for source in story["sources"]:
                self.assertNotIn("quillby", source["url"].lower())


class ARumoursOrganisationIsNeverTheActor(unittest.TestCase):
    def test_only_a_rumour_names_the_organisation(self):
        block, _, _ = collect_outlets({
            "cointelegraph": [("Brazil’s stock exchange pushes stablecoin launch back to 2027",
                               "Brazil’s stock exchange is working with six major financial institutions on a "
                               "real-backed stablecoin that could launch as early as the first quarter of 2027.",
                               "2026-11-27T12:39:54Z", "news/brazil-exchange-stablecoin-2027")],
            "coindesk": [("Brazil’s stock exchange teams up with major banks to launch real-pegged stablecoin",
                          "The token is backed one-to-one by reais, and other financial institutions can join from "
                          "launch.", "2026-11-27T10:51:27Z", "business/2026/11/27/x", ["Finance", "News"])],
            "cryptonews": [("Brazil’s stock exchange B3 reportedly to launch real-backed stablecoin in Q1 2027, sources "
                            "say", "Brazil’s stock exchange B3 partners with six financial institutions to launch Open "
                            "BRL in Q1 2027.", "2026-11-27T11:50:00Z", "x", ("News",))],
        })
        self.assertFalse([s["title"] for s in block["stories"] if s["title"].startswith("B3:")])


class SourcesSlugIsARumour(unittest.TestCase):
    def test_a_sources_slug_tail_is_a_rumour(self):
        v = general.assess_general({"kind": "news", "title": "Fixture trading firm is winding down operations",
                                    "excerpt": "The firm told clients it would return funds.",
                                    "url": "https://www.coindesk.com/business/2026/11/26/fixture-is-winding-down-sources",
                                    "categories": [], "publishedUtc": "2026-11-26T10:00:00Z"},
                                   general_source("coindesk"))
        if v["keep"]:
            self.assertTrue(v["flags"]["rumour"])


def general_source(sid):
    from .test_general_lane import source
    return source(sid)


class SocialPostsAreNeverPublished(PersonScenario):
    def test_a_linkedin_reference_is_withheld(self):
        record = acmepen()
        page = slowmist_page('<li><span class="time">2026-11-24</span><p><em>Hacked target:</em> Acmepen</p>'
                             '<p><em>Description of the event:</em> Acmepen reported unauthorized transfers.</p>'
                             '<p><em>Amount of loss:</em> $1,000,000</p><p><em>Attack method:</em> Private Key Leakage</p>'
                             '<p class="reference"><a href="https://www.linkedin.com/posts/example-share-123">ref</a></p></li>')
        doc, markdown = self.run_with_slowmist("2026-11-26", [record], page)
        self.assertNotIn("linkedin.com", json.dumps(doc) + markdown)


class PersonSeedsHaveNoNames(unittest.TestCase):
    """Minor: a person seed has no aliases or surfaces, so no news item can join it (pinned)."""

    def test_a_person_record_mention_has_no_aliases(self):
        from radarlib import parsers
        from .helpers import CTX
        from .test_regressions import BYID
        ctx = dict(CTX, runDate=dt.date(2026, 11, 26))
        items, _ = parsers.parse_slowmist(slowmist_page(PERSON_CASE), BYID["slowmist-hacked"], ctx)
        mentions, _ = cluster.build_mentions({"slowmist-hacked": {"status": "ok", "items": items}}, BYID,
                                             dt.date(2026, 11, 26))
        (m,) = mentions
        self.assertTrue(cluster.person_record(m))
        self.assertEqual((m.subject, m.aliases, m.surfaces), (None, set(), set()))


class NoNetworkReplaysReportCachedSources(unittest.TestCase):
    def test_a_cached_source_is_cached_not_stale(self):
        class Cache:
            def load(self, sid):
                return {"parserVersion": "v", "fetchedUtc": "2026-11-20T00:00:00Z", "httpStatus": 200, "items": [{"x": 1}]}

            def save(self, sid, record):
                raise AssertionError("a replay never writes the cache")

        class Robots:
            def allowed(self, url):
                raise AssertionError("a replay never asks robots.txt")

        result = fetch.collect_source({"id": "s", "url": "https://example.invalid/feed"}, lambda body, source: ([], []),
                                      fetch.NoNetworkClient(), Robots(), Cache(),
                                      dt.datetime(2026, 11, 29, tzinfo=dt.timezone.utc), "v")
        self.assertEqual((result["status"], result["items"], result["httpStatus"]), ("cached", [{"x": 1}], 200))
        self.assertTrue(any("no-network replay" in w for w in result["warnings"]))


class LongInputsStayFast(unittest.TestCase):
    def test_the_news_lane_patterns_are_linear_on_long_runs(self):
        for pattern, chunk in ((general.CLAIM_WORDS, "1."), (general.NO_FIGURE, "1."), (general._PRODUCT_AFTER, " ")):
            text = chunk * 10000 + "!"
            start = time.monotonic()
            pattern.search(text)
            self.assertLess(time.monotonic() - start, 0.5, pattern.pattern[:40])


if __name__ == "__main__":
    unittest.main()
