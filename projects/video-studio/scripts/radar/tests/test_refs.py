"""Name-free refs, votes and history on refs (public-copy spec 2.3, 2.4, 4.2, 4.3).

A day-two run that has only the PUBLIC copy of day one must still work: ids carry through shared refs or the fallback
key, sources carry by their vote, records already seen stay seen, and nothing crashes or invents. The public day-one
file here is a small stand-in built by public_copy() below (the real projection is radarlib.publish, a later unit): it
keeps only the structured fields the readers use, never a title, excerpt, link or unvetted name. Every name is made
up (Zorblex, Quorrinswap, Example Wire ...).
"""

import datetime as dt
import json
import os
import unittest

from radarlib import cluster, general, history, score
from radarlib.cluster import Carried, article_ref, ref_identity, ref_in, ref_seen, refs_equal, vote_of

from .test_regressions import ZORBLEX_DAY1, Scenario, llama

# day one with a stated incident date (the fallback key compares dateUtc)
ZORBLEX_DATED = {sid: [dict(item, desc=item["desc"] + " The attack happened on Nov. 22.") for item in items]
                 for sid, items in ZORBLEX_DAY1.items()}

SOURCE_KEYS = ("id", "ref", "tier", "kind", "publisher", "publishedUtc", "eventDate", "eventDateFrom", "tracker",
               "roundup", "listedReport", "carried", "carriedFrom", "vote")


def public_copy(doc):
    """A stand-in for the public projection: structured fields, refs and vetted names only."""
    def incident(inc):
        out = {k: inc.get(k) for k in ("id", "lane", "type", "status", "dateUtc", "firstSeenUtc")}
        if inc.get("subjectVetted"):
            out["subject"] = inc["subjectCanonical"]
        out["sources"] = [{k: s[k] for k in SOURCE_KEYS if k in s} for s in inc["sources"]]
        if any(s.get("hedge") for s in inc["sources"]):
            for s, full in zip(out["sources"], inc["sources"]):
                s["hedged"] = bool(full.get("hedge"))
        out["reportedLosses"] = [{k: e[k] for k in ("amountUsd", "by", "tier", "field", "ref") if k in e}
                                 for e in inc["reportedLosses"]]
        return out
    return {"schema": history.PUBLIC_SCHEMA, "mode": "live", "runDate": doc["runDate"],
            "top": [incident(i) for i in doc["top"] if not i.get("personRisk")],
            "alsoSeen": [incident(i) for i in doc["alsoSeen"] if not i.get("personRisk")],
            "seenRecordRefs": doc.get("seenRecordRefs", [])}


class Refs(unittest.TestCase):
    def test_news_and_record_forms(self):
        self.assertEqual(cluster.news_ref("coindesk", "2026-11-23T09:00:00+00:00"), "coindesk@2026-11-23T09:00:00Z")
        self.assertIsNone(cluster.news_ref("coindesk", None))
        self.assertIsNone(cluster.news_ref("Not An Id", "2026-11-23T09:00:00Z"))
        self.assertEqual(cluster.record_ref("defillama-hacks", "2026-11-20", 1_234_567.6), "defillama-hacks@2026-11-20$1234568")
        self.assertEqual(cluster.record_ref("defillama-hacks", "2026-11-20", None), "defillama-hacks@2026-11-20$na")
        self.assertEqual(article_ref({"id": "slowmist-hacked", "kind": "structured", "eventDate": "2026-11-20"}),
                         "slowmist-hacked@2026-11-20$na")
        self.assertEqual(article_ref({"id": "decrypt", "kind": "news", "publishedUtc": "2026-11-24T08:00:00Z",
                                      "url": "https://decrypt.example/quorrin-vexley-story"}),
                         "decrypt@2026-11-24T08:00:00Z")
        # an entry's own ref wins; a malformed one is recomputed
        self.assertEqual(article_ref({"ref": "decrypt@2026-11-24T08:00:00Z"}), "decrypt@2026-11-24T08:00:00Z")
        self.assertIsNone(article_ref({"ref": "u:0123456789abcdef"}))

    def test_refs_equal(self):
        self.assertTrue(refs_equal("coindesk@2026-11-23T09:00:00Z", "coindesk@2026-11-23T09:00:00Z"))
        self.assertFalse(refs_equal("coindesk@2026-11-23T09:00:00Z", "coindesk@2026-11-23T09:00:01Z"))
        self.assertTrue(refs_equal("defillama-hacks@2026-11-20$100", "defillama-hacks@2026-11-20$100"))
        # identity (review round 1): a record ref with no amount never makes two incidents one, not even an equal one
        self.assertFalse(refs_equal("defillama-hacks@2026-11-20$100", "defillama-hacks@2026-11-20$na"))
        self.assertFalse(refs_equal("defillama-hacks@2026-11-20$na", "defillama-hacks@2026-11-20$100"))
        self.assertFalse(refs_equal("slowmist-hacked@2026-11-26$na", "slowmist-hacked@2026-11-26$na"))
        self.assertFalse(refs_equal("defillama-hacks@2026-11-20$100", "defillama-hacks@2026-11-20$200"))
        self.assertFalse(refs_equal("defillama-hacks@2026-11-20$100", "slowmist-hacked@2026-11-20$100"))
        self.assertFalse(refs_equal(None, None))
        self.assertFalse(ref_in("defillama-hacks@2026-11-20$na", {"defillama-hacks@2026-11-20$5"}))
        self.assertFalse(ref_in("defillama-hacks@2026-11-20$5", {"defillama-hacks@2026-11-20$na"}))
        self.assertTrue(ref_in("defillama-hacks@2026-11-20$5", {"defillama-hacks@2026-11-20$5"}))
        # "seen" (freshness, novelty, still in today's feeds) stays loose: the cautious direction there
        self.assertTrue(ref_seen("defillama-hacks@2026-11-20$na", {"defillama-hacks@2026-11-20$5"}))
        self.assertTrue(ref_seen("defillama-hacks@2026-11-20$5", {"defillama-hacks@2026-11-20$na"}))
        self.assertFalse(ref_seen("defillama-hacks@2026-11-20$5", {"defillama-hacks@2026-11-20$6"}))
        self.assertEqual(ref_identity("defillama-hacks@2026-11-20$5"), "defillama-hacks@2026-11-20")
        self.assertEqual(ref_identity("coindesk@2026-11-23T09:00:00Z"), "coindesk@2026-11-23T09:00:00Z")

    def test_vote_codes_follow_the_status_predicates(self):
        def carried(**kw):
            base = dict(sid="example-wire", tier="B", publisher="Example Wire", hedge=None, tracker=False, origin=None,
                        retraction=False, roundup=False, listed=False, statement=None, entry={})
            base.update(kw)
            return Carried(**base)
        own = {"zorblex"}
        self.assertEqual(vote_of(carried(roundup=True), own), "roundup")
        self.assertEqual(vote_of(carried(retraction=True), own), "retraction")
        self.assertEqual(vote_of(carried(listed=True, tier="C"), own), "listed")
        self.assertEqual(vote_of(carried(tracker=True, tier="A"), own), "tracker")
        self.assertEqual(vote_of(carried(hedge="suspected"), own), "hedged")
        self.assertEqual(vote_of(carried(tier="A"), own), "primary")
        self.assertEqual(vote_of(carried(tier="A", sid="solo-blog"), own, frozenset({"solo-blog"})), "own-reporting")
        self.assertEqual(vote_of(carried(statement="zorblex"), own), "own-statement")
        self.assertEqual(vote_of(carried(origin="example labs"), own), "relays-origin")
        self.assertEqual(vote_of(carried(), own), "own-reporting")
        self.assertEqual(vote_of(carried(tier="C"), own), "none")
        self.assertTrue(set(cluster.VOTES) >= {"primary", "own-statement", "own-reporting", "relays-origin", "none"})

    def test_lifted_vocabularies(self):
        self.assertEqual(cluster.unclustered_code(cluster.NO_SUBJECT_REASON), "no-subject")
        self.assertEqual(cluster.unclustered_code(cluster.ROUTED_REASON), "routed")
        self.assertEqual(cluster.unclustered_code("anything else"), "other")
        bar = score.sourcing_bar({"status": "developing", "sources": [], "mechanismKnown": False},
                                 {"factors": {"evergreen": {"value": 0}}})
        self.assertEqual(bar["missing"], list(score.MISSING))
        self.assertEqual(len(general.SHORT_MISSING), 5)
        self.assertIn("person-subject", general.HELD_REASONS)


class PipelineWritesRefs(Scenario):
    def test_every_entry_has_a_ref_and_a_vote_and_records_are_seen_by_ref(self):
        doc = self.run_radar("2026-11-23", [llama("2026-11-22", "Zorblex", 3_200_000)], ZORBLEX_DAY1)
        (inc,) = self.only(doc, "Zorblex")
        for entry in inc["sources"]:
            self.assertIn(entry["vote"], cluster.VOTES)
            self.assertTrue(cluster.NEWS_REF_RE.match(entry["ref"]) or cluster.RECORD_REF_RE.match(entry["ref"]), entry)
            self.assertNotIn("zorblex", entry["ref"].lower())
        self.assertTrue(all(e.get("ref") for e in inc["reportedLosses"]))
        self.assertEqual(doc["seenRecordRefs"], ["defillama-hacks@2026-11-22$3200000"])
        self.assertTrue(doc["seenRecordKeys"])   # the full file keeps both


class DayTwoOnPublicHistory(Scenario):
    """Spec 8 (d), the radar half: day 2 reads only the public copy of day 1."""

    def day1(self, feeds=ZORBLEX_DATED, records=None):
        doc = self.run_radar("2026-11-23", records, feeds, name="day1")
        doc["mode"] = "live"
        return doc

    def test_a_withheld_incident_keeps_its_id_through_a_shared_ref(self):
        d1 = self.day1()
        (inc1,) = self.only(d1, "Zorblex")
        self.assertRegex(inc1["id"], r"^2026-11-22-w20261123-\d+$")   # "Zorblex" is on no allowlist
        public = public_copy(d1)
        self.assertNotIn("zorblex", json.dumps(public).lower())
        d2 = self.run_radar("2026-11-24", None, ZORBLEX_DATED, history={"2026-11-23.json": public}, name="day2")
        (inc2,) = self.only(d2, "Zorblex")
        self.assertEqual(inc2["id"], inc1["id"])
        self.assertEqual(d2["history"], {"files": ["2026-11-23.json"], "previousIncidents": 1})
        # the same articles: no new source, so novelty says so
        self.assertEqual(inc2["score"]["factors"]["novelty"]["value"], 0.1)

    def test_rotated_sources_carry_by_their_vote_and_never_confirm_more(self):
        d1 = self.day1()
        self.assertEqual(self.only(d1, "Zorblex")[0]["status"], "confirmed")
        day2 = {"decrypt": [{"title": "Zorblex team investigating suspected cause of $3.2 million exploit",
                             "url": "https://decrypt.co/9/zorblex-update", "pub": "Tue, 24 Nov 2026 08:00:00 +0000",
                             "desc": "The DeFi protocol Zorblex said it is investigating the crypto exploit of Nov. 22."}]}
        full = self.run_radar("2026-11-24", None, day2, history={"2026-11-23.json": d1}, name="full")
        public = self.run_radar("2026-11-24", None, day2, history={"2026-11-23.json": public_copy(d1)}, name="pub")
        (inc_full,), (inc_pub,) = self.only(full, "Zorblex"), self.only(public, "Zorblex")
        rank = {"developing": 0, "confirmed": 1}
        self.assertLessEqual(rank[inc_pub["status"]], rank[inc_full["status"]])
        carried = [s for s in inc_pub["sources"] if s.get("carried")]
        self.assertEqual({s["id"] for s in carried}, {"coindesk", "cointelegraph"})
        for s in carried:
            self.assertTrue(s["textMissing"])
            self.assertFalse({"title", "excerpt", "url"} & set(s))
        self.assertEqual(inc_pub["id"], self.only(d1, "Zorblex")[0]["id"])
        # public corrections are a subset of the full-history ones
        pub_changes = {c for corr in public["corrections"] for c in corr["changes"]}
        full_changes = {c for corr in full["corrections"] for c in corr["changes"]}
        self.assertLessEqual(pub_changes, full_changes)

    def test_the_fallback_key_matches_a_withheld_incident_with_no_shared_ref(self):
        d1 = self.day1()
        day2 = {"decrypt": [{"title": "DeFi lender Zorblex loses $3.25 million in exploit",
                             "url": "https://decrypt.co/9/zorblex-loss", "pub": "Tue, 24 Nov 2026 08:00:00 +0000",
                             "desc": "Crypto lending protocol Zorblex lost $3.25 million to an attacker on Nov. 23."}]}
        # no shared article, a loss within 5% and the date one day apart: the fallback key (spec 4.3)
        d2 = self.run_radar("2026-11-24", None, day2, history={"2026-11-23.json": public_copy(d1)}, name="day2")
        (inc,) = self.only(d2, "Zorblex")
        self.assertEqual(inc["id"], self.only(d1, "Zorblex")[0]["id"])

    def test_the_fallback_key_needs_every_condition(self):
        base = {"lane": "crypto", "type": "phishing", "dateUtc": "2026-11-23",
                "reportedLosses": [{"amountUsd": 3_200_000}]}
        self.assertTrue(history.fallback_match(base, dict(base)))
        self.assertTrue(history.fallback_match(base, dict(base, reportedLosses=[{"amountUsd": 3_350_000}])))
        self.assertFalse(history.fallback_match(base, dict(base, reportedLosses=[{"amountUsd": 3_400_000}])))
        self.assertFalse(history.fallback_match(base, dict(base, dateUtc="2026-11-21")))
        self.assertFalse(history.fallback_match(base, dict(base, lane="ai")))
        self.assertFalse(history.fallback_match(base, dict(base, type="prompt-injection")))
        self.assertFalse(history.fallback_match(base, dict(base, reportedLosses=[])))
        self.assertFalse(history.fallback_match(dict(base, dateUtc=None), base))

    def test_records_seen_in_the_public_copy_stay_seen(self):
        record = llama("2026-11-20", "Quorrinswap", 900_000)
        d1 = self.day1(feeds={}, records=[record])
        self.assertEqual(d1["seenRecordRefs"], ["defillama-hacks@2026-11-20$900000"])
        public = public_copy(d1)
        self.assertNotIn("quorrinswap", json.dumps(public).lower())
        # a record seen on day 1 is not "newly surfaced" on day 2, with public history only
        d2 = self.run_radar("2026-11-24", [record], {}, history={"2026-11-23.json": public}, name="day2")
        self.assertFalse(self.only_maybe(d2, "Quorrinswap"))
        # with no history at all it is not fresh either (Nov 20 is outside the 3-day window); with an EMPTY earlier
        # run (history exists, record unseen) it surfaced since and is fresh
        d3 = self.run_radar("2026-11-24", [record], {}, history={"2026-11-23.json": dict(public, seenRecordRefs=[])},
                            name="day3")
        self.assertTrue(self.only_maybe(d3, "Quorrinswap"))

    def test_a_na_record_ref_never_hands_an_id_to_another_incident(self):
        # review round 1: two DefiLlama records on one date with different amounts; the public copy of day 1 stores one of
        # them with a "$na" ref (the form of migrated files). Day 2 must not give the other record that incident's id,
        # its carried sources or a "new figure" correction.
        a = llama("2026-11-22", "Quorrinswap", 51_000)
        b = llama("2026-11-22", "Zorblex", 2_570_000)
        d1 = self.day1(feeds={}, records=[a])
        public = public_copy(d1)
        (inc1,) = public["top"] + public["alsoSeen"]
        for s in inc1["sources"]:
            if s["id"] == "defillama-hacks":
                s["ref"] = "defillama-hacks@2026-11-22$na"
        for e in inc1["reportedLosses"]:
            e["ref"] = "defillama-hacks@2026-11-22$na"
        inc1["sources"].append({"id": "slowmist-hacked", "ref": "slowmist-hacked@2026-11-23$na", "tier": "A",
                                "kind": "structured", "publisher": "SlowMist", "tracker": True, "vote": "tracker"})
        d2 = self.run_radar("2026-11-24", [b], {}, history={"2026-11-23.json": dict(public, seenRecordRefs=[])},
                            name="day2")
        (inc2,) = self.only(d2, "Zorblex")
        self.assertNotEqual(inc2["id"], inc1["id"])
        self.assertFalse([s for s in inc2["sources"] if s.get("carried")])
        self.assertEqual([c for c in d2["corrections"] if c.get("incidentId") == inc2["id"]], [])

    def only_maybe(self, doc, protocol):
        return [i for i in self.incidents(doc) if i["protocol"].lower() == protocol.lower()]


class HistoryLoader(unittest.TestCase):
    def setUp(self):
        import tempfile
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.full = os.path.join(self.tmp.name, "full")
        self.pub = os.path.join(self.tmp.name, "pub")
        os.makedirs(self.full)
        os.makedirs(self.pub)

    def write(self, directory, day, doc):
        with open(os.path.join(directory, f"{day}.json"), "w", encoding="utf-8") as fh:
            json.dump(doc, fh)

    def test_full_file_wins_and_public_fills_the_gaps(self):
        full = {"schema": "zoora-security/radar@1", "mode": "live", "top": [{"id": "a", "protocol": "Zentrix"}]}
        pub = {"schema": history.PUBLIC_SCHEMA, "mode": "live", "top": [{"id": "b", "subject": "Zentrix"}]}
        self.write(self.full, "2026-11-23", full)
        self.write(self.pub, "2026-11-23", pub)
        self.write(self.pub, "2026-11-22", pub)
        self.write(self.pub, "2026-11-21", dict(pub, mode="offline-fixtures"))
        hist = history.load_history([self.pub, self.full], dt.date(2026, 11, 24))
        self.assertEqual(hist["files"], ["2026-11-23.json", "2026-11-22.json"])
        self.assertEqual([(i["id"], i["public"], i["protocol"]) for i in hist["incidents"]],
                         [("a", False, "Zentrix"), ("b", True, "Zentrix")])
        # one path still works, and None or a missing directory gives empty history
        self.assertEqual(history.load_history(self.pub, dt.date(2026, 11, 24))["files"], ["2026-11-23.json", "2026-11-22.json"])
        self.assertEqual(history.load_history(None, dt.date(2026, 11, 24))["files"], [])
        self.assertEqual(history.load_history([os.path.join(self.tmp.name, "none")], dt.date(2026, 11, 24))["files"], [])

    def test_a_public_incident_without_a_subject_has_no_name_and_no_crash(self):
        pub = {"schema": history.PUBLIC_SCHEMA, "mode": "live",
               "top": [{"id": "2026-11-22-w20261123-1", "lane": "crypto", "type": "exploit", "status": "confirmed",
                        "dateUtc": "2026-11-22",
                        "sources": [{"id": "coindesk", "ref": "coindesk@2026-11-23T09:00:00Z", "tier": "B",
                                     "vote": "own-reporting"}],
                        "reportedLosses": [{"amountUsd": 1e6, "by": "coindesk", "ref": "coindesk@2026-11-23T09:00:00Z"}]}],
               "seenRecordRefs": ["defillama-hacks@2026-11-20$na"]}
        self.write(self.pub, "2026-11-23", pub)
        hist = history.load_history(self.pub, dt.date(2026, 11, 24))
        (prev,) = hist["incidents"]
        self.assertEqual((prev["protocol"], prev["aliases"]), (None, set()))
        self.assertEqual(prev["refs"], {"coindesk@2026-11-23T09:00:00Z"})
        self.assertEqual(hist["seenRefs"], {"defillama-hacks@2026-11-20$na"})
        incident = {"protocol": "Zentrix", "lane": "crypto", "type": "exploit", "dateUtc": "2026-11-22",
                    "sources": [{"id": "coindesk", "kind": "news", "publishedUtc": "2026-11-23T09:00:00Z"}],
                    "reportedLosses": []}
        self.assertIs(history.match_previous(incident, hist), prev)
        carried = history.carried_sources(prev, dict(incident, sources=[]), people=None)
        self.assertEqual([(c.sid, c.novote, c.url) for c in carried], [("coindesk", False, "coindesk@2026-11-23T09:00:00Z")])
        self.assertEqual(carried[0].losses[0]["quote"], None)

    def test_public_status_note_when_only_relayed_votes_fell_away(self):
        prev = {"public": True, "status": "confirmed", "type": "exploit", "losses": set(), "lossKeys": []}
        inc = {"status": "developing", "type": "exploit", "reportedLosses": [], "statusReason": "developing: ...",
               "notes": [], "sources": [{"carried": True, "textMissing": True, "vote": "relays-origin"}]}
        self.assertEqual(history.corrections(inc, prev), [])
        self.assertIn(history.PUBLIC_STATUS_NOTE, inc["notes"])
        # a full previous file reports the change as before
        self.assertEqual(history.corrections(dict(inc, notes=[]), dict(prev, public=False)),
                         ["status confirmed -> developing"])


class GeneralHistoryOnRefs(unittest.TestCase):
    def test_a_public_story_is_read_and_matched_by_ref(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            block = {"schema": "zoora-security/radar-general@1", "stories": [{
                "id": "g-2026-11-23-regulation-w20261123-1", "category": "regulation", "stage": "proposed",
                "status": "confirmed", "firstRadarDate": "2026-11-23",
                "sources": [{"id": "wire", "ref": "wire@2026-11-23T10:00:00Z", "votes": True, "independent": True}],
                "keys": {}}]}
            with open(os.path.join(tmp, "2026-11-23.json"), "w", encoding="utf-8") as fh:
                json.dump({"schema": history.PUBLIC_SCHEMA, "mode": "live", "general": block}, fh)
            hist = general.load_history([tmp], dt.date(2026, 11, 24))
            (prev,) = hist["stories"]
            self.assertTrue(prev["public"])
            self.assertIn("wire@2026-11-23T10:00:00Z", prev["urls"])
            story = {"category": "regulation", "docRef": None, "keys": {"orgs": [], "authorities": [], "topic": [],
                                                                        "distinct": []},
                     "sources": [{"id": "wire", "publishedUtc": "2026-11-23T10:00:00Z", "url": "https://wire.example/x"}]}
            self.assertEqual(general.match_candidates(story, hist), [prev])
            self.assertEqual(general.match_candidates(dict(story, sources=[]), hist), [])

    def test_story_ids_in_public_form(self):
        self.assertTrue(general.public_story_id("g-2026-11-23-regulation-w20261123-1", None))
        self.assertTrue(general.public_story_id("g-2026-11-23-zentrix-launch", "zentrix-launch"))
        self.assertFalse(general.public_story_id("g-2026-11-23-quorrin-vexley-launch", "zentrix-launch"))
        self.assertFalse(general.public_story_id("g-2026-11-23-company-a1b2c3", None))
        self.assertFalse(general.public_story_id("g-2026-11-23-held-1", None))


if __name__ == "__main__":
    unittest.main()
