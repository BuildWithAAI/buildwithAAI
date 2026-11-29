"""Repair round 10: the public row's chains come only from a tracker record's own chain field (P1).

The full file reads chains from an article's text too (classify.chains_in_text, for clustering). The public copy
publishes only the chains that a record of a tracker on vet.ORGANISATION_TRACKERS lists in its own field (recordChains,
or for a file written before that field the "chains:" field of the record's parser-built excerpt). A row with no such
record publishes chains []. So a person's nickname that equals a chain entry never reaches the public copy as a chain.

Every person name here is made up (Quorrin Vexley); Zentrix and Brindle are entries of a made-up allowlist and
Nimbuschain is a made-up chain. Stellar is used only as a chain name the radar's chain patterns know.
"""

import copy
import json
import unittest

from radarlib import GENERAL_SCHEMA, general, publish, vet

from .test_public_copy_r3 import rec
from .test_public_copy_r4 import CD, item, rows_of
from .test_public_copy_r6 import ALLOW6, D1, R1, _AllowlistPatched, org_member, org_source
from .test_public_copy_d6 import full_doc, news_row

CHAIN = "Stellar"
ALLOW10 = copy.deepcopy(ALLOW6)
ALLOW10["chains"] = list(ALLOW10.get("chains") or []) + [CHAIN]
# the finding's shapes: a made-up person whose nickname is a chain entry
SHAPES = {
    "parenthesis-name": f"{CHAIN} (Quorrin Vexley) lost $2 million.",
    "millionaire": f"{CHAIN}, a crypto millionaire, lost $2 million.",
    "real-name": f"{CHAIN}, real name Quorrin Vexley, lost $2 million.",
}


def strip_marks(full):
    """The stored full file with every mark the public copy could lean on removed (re-projection from scratch)."""
    out = copy.deepcopy(full)
    for r in rows_of(out):
        for k in ("publicOmit", "subjectVetted", "subjectCanonical", "subjectBasis", "actorsVetted"):
            r.pop(k, None)
    return out


class _Allow10(_AllowlistPatched):
    def setUp(self):
        super().setUp()
        from unittest import mock
        from radarlib import classify
        patcher = mock.patch.object(vet, "_allowlist", lambda allowlist=None: ALLOW10 if allowlist is None else allowlist)
        patcher.start()
        self.addCleanup(patcher.stop)
        cache = mock.patch.dict(classify._ALLOWLIST_CACHE, {classify._ALLOWLIST: ALLOW10}, clear=True)
        cache.start()
        self.addCleanup(cache.stop)


class ChainsOnlyFromATrackerRecord(_Allow10):

    def test_a_nickname_that_is_a_chain_entry_is_never_published(self):
        for label, text in SHAPES.items():
            with self.subTest(case=label):
                full, public, ptext = self.run_radar(R1, name=label, feeds={"coindesk": [
                    item(f"{CHAIN} drained of $2 million", CD + label, text)]})
                self.assertIn(CHAIN, [c for r in rows_of(full) for c in r.get("chains") or ()],
                              "the full file keeps the text's chain for clustering")
                self.assertEqual([r.get("chains") for r in public["top"] + public["alsoSeen"]],
                                 [[] for _ in public["top"] + public["alsoSeen"]])
                self.assertNotIn(CHAIN.lower(), ptext.lower())
                again = publish.public_doc(strip_marks(full), self.config)
                self.assertNotIn(CHAIN.lower(), json.dumps(again).lower())
                self.assertEqual(publish.validate_public(again, self.config), [])

    def test_a_record_publishes_its_own_chains_only(self):
        _full, public, _text = self.run_radar(
            R1, name="org", records=[rec("Zentrix", "The exchange paused withdrawals.", amount=5000000, target="CEX")],
            feeds={"coindesk": [item("Zentrix exploited for $5 million", CD + "org",
                                     f"Funds were bridged to {CHAIN} and Nimbuschain.")]})
        self.assertEqual([(r.get("subject"), r["chains"]) for r in public["top"] + public["alsoSeen"]],
                         [("Zentrix", ["Nimbuschain"])])

    def test_the_stored_field_and_the_legacy_excerpt(self):
        cfg = publish.load_sources_cfg()
        row = news_row("Brindle", f"{CHAIN} and Nimbuschain were named.", chains=[CHAIN, "Nimbuschain"])
        out = publish.public_doc(full_doc([row]), cfg, ALLOW10)
        self.assertEqual([r["chains"] for r in out["top"]], [[]], "news only: no chains")
        # a full file written since this round: the record's own field
        src = dict(org_source("Brindle"), recordChains=["Nimbuschain"],
                   excerpt=f"Brindle · {D1} · loss not stated · chains: {CHAIN}")
        out = publish.public_doc(full_doc([dict(row, sources=[src] + row["sources"])]), cfg, ALLOW10)
        self.assertEqual([r["chains"] for r in out["top"]], [["Nimbuschain"]], "the field wins over the excerpt")
        # a file written before the field: the "chains:" field of the record's parser-built excerpt
        legacy = {k: v for k, v in src.items() if k != "recordChains"}
        out = publish.public_doc(full_doc([dict(row, sources=[legacy] + row["sources"])]), cfg, ALLOW10)
        self.assertEqual([r["chains"] for r in out["top"]], [[CHAIN]])
        # a structured record of a tracker off the closed list gives none
        other = dict(src, id="slowmist-hacked")
        out = publish.public_doc(full_doc([dict(row, sources=[other] + row["sources"])]), cfg, ALLOW10)
        self.assertEqual([r["chains"] for r in out["top"]], [[]])

    def test_the_validator_refuses_chains_without_an_organisation_tracker(self):
        cfg = publish.load_sources_cfg()
        row = news_row("Brindle", "The protocol paused deposits.")
        out = publish.public_doc(full_doc([row]), cfg, ALLOW10)
        self.assertEqual(publish.validate_public(out, cfg, ALLOW10), [])
        planted = copy.deepcopy(out)
        planted["top"][0]["chains"] = [CHAIN]
        self.assertEqual(publish.validate_public(planted, cfg, ALLOW10),
                         ["top[].chains: no structured organisation record among its sources (P1)"])


def story(sid, actors, sources=()):
    return {"id": sid, "lane": "general", "category": "launch", "categoryLabel": general.CATEGORY_LABEL["launch"],
            "stage": "live", "stageLabel": general.STAGE_LABEL["live"], "stageClass": "final", "status": "developing",
            "dateUtc": D1, "firstRadarDate": "2026-11-26", "personRisk": False, "actors": list(actors),
            "jurisdictions": [], "figures": [], "keys": {"orgs": list(actors), "authorities": []},
            "sources": list(sources)}


def with_stories(stories):
    doc = full_doc([])
    doc["general"] = {"schema": GENERAL_SCHEMA, "lane": "general", "stories": stories, "singles": [], "top": []}
    return doc


class RulesOfRound9WithoutATest(_AllowlistPatched):
    """verify10's surviving mutants M19, M21, M24 and M36: one made-up case each."""

    def setUp(self):
        super().setUp()
        self.cfg = publish.load_sources_cfg()

    def test_the_validator_refuses_story_actors_without_an_organisation_tracker(self):
        out = publish.public_doc(with_stories([story("g-2026-11-25-zentrix-launch", ["Zentrix"], [org_source("Zentrix")])]),
                                 self.cfg, ALLOW6)
        self.assertEqual([s["actors"] for s in out["general"]["stories"]], [["Zentrix"]])
        self.assertEqual(publish.validate_public(out, self.cfg, ALLOW6), [])
        planted = copy.deepcopy(out)
        planted["general"]["stories"][0]["sources"] = []
        self.assertEqual(publish.validate_public(planted, self.cfg, ALLOW6),
                         ["general.stories[].actors: no structured organisation record among its sources (D6)"])

    def test_a_story_named_before_d6_is_numbered_after_the_others(self):
        # a full file written before D6: the first story had the named id of an allowlisted actor (no record), the
        # second an unvetted actor's id, published then as neutral number 1; that number stays
        named = story("g-2026-11-25-zentrix-launch", ["Zentrix"])
        other = story("g-2026-11-25-marlowfen-launch", ["Marlowfen"])
        out = publish.public_doc(with_stories([named, other]), self.cfg, ALLOW6)
        self.assertEqual([s["id"] for s in out["general"]["stories"]],
                         ["g-2026-11-25-launch-w20261126-2", "g-2026-11-25-launch-w20261126-1"])

    def test_the_run_marks_a_tied_rows_record_backed_sibling_in_the_full_file(self):
        # a news-only row tied to a person (no record: not vetted) and a DefiLlama-backed row of the same entry, lane
        # and day: the FULL file marks both, so the daily never picks the sibling the public copy leaves out
        full, public, text = self.run_radar(
            R1, name="sib", records=[rec("Brindle", "The protocol paused deposits.", amount=5000000)],
            feeds={"coindesk": [item("Brindle phishing: trader loses $40,000", CD + "sib",
                                     "Brindle, a crypto trader, lost $40,000 in a phishing scam.")]})
        rows = rows_of(full)
        self.assertEqual(sorted((bool(r.get("subjectVetted")), r.get("publicOmit")) for r in rows),
                         [(False, "personRecord"), (True, "personRecord")])
        self.assertEqual(rows_of(public), [])
        self.assertNotIn("brindle", text.lower())

    def test_a_stored_category_with_spaces_still_backs_the_name(self):
        src = dict(org_source("Zentrix"), recordCategory=" CEX ")
        self.assertEqual(vet.public_subject({"protocol": "Zentrix", "sources": [src]}, (), ALLOW6), "Zentrix")
        self.assertEqual(vet.record_vetted("Zentrix", vet.records(None, [org_member("Zentrix", " CEX ")]), ALLOW6),
                         "Zentrix")


if __name__ == "__main__":
    unittest.main()
