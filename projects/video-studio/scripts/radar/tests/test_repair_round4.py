"""Regression tests for the third independent check of the repair (2026-11-29, repair round 4: remove or narrow).

Each case failed before its fix (see the round's report for how that was shown). Every person, handle, company and
outlet a case invents is made up (Zentrix, Quorrin, Sampleland, Fixturecoin ...). Real organisations and places appear
only as the party a rule needs (South Korea, the SEC).
"""

import datetime as dt
import json
import os
import unittest

from radarlib import cluster, general

from .test_general_lane import collect, item
from .test_regressions import llama
from .test_verifier_fixes import PERSON_HANDLE, PERSON_NICK, PersonScenario, leaks, slowmist_case, slowmist_page


def _stories(block):
    return block["stories"] + block.get("singles", [])


# ---------------------------------------------------------------- B2: a person record joins only by its own words

class PersonRecordJoinsOnlyByNamingThePlatform(PersonScenario):
    def test_an_unrelated_organisation_on_the_same_chain_with_a_close_figure_never_takes_the_record(self):
        # the verifier's pair: an organisation's hot-wallet compromise, and the next day a private trader's own key
        # leaking from a note-taking app, same chain, figures within 1%, both "key" family, the organisation's record
        # mentions users. Nothing in the person's record names the organisation.
        rec = llama("2026-11-24", "Zentrix", 1_000_000, "Private Key Compromised", "Unknown",
                    description="Zentrix said its hot wallet was compromised and some users' deposits were affected.")
        rec["chain"] = ["Solana"]
        case = slowmist_case(f"{PERSON_NICK} (@{PERSON_HANDLE})",
                             f"Trader {PERSON_NICK} reported that the private key of their own Solana wallet leaked "
                             "from a note-taking app.", day="2026-11-25", loss="$1,005,000")
        doc, markdown = self.run_with_slowmist("2026-11-26", [rec], slowmist_page(case))
        incidents = doc["top"] + doc["alsoSeen"]
        self.assertEqual([i["protocol"] for i in incidents], ["Zentrix"])
        (zentrix,) = incidents
        self.assertEqual([s["id"] for s in zentrix["sources"]], ["defillama-hacks"])
        self.assertEqual([(e["by"], e["amountUsd"]) for e in zentrix["reportedLosses"]], [("defillama-hacks", 1_000_000.0)])
        self.assertEqual([(r["sourceId"], r["held"]) for r in doc["ownerReview"]], [("slowmist-hacked", "person-subject")])
        self.assertEqual(leaks(doc), [])
        self.assertEqual(leaks(markdown), [])

    def test_the_record_that_names_the_organisation_as_the_place_of_the_account_still_joins(self):
        rec = llama("2026-11-24", "Zentrix", 1_000_000, "Private Key Compromised", "Unknown",
                    description="Zentrix said some users' accounts were accessed.")
        rec["chain"] = ["Solana"]
        case = slowmist_case(f"{PERSON_NICK} (@{PERSON_HANDLE})",
                             f"Trader {PERSON_NICK} suspected unauthorized access to their Zentrix profile, where the "
                             "private key had been imported.", day="2026-11-25", loss="$1,000,000")
        doc, _ = self.run_with_slowmist("2026-11-26", [rec], slowmist_page(case))
        (zentrix,) = doc["top"] + doc["alsoSeen"]
        self.assertEqual(sorted(s["id"] for s in zentrix["sources"]), ["defillama-hacks", "slowmist-hacked"])
        self.assertEqual(doc["ownerReview"], [])
        # still only its structured fields
        slow = [s for s in zentrix["sources"] if s["id"] == "slowmist-hacked"][0]
        self.assertIn("record about an affected user", slow["title"])
        self.assertNotIn("note", json.dumps(slow).lower())


# ---------------------------------------------------------------- B3: delay wording is a stage that is not final

class DelayWordingDisputesAFinalStage(unittest.TestCase):
    def pair(self, a, ea, b, eb):
        block, _, _ = collect({"wire": [item(a, ea, sid="wire", when="2026-11-23T10:00:00Z")],
                               "ledger": [item(b, eb, sid="ledger", when="2026-11-23T12:00:00Z")]})
        return _stories(block)

    def test_passes_and_delays_give_a_non_final_stage_and_the_disagreement_note(self):
        stories = self.pair("Korea passes crypto stablecoin bill", "Lawmakers approved the stablecoin bill.",
                            "Korea delays crypto stablecoin bill vote", "The vote was delayed.")
        (story,) = [s for s in stories if s["category"] == "regulation"]
        self.assertEqual(sorted(x["id"] for x in story["sources"]), ["ledger", "wire"])
        self.assertIn(story["stage"], general.PROVISIONAL["regulation"])
        self.assertNotIn(story["stage"], ("passed", "in-force", "withdrawn"))
        self.assertIn("sources disagree on the stage", story["stageNote"] or "")

    def test_delay_words_read_as_a_non_final_regulation_stage(self):
        for title in ("Korea postpones vote on crypto stablecoin bill", "Sampleland lawmakers postpone stablecoin bill",
                      "Sampleland defers crypto tax vote", "Sampleland pushes back stablecoin bill vote",
                      "Sampleland puts off crypto licensing vote", "Sampleland stablecoin bill tabled",
                      "Sampleland stalls crypto bill"):
            stage = general.stage_of("regulation", title)[0]
            self.assertEqual(general.stage_class("regulation", stage), "provisional", (title, stage))

    def test_an_appeal_a_stay_or_an_adjournment_is_not_a_decision(self):
        for title in ("Fixturecoin files appeal of ruling", "Court stays ruling against Fixturecoin",
                      "Hearing in Fixturecoin case adjourned"):
            self.assertEqual(general.stage_of("enforcement", title)[0], "alleged", title)
        # a real decision still reads decided
        self.assertEqual(general.stage_of("enforcement", "Appeals court upholds ruling against Fixturecoin")[0], "decided")

    def test_a_launch_delay_still_disputes_a_launch(self):
        stories = self.pair("Ethereum launches Fixture upgrade on mainnet", "",
                            "Ethereum delays Fixture upgrade on mainnet", "")
        (story,) = stories
        self.assertNotEqual(story["stage"], "live")
        self.assertIn("sources disagree on the stage", story["stageNote"] or "")


# ---------------------------------------------------------------- minor: a ruling on a motion is not a decision

class ARulingOnAMotionIsNotADecision(unittest.TestCase):
    def test_motions_and_requests(self):
        for title in ("Judge denies summary judgment in Fixture case", "Court rejects Fixturecoin request to pause case",
                      "Judge grants Fixturecoin motion for more time", "Court denies bid to dismiss Fixturecoin suit"):
            self.assertEqual(general.stage_of("enforcement", title)[0], "alleged", title)


# ---------------------------------------------------------------- B4: the unclustered list gets the person test

from .test_regressions import Scenario  # noqa: E402


class ListedReportWithABareNameIsHeld(Scenario):
    def test_a_listed_report_named_after_a_victim_is_held_with_no_words_and_no_link(self):
        feeds = {"aiid": [dict(title="Quorrin Loses $40,000 To Voice-Clone Scam",
                               url="https://example.net/quorrin-voice-clone-scam", pub="Wed, 25 Nov 2026 10:00:00 GMT",
                               desc="A cloned voice of a relative asked for an urgent transfer.")]}
        doc = self.run_radar("2026-11-26", [], feeds)
        doc = doc[0] if isinstance(doc, tuple) else doc
        self.assertNotIn("quorrin", json.dumps(doc).lower())
        self.assertEqual(doc["unclustered"], [])
        (row,) = doc["ownerReview"]
        self.assertEqual((row["sourceId"], row["held"]), ("aiid", "person-subject"))
        self.assertNotIn("title", row)
        self.assertNotIn("url", row)
        self.assertTrue(row.get("urlRef"))

    def test_an_organisation_headline_is_still_listed(self):
        feeds = {"aiid": [dict(title="OpenAI Says Voice-Clone Scams Rose This Year",
                               url="https://example.net/openai-voice-clone-scams", pub="Wed, 25 Nov 2026 10:00:00 GMT",
                               desc="The company published a report on voice-clone fraud.")]}
        doc = self.run_radar("2026-11-26", [], feeds)
        doc = doc[0] if isinstance(doc, tuple) else doc
        self.assertEqual(doc["ownerReview"], [])


# ---------------------------------------------------------------- minor: held ids carry no hash of the name

class HeldIdsCarryNoHashOfTheName(Scenario):
    def _held(self, name, slug):
        item_ = {"title": f"{name} Loses $40,000 To Wallet Drainer",
                 "url": f"https://thedefiant.io/news/hacks/{slug}-loses-40000-to-wallet-drainer",
                 "pub": "Tue, 24 Nov 2026 10:00:00 GMT", "desc": f"{name} lost $40,000 after signing a malicious permit."}
        doc = self.run_radar("2026-11-24", [], {"thedefiant": [item_]}, name=slug)
        doc = doc[0] if isinstance(doc, tuple) else doc
        (row,) = [r for r in doc["ownerReview"] if r.get("held") == "person-subject"]
        return row

    def test_two_different_names_give_the_same_ids(self):
        a, b = self._held("Quorrin", "quorrin"), self._held("Vexley", "vexley")
        self.assertEqual((a["incidentId"], a["urlRef"]), (b["incidentId"], b["urlRef"]))
        self.assertRegex(a["incidentId"], r"^held-2026-11-2\d-1$")

    def test_a_held_news_story_id_is_a_counter(self):
        ids = []
        for title in ("Tessaly Introduces Bitcoin Reserve Bill", "Marrowby Introduces Bitcoin Reserve Bill"):
            block, _, private = collect({"wire": [item(title)]})
            (held,) = block["held"]
            self.assertEqual(held["reason"], "person-subject")
            self.assertEqual(held["id"], private["held"][0]["id"])
            ids.append(held["id"])
        self.assertEqual(ids[0], ids[1])
        self.assertRegex(ids[0], r"^g-\d{4}-\d\d-\d\d-held-1$")


# ---------------------------------------------------------------- minor: round-ups

class RoundupsAreListedAndAndMoreNoLongerDrops(Scenario):
    def test_and_more_alone_does_not_drop_an_incident_report(self):
        feeds = {"coindesk": [{"title": "Fixturex, Samplefi and more drained in $20 million exploit",
                               "url": "https://www.coindesk.com/tech/2026/11/24/fixturex-samplefi-drained",
                               "pub": "Tue, 24 Nov 2026 10:00:00 GMT",
                               "desc": "An attacker drained the lending protocols Fixturex and Samplefi."}]}
        doc = self.run_radar("2026-11-24", [], feeds)
        listed = doc["top"] + doc["alsoSeen"] + doc["unclustered"]
        # repair round 5: an unclustered item has no headline; it is listed, and not as a round-up
        self.assertTrue(any("and more drained" in (e.get("title") or "") or e.get("sourceId") == "coindesk"
                            for e in listed), listed)
        self.assertFalse(any(e.get("roundup") for e in doc["unclustered"]))

    def test_an_explicit_round_up_is_listed_with_its_reason_and_no_excerpt(self):
        feeds = {"coindesk": [{"title": "Fixturex drained of $5 million: the weekly round-up",
                               "url": "https://www.coindesk.com/tech/2026/11/24/fixturex-weekly",
                               "pub": "Tue, 24 Nov 2026 10:00:00 GMT",
                               "desc": "Crypto lending protocol Fixturex lost $5 million to an attacker."}]}
        doc = self.run_radar("2026-11-24", [], feeds)
        self.assertEqual(doc["top"] + doc["alsoSeen"], [])
        (entry,) = [e for e in doc["unclustered"] if e.get("roundup")]
        self.assertTrue(entry["reason"].startswith("round-up"))
        # neither the headline, the excerpt nor the link (its slug repeats the headline) is listed (repair round 5:
        # no unclustered entry carries words or a full link)
        self.assertNotIn("excerpt", entry)
        self.assertNotIn("title", entry)
        self.assertNotIn("url", entry)
        self.assertNotIn("Fixturex", json.dumps(doc["unclustered"]))
        self.assertNotIn("note", entry)


# ---------------------------------------------------------------- minors: novelty reason, replay header, price notes

from radarlib import render, safety, score  # noqa: E402


class SmallRound4Minors(unittest.TestCase):
    def test_novelty_never_calls_a_first_seen_date_the_incident_date(self):
        incident = {"dateUtc": None, "firstSeenUtc": "2026-11-28", "type": "other", "sources": []}
        value, reason = score.novelty_factor(incident, None, dt.date(2026, 11, 28), dt.date(2026, 11, 26), {})
        self.assertEqual(value, 1.0)
        self.assertNotIn("incident date inside", reason)
        dated = dict(incident, dateUtc="2026-11-27")
        self.assertIn("incident date inside", score.novelty_factor(dated, None, dt.date(2026, 11, 28),
                                                                   dt.date(2026, 11, 26), {})[1])

    def test_token_moves_and_trading_volume_are_price_talk_for_the_notes(self):
        for text in ("The token fell about 94% in an hour in two pools.", "Its token fell 13.5% in two hours.",
                     "Two rivals each handled more perps volume than Fixturex.", "It once handled $500 million in daily trades."):
            self.assertTrue(safety.market_move(text), text)
        self.assertFalse(safety.market_move("The attacker drained 94% of the pool."))

    def test_a_trading_volume_excerpt_gets_the_leave_that_out_note_whatever_the_outlet(self):
        block, _, _ = collect({"ledger": [item("Bluefin launches Fixture perps exchange on Sui",
                                               "Two rivals each handled more Sui perps volume than Bluefin last month.",
                                               sid="ledger")]})
        notes = " ".join(n for s in _stories(block) for n in s.get("notes", []))
        self.assertIn("leave that out", notes)


class ReplayHeader(Scenario):
    def test_the_md_header_says_replay_when_no_request_was_made(self):
        doc = self.run_radar("2026-11-24", [], {"coindesk": [{"title": "Fixturex drained of $5 million",
                                                              "url": "https://www.coindesk.com/tech/2026/11/24/fixturex",
                                                              "pub": "Tue, 24 Nov 2026 10:00:00 GMT", "desc": ""}]})
        doc = doc[0] if isinstance(doc, tuple) else doc
        live = dict(doc, mode="live", httpRequests=0)
        self.assertIn("(replay, no network)", render.render_markdown(live).splitlines()[2])
        self.assertIn("(live run)", render.render_markdown(dict(live, httpRequests=12)).splitlines()[2])
