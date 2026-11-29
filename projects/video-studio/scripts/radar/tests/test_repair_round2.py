"""Regression tests for the second independent check of the repair (2026-11-29, repair round 2).

Each case failed before its fix (see the round's report for how that was shown). Every person, handle, company and
outlet a case invents is made up (Fixturetrade, Acmex, Betaswap, Acmepen, Halvek, Quorrin, Vexley ...). Real
organisations appear only as the party a rule needs (Kraken, Thailand, the US Senate, Binance).
"""

import json
import unittest

from radarlib import general

from .test_general_lane import JAPAN, SPAIN, collect, collect_outlets, item


def _stories(block):
    return block["stories"] + block.get("singles", [])


BOILER = "Kraken, the San Francisco-based cryptocurrency exchange founded in 2011, said in a statement on Tuesday"


class OneSharedWordNeverJoinsTwoCompanyEvents(unittest.TestCase):
    """B1: one shared organisation and one shared headline word joined two events of one company when the excerpts
    shared a calendar day or five words of company boilerplate."""

    def pair(self, a, ea, b, eb):
        block, _, _ = collect({"wire": [item(a, ea, sid="wire", when="2026-11-23T10:00:00Z")],
                               "ledger": [item(b, eb, sid="ledger", when="2026-11-24T09:00:00Z")]})
        return _stories(block)

    def test_company_boilerplate_never_joins_a_launch_and_an_acquisition(self):
        stories = self.pair("Kraken launches tokenized stock trading in Europe",
                            BOILER + " that the regulated venue will serve customers across Europe.",
                            "Kraken acquires stock brokerage Fixturetrade",
                            BOILER + " that the regulated venue will serve customers across Europe.")
        self.assertEqual(len(stories), 2, [s["title"] for s in stories])
        self.assertFalse(any(s["status"] == "confirmed" for s in stories))

    def test_a_day_named_only_in_both_excerpts_never_joins_them(self):
        stories = self.pair("Kraken launches tokenized stock trading in Europe",
                            "Kraken said the service starts on Dec. 4 for customers in Europe.",
                            "Kraken acquires stock brokerage Fixturetrade",
                            "Kraken said the deal closes on Dec. 4, subject to approval.")
        self.assertEqual(len(stories), 2, [s["title"] for s in stories])

    def test_a_day_one_headline_names_still_joins_one_event(self):
        # the live day's shape: "Bluefin to Shut Down Perpetual Futures on Sui Dec. 4" and a report whose excerpt
        # names the day (made-up company on a known exchange name's place: Kraken)
        stories = self.pair("Kraken to shut down perpetual futures on Dec. 4",
                            "Kraken told traders to close positions before the cutoff.",
                            "Kraken to shut down perps, refocus on spot trading",
                            "Kraken will close its perps platform on Dec. 4.")
        self.assertEqual(len(stories), 1, [s["title"] for s in stories])


class SameActAloneNeverConfirms(unittest.TestCase):
    """B2: same_act merged two acts of one jurisdiction that share a verb and an audience noun ("to allow tourists")
    or a stage verb and the act's object ("advances ... legislation"), and the merged story came out confirmed."""

    def pair(self, a, ea, b, eb):
        block, _, _ = collect({"wire": [item(a, ea, sid="wire", when="2026-11-23T10:00:00Z")],
                               "ledger": [item(b, eb, sid="ledger", when="2026-11-24T09:00:00Z")]})
        return _stories(block)

    def test_two_tourist_acts_of_one_country_stay_apart(self):
        stories = self.pair("Thailand to allow tourists to pay with crypto in Phuket",
                            "Foreign tourists can pay with crypto at shops in Phuket under a pilot.",
                            "Thailand to allow tourists to convert crypto to baht",
                            "Foreign tourists can convert crypto to baht at licensed exchanges under a pilot.")
        self.assertEqual(len(stories), 2, [s["title"] for s in stories])
        self.assertFalse(any(s["status"] == "confirmed" for s in stories))

    def test_two_bills_a_committee_advances_stay_apart(self):
        stories = self.pair("US Senate committee advances crypto market structure legislation",
                            "Senators advanced the market structure legislation in committee.",
                            "US Senate committee advances stablecoin yield legislation",
                            "Senators advanced the stablecoin legislation in committee.")
        self.assertEqual(len(stories), 2, [s["title"] for s in stories])
        self.assertFalse(any(s["status"] == "confirmed" for s in stories))

    def test_a_story_joined_only_by_topic_words_is_developing(self):
        # Japan's review: one act, told in two outlets' words, with no shared document or organisation
        block, _, _ = collect_outlets(JAPAN)
        (story,) = block["stories"]
        self.assertEqual(story["status"], "developing")
        self.assertIn("joined by topic words only, no shared document or organisation", story["statusReason"])

    def test_spains_decree_is_one_developing_story(self):
        # the pinned pair the round-1 repair swapped out of test_unmerged_reports_of_one_authority_point_at_each_other:
        # Spain's four outlets are one story, and same_act alone never confirms it
        block, _, _ = collect_outlets(SPAIN)
        (story,) = block["stories"]
        self.assertEqual(len(story["sources"]), 4)
        self.assertEqual(story["status"], "developing")


if __name__ == "__main__":
    unittest.main()


# ---------------------------------------------------------------- B3: a person record joins an organisation's record

from .test_regressions import llama  # noqa: E402
from .test_verifier_fixes import PERSON_HANDLE, PERSON_NICK, PersonScenario, leaks, slowmist_case, \
    slowmist_page  # noqa: E402


def _by_protocol(incidents):
    return {i["protocol"]: i for i in incidents}


class PersonRecordNeedsAUserSideOrganisationRecord(PersonScenario):
    def test_an_admin_key_hack_never_takes_a_private_wallets_loss(self):
        # (A) same chain, dates one day apart, figures within 1%, both "key" family: but the organisation's record
        # describes its own admin key, not its users' losses
        beta = llama("2026-11-24", "Betaswap", 1_005_000, "Infrastructure", "Private Key Compromised",
                     description="Betaswap's admin private key was compromised.")
        beta["chain"] = ["Solana"]
        page = slowmist_page(slowmist_case(f"{PERSON_NICK} (@{PERSON_HANDLE})",
                                           f"Trader {PERSON_NICK} had their Solana wallet compromised after signing a "
                                           "malicious transaction.", day="2026-11-25"))
        doc, markdown = self.run_with_slowmist("2026-11-26", [beta], page)
        incidents = _by_protocol(self.incidents(doc))
        self.assertEqual([e["by"] for e in incidents["Betaswap"]["reportedLosses"]], ["defillama-hacks"])
        self.assertEqual(sorted(s["id"] for s in incidents["Betaswap"]["sources"]), ["defillama-hacks"])
        self.assertEqual([r["sourceId"] for r in doc["ownerReview"] if r.get("held") == "person-subject"],
                         ["slowmist-hacked"])
        self.assertEqual(leaks(doc), [])
        self.assertEqual(leaks(markdown), [])

    def test_a_phishing_account_loss_never_joins_an_oracle_hack_by_name(self):
        # (C) the person's record names the organisation's account but has no figure; the organisation's record is
        # an oracle hack, another kind of attack than a phishing loss
        acme = llama("2026-11-24", "Acmepen", 9_000_000, "Protocol Logic", "Oracle Manipulation",
                     description="Acmepen lending market oracle manipulation drained its pools.")
        page = slowmist_page(slowmist_case(f"{PERSON_NICK} (@{PERSON_HANDLE})",
                                           f"Trader {PERSON_NICK} said their Acmepen account was compromised.",
                                           loss="-", method="Phishing"))
        doc, markdown = self.run_with_slowmist("2026-11-26", [acme], page)
        incidents = _by_protocol(self.incidents(doc))
        self.assertEqual(sorted(s["id"] for s in incidents["Acmepen"]["sources"]), ["defillama-hacks"])
        self.assertEqual([r["sourceId"] for r in doc["ownerReview"] if r.get("held") == "person-subject"],
                         ["slowmist-hacked"])
        self.assertEqual(leaks(doc), [])
        self.assertEqual(leaks(markdown), [])


# ---------------------------------------------------------------- B4: a rule in force only on a condition

class ConditionalTakeEffectIsNotFinal(unittest.TestCase):
    def test_a_condition_still_ahead_is_one_step_short(self):
        for title in ("Crypto tax law to take effect after president signs it",
                      "Stablecoin bill takes effect once the king signs",
                      "Crypto licensing rules take effect upon publication in the gazette",
                      "Brazil crypto rules take effect when central bank finalizes guidance",
                      "Rules come into force once signed"):
            with self.subTest(title=title):
                self.assertEqual(general.stage_of("regulation", title)[0], "advanced")

    def test_a_future_take_effect_is_never_in_force(self):
        self.assertEqual(general.stage_of("regulation", "Crypto rules to take effect")[0], "passed")
        self.assertEqual(general.stage_of("regulation", "Crypto rules will take effect")[0], "proposed")

    def test_in_force_now_still_reads_in_force(self):
        for title in ("Crypto rules take effect", "Stablecoin law comes into force",
                      "Crypto rules took effect after months of delay"):
            with self.subTest(title=title):
                self.assertEqual(general.stage_of("regulation", title)[0], "in-force")


# ---------------------------------------------------------------- B6: a risky subject from news items is held

from .test_regressions import Scenario  # noqa: E402

QUORRIN = {"title": "Quorrin Loses $40,000 To Wallet Drainer",
           "url": "https://thedefiant.io/news/hacks/quorrin-loses-40000-to-wallet-drainer",
           "pub": "Tue, 24 Nov 2026 10:00:00 GMT", "desc": "Quorrin lost $40,000 after signing a malicious permit."}


class RiskySubjectsAreHeldNotListed(Scenario):
    def test_a_probable_persons_loss_is_held_with_a_neutral_id_and_no_link(self):
        doc = self.run_radar("2026-11-24", [], {"thedefiant": [dict(QUORRIN)]})
        text = json.dumps(doc, ensure_ascii=False).lower()
        self.assertEqual(doc["top"] + doc["alsoSeen"], [])
        self.assertEqual(doc["laneTop"], {"crypto": [], "ai": []})
        self.assertNotIn("quorrin", text)
        (row,) = [r for r in doc["ownerReview"] if r.get("held") == "person-subject"]
        self.assertEqual(row["sourceId"], "thedefiant")
        self.assertRegex(row["incidentId"], r"^held-2026-11-2\d-\d+$")  # repair round 4: a counter, no hash
        self.assertRegex(row["urlRef"], r"^ref-\d{4}-\d\d-\d\d-\d+$")
        self.assertNotIn("url", row)


# ---------------------------------------------------------------- B5: routed items with a name

HALVEK = {"title": "Halvek Urges Immediate Wallet Upgrade After Bug",
          "url": "https://thedefiant.io/news/defi/halvek-urges-immediate-wallet-upgrade",
          "pub": "Tue, 24 Nov 2026 10:00:00 GMT",
          "desc": "A pseudonymous developer, Halvek, said he found the bug and users should update now."}


class RoutedItemsWithAnUnplacedOpeningNameAreHeld(Scenario):
    def check(self, desc):
        doc = self.run_radar("2026-11-24", [], {"thedefiant": [dict(HALVEK, desc=desc)]})
        self.assertNotIn("halvek", json.dumps(doc, ensure_ascii=False).lower())
        self.assertEqual([u for u in doc["unclustered"] if u.get("routed")], [])
        self.assertEqual([r["held"] for r in doc["ownerReview"]], ["routed-name"])

    def test_role_before_the_name(self):
        self.check(HALVEK["desc"])

    def test_role_after_the_name(self):
        self.check("Halvek, a pseudonymous developer, said he found the bug and users should update now.")

    def test_no_role_at_all(self):
        self.check("The fix ships today; users should update now.")


class PseudonymousRolesAreRedacted(unittest.TestCase):
    def test_both_appositive_forms(self):
        from radarlib import safety
        for text in ("A pseudonymous developer, Halvek, said he found the bug.",
                     "Halvek, a pseudonymous developer, said he found the bug.",
                     "An anonymous builder named Halvek posted a fix."):
            with self.subTest(text=text):
                self.assertNotIn("Halvek", safety.sanitize(text)[0])
        # a firm that develops something is not a person
        self.assertIn("Offchain Labs", safety.sanitize("Offchain Labs, the developer of Arbitrum, said.")[0])


# ---------------------------------------------------------------- B7: a person speaking is never an incident source

import os  # noqa: E402


class APersonSpeakingIsNeverAnIncidentSource(Scenario):
    def test_the_founders_view_is_held_not_a_source(self):
        record = llama("2026-11-23", "Acmex", 1_000_000, "Infrastructure", "Private Key Compromised",
                       description="Acmex hot wallet drained after a key compromise.")
        feeds = {
            "coindesk": [{"title": "Acmex hacked for $1 million in hot wallet breach",
                          "url": "https://www.coindesk.com/tech/2026/11/23/acmex-hacked",
                          "pub": "Mon, 23 Nov 2026 12:00:00 GMT",
                          "desc": "Acmex said attackers drained $1 million from a hot wallet."}],
            "cryptonews": [{"title": "Vexley Marrow says Acmex lost focus on security before $1M hack",
                            "url": "https://crypto.news/vexley-marrow-acmex-lost-focus/",
                            "pub": "Tue, 24 Nov 2026 12:00:00 GMT",
                            "desc": "Speaking at a fixture conference, the exchange's founder and former CEO said the "
                                    "hack of Acmex came after years of cost cutting."}]}
        doc = self.run_radar("2026-11-24", [record], feeds)
        with open(os.path.join(self.tmp, "run", "out", "2026-11-24.md"), encoding="utf-8") as fh:
            markdown = fh.read()
        text = json.dumps(doc, ensure_ascii=False) + markdown
        (acmex,) = [i for i in self.incidents(doc) if i["protocol"] == "Acmex"]
        self.assertNotIn("cryptonews", [s["id"] for s in acmex["sources"]])
        for needle in ("founder and former", "lost focus", "Vexley", "Marrow", "vexley-marrow"):
            self.assertNotIn(needle, text)
        (row,) = [r for r in doc["ownerReview"] if r.get("held") == "person-speaker"]
        self.assertEqual(row["sourceId"], "cryptonews")
        self.assertNotIn("url", row)

    def test_a_held_speaker_is_never_routed_back_or_held_twice(self):
        feeds = {"thedefiant": [{"title": "Vexley Marrow Claims Theoretical Shortcut for Bitcoin Key Math",
                                 "url": "https://thedefiant.io/news/security/vexley-marrow-claims-shortcut",
                                 "pub": "Fri, 27 Nov 2026 12:00:00 GMT",
                                 "desc": "The result hinges on a construction that a wallet maker's researcher says is "
                                         "still under review."}]}
        doc = self.run_radar("2026-11-28", [], feeds)
        rows = [r for r in doc["ownerReview"] if r["sourceId"] == "thedefiant"]
        self.assertEqual(len(rows), 1, rows)
        self.assertEqual([u for u in doc["unclustered"] if u["sourceId"] == "thedefiant"], [])


# ---------------------------------------------------------------- minor items

import time  # noqa: E402

from .test_general_lane import kept  # noqa: E402


class MinorItems(unittest.TestCase):
    def test_a_coin_purchase_keeps_the_holdings_rule(self):
        self.assertEqual(kept("Strategy adds bitcoin custody services for clients after buying 10,000 BTC"),
                         ("excluded", "holdings"))
        self.assertEqual(kept("Kraken adds bitcoin custody services for clients")[0], "launch")

    def test_the_report_tail_is_linear_on_long_whitespace(self):
        from radarlib import safety
        started = time.monotonic()
        self.assertIsNone(safety.strong_hedge(" " * 20000 + "x"))
        self.assertLess(time.monotonic() - started, 0.5)
        self.assertEqual(safety.strong_hedge("Exchange hacked:      report. Developing"), "report")
        self.assertEqual(safety.strong_hedge("Exchange hacked, a report says"), "report")
        self.assertIsNone(safety.strong_hedge("Exchange reports hack"))

    def test_a_tier_c_headline_never_names_the_actor(self):
        block, _, _ = collect({
            "wire": [item("Brazil's stock exchange launches tokenized bond trading",
                          "The exchange said trading opened on Monday for tokenized bonds.")],
            "post": [item("Brazil's stock exchange B3 launches tokenized bond trading",
                          "B3 said trading opened on Monday for tokenized bonds.", sid="post",
                          when="2026-11-24T11:00:00Z")]})
        (story,) = block["stories"]
        self.assertEqual(story["actors"], [])
        self.assertNotIn("B3", story["title"])


class RoundupsAreCounted(Scenario):
    def test_a_dropped_round_up_is_counted_in_a_warning(self):
        # repair round 4: only explicit round-up words drop an item ("... and more" alone no longer does), and the
        # dropped item is listed with its reason
        feeds = {"coindesk": [{"title": "DeFi lender Fixturex exploited for $5 million: weekly recap",
                               "url": "https://www.coindesk.com/tech/2026/11/24/fixturex",
                               "pub": "Tue, 24 Nov 2026 10:00:00 GMT",
                               "desc": "Crypto lending protocol Fixturex lost $5 million to an attacker."}]}
        doc = self.run_radar("2026-11-24", [], feeds)
        self.assertTrue(any("round-up item(s)" in w for w in doc["warnings"]), doc["warnings"])


class RoutedExcerptsCarryNoPriceTalk(Scenario):
    def test_a_routed_items_price_excerpt_is_cleared(self):
        feeds = {"thedefiant": [{"title": "Solana Urges Immediate Validator Upgrade on Its Mainnet",
                                 "url": "https://thedefiant.io/news/blockchains/solana-urges-upgrade",
                                 "pub": "Tue, 24 Nov 2026 10:00:00 GMT",
                                 "desc": "SOL price fell 13.5% in two hours after the notice; operators should upgrade."}]}
        doc = self.run_radar("2026-11-24", [], feeds)
        routed = [u for u in doc["unclustered"] if u.get("routed")]
        self.assertEqual(len(routed), 1, doc["unclustered"])
        for entry in routed:
            self.assertNotIn("13.5%", entry["excerpt"])
