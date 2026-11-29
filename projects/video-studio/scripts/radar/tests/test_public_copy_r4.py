"""Public copy, repair round 4 (verify4 findings), radar half.

  major: three rules of the hard backstop (the subject validator, the unknown-key check of _walk, the registered-outlet
      check of a news ref) had no test that fails without them; each is pinned here by its exact problem path, planted
      where only that rule can catch it. write_public also runs the independent string walk (string_problems).
  minor: a tracker record whose own text the redaction marked "[named person]" is a person's record (vet.
      person_row_member, publish._person_record_row): its row is omitted, its refs kept out of seenRecordRefs.
  major: `radar.py publish` writes publicOmit into the full file it re-projects (publish.mark_omitted), so every
      reader of the full file sees exactly what the public copy left out.
  major: the ambiguity rules (today's same-second refs, the news lane's shared keys, a public carry, a full carry's
      loss) each get a test that fails without them.
  minor: the handle shape of a record name ("Qv_2", "Sable.Wick") and "Unknown subject" in load_history are pinned.

Every name, outlet text and link here is made up (Zentrix, Vaultora, Ostrova, Marlowfen, Talvo Brenning, Quorrin
Vexley, sablewick ...).
"""

import copy
import json
import os
import types
import unittest
from unittest import mock

from radarlib import cluster, general, history, publish, vet

from .test_public_copy import REAL, Radar, offline_fixture_day
from .test_public_copy_r3 import AmbiguousRefsNeverMatch, make_live

D1, R1, R2 = "2026-11-25", "2026-11-26", "2026-11-27"
CD = "https://www.coindesk.com/tech/2026/11/25/"
SUFFIX = " The crypto exploit hit DeFi users."


def rec(name, desc, amount=500000, day=D1, target="DeFi Protocol"):
    return {"day": day, "name": name, "amount": amount, "target": target, "ids": True, "description": desc, "source": ""}


def sm(target, desc, loss="$120,000"):
    return {"day": D1, "target": target, "description": desc, "loss": loss, "reference": "https://hacked.slowmist.io/"}


def item(title, url, desc="", hour=10, day=D1):
    return {"title": title, "url": url, "desc": desc + SUFFIX, "day": day, "hour": hour}


def rows_of(doc):
    return doc["top"] + doc["alsoSeen"] + doc.get("listedOnly", [])


# ---------------------------------------------------------------- the hard backstop, rule by rule

class EachBackstopRuleAlone(unittest.TestCase):
    """Each plant is caught by exactly one rule (the exact problem list), so switching that rule off fails the test."""

    @classmethod
    def setUpClass(cls):
        import shutil
        import tempfile
        cls.tmp_a = tempfile.mkdtemp(prefix="radar-public-r4-")
        cls.public_dir = os.path.join(cls.tmp_a, "public")
        offline_fixture_day(cls.tmp_a, cls.public_dir)
        with open(os.path.join(cls.public_dir, "2026-11-24.json"), encoding="utf-8") as fh:
            cls.public = json.load(fh)
        cls.addClassCleanup(shutil.rmtree, cls.tmp_a, True)

    def planted(self, mutate):
        doc = copy.deepcopy(self.public)
        mutate(doc)
        return publish.validate_public(doc, REAL)

    def test_the_fixture_day_passes(self):
        self.assertEqual(publish.validate_public(self.public, REAL), [])
        self.assertTrue(self.public["top"] and self.public["top"][0]["sources"])

    def test_a_subject_off_the_allowlist_on_a_row_whose_id_is_its_slug(self):
        def plant(d):
            row = d["top"][0]
            row.update(id="2026-11-26-quorrin-vexley", subject="Quorrin Vexley", subjectBasis=vet.BASIS,
                       subjectWithheld=False)
            d["laneTop"] = {k: [] for k in d.get("laneTop") or {}}
            d["corrections"] = []
            for st in (d.get("general") or {}).get("stories", []) + (d.get("general") or {}).get("singles", []):
                st["relatedIncidentIds"] = []
        # the id is the slug of its own subject, so only the subject rule can refuse it
        self.assertEqual(self.planted(plant), ["top[].subject: subject"])

    def test_an_unknown_key_holding_an_empty_object_or_list(self):
        for value in ({}, []):
            with self.subTest(value=value):
                self.assertEqual(self.planted(lambda d, v=value: d.update(QuorrinVexley=copy.deepcopy(v))),
                                 ["QuorrinVexley: not in the public field table"])
                self.assertEqual(self.planted(lambda d, v=value: d["top"][0].update(quorrinVexley=copy.deepcopy(v))),
                                 ["top[].quorrinVexley: not in the public field table"])
                self.assertEqual(self.planted(lambda d, v=value: d.update(**{"Quorrin Vexley": copy.deepcopy(v)})),
                                 ["Quorrin Vexley: not in the public field table"])

    def test_a_ref_whose_outlet_is_not_registered(self):
        news = "quorrin-vexley@2026-11-25T10:00:00Z"
        record = "quorrin-vexley@2026-11-25$120000"
        self.assertTrue(cluster.NEWS_REF_RE.match(news) and cluster.RECORD_REF_RE.match(record), "well-formed refs")
        self.assertEqual(self.planted(lambda d: d["top"][0]["sources"][0].update(ref=news)), ["top[].sources[].ref: ref"])
        self.assertEqual(self.planted(lambda d: d["top"][0]["sources"][0].update(ref=record)), ["top[].sources[].ref: ref"])
        self.assertEqual(self.planted(lambda d: d["seenRecordRefs"].append(record)), ["seenRecordRefs[]: recordRef"])
        # a registered outlet passes (the test is about the outlet, not the form)
        self.assertEqual(self.planted(lambda d: d["top"][0]["sources"][0].update(ref="coindesk@2026-11-25T10:00:00Z")), [])

    def test_write_public_runs_the_independent_walk_too(self):
        full = {}
        with self.assertRaises(publish.PublishError) as caught:
            with mock.patch.object(publish, "validate_public", return_value=[]):
                with mock.patch.object(
                        publish, "public_doc", return_value=dict(self.public, radarVersion="1-quorrin-vexley")):
                    publish.write_public(full, os.path.join(self.tmp_a, "refused"), REAL)
        self.assertIn("independent check", str(caught.exception))
        self.assertNotIn("quorrin", str(caught.exception).lower())
        self.assertFalse(os.path.exists(os.path.join(self.tmp_a, "refused", f"{self.public['runDate']}.json")))


# ---------------------------------------------------------------- a person's record under an organisation's name

class RedactedRecordTextIsAPersonRecord(Radar):
    def test_c12_a_users_loss_on_an_allowlisted_protocol(self):
        full, public, text = self.run_radar(R1, slowmist=[sm("Vaultora", "Vaultora user Talvo Brenning lost funds.")])
        self.assertTrue(any("[named person]" in str(s.get("excerpt")) for r in rows_of(full) for s in r["sources"]),
                        "the redaction found the person (the signal this rule reads)")
        self.assertEqual(rows_of(public), [])
        self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 1)
        self.assertNotIn("slowmist-hacked", json.dumps(public["seenRecordRefs"]))
        self.assertNotIn("brenning", text.lower())
        self.assertTrue(all(r.get("publicOmit") == "personRecord" for r in full["top"] + full["alsoSeen"]))

    def test_x6_a_founder_named_without_a_pronoun(self):
        # the redaction does not mark this name (no person cue it knows), so no signal fires: the row is published as a
        # NEUTRAL row with its record ref (the P4 cost of a missed signal: a name-free ref, never a name)
        full, public, text = self.run_radar(R1, records=[rec("Marlowfen Labs",
                                                             "The founder of Marlowfen Labs, Talvo Brenning, was phished.")])
        self.assertEqual([r.get("subject") for r in rows_of(public)], [None])
        self.assertTrue(all(r["subjectWithheld"] for r in rows_of(public)))
        self.assertNotIn("brenning", text.lower())
        self.assertNotIn("marlowfen", text.lower())

    def test_the_stored_form(self):
        row = {"protocol": "Vaultora", "sources": [{"id": "slowmist-hacked", "kind": "structured", "tracker": True,
                                                    "title": "SlowMist Hacked: Vaultora (2026-11-25)",
                                                    "excerpt": "Vaultora user [named person] lost funds."}]}
        self.assertEqual(publish.stored_person_row(row), "personRecord")
        org = {"id": "defillama-hacks", "kind": "structured", "tracker": True, "recordCategory": "DeFi Protocol",
               "title": "DefiLlama hacks: Vaultora (2026-11-25)", "excerpt": "Vaultora · 2026-11-25 · loss not stated"}
        news = {"id": "coindesk", "kind": "news", "excerpt": "Vaultora said [named person] left."}
        backed = {"protocol": "Vaultora", "sources": [org, news]}
        self.assertIsNone(publish.stored_person_row(backed), "only a tracker record's own text counts")
        # D6: without the organisation record the subject is an unvetted one: the placeholder omits the row
        self.assertEqual(publish.stored_person_row({"protocol": "Vaultora", "sources": [news]}), "personRecord")

    def test_the_member_form(self):
        m = types.SimpleNamespace(kind="structured", record={"name": "Vaultora", "targetType": "DeFi Protocol"},
                                  item={}, title="SlowMist Hacked: Vaultora (2026-11-25)", lead="",
                                  excerpt="Vaultora user [named person] lost funds.")
        self.assertTrue(vet.person_row_member(m))
        self.assertFalse(vet.person_row_member(types.SimpleNamespace(**dict(vars(m), excerpt="Vaultora lost funds."))))


# ---------------------------------------------------------------- `radar.py publish` marks the full file

class PublishMarksTheFullFile(Radar):
    def test_a_legacy_full_file_gets_publicOmit_for_every_row_the_public_copy_omits(self):
        self.run_radar(R1, name="legacy", records=[rec("Zentrix", "Zentrix was exploited.", target="CEX")],
                       slowmist=[sm("Vaultora", "Vaultora user Talvo Brenning lost funds.")])
        full_dir = os.path.join(self.tmp, "legacy", "full")
        path = os.path.join(full_dir, f"{R1}.json")
        with open(path, encoding="utf-8") as fh:
            doc = json.load(fh)
        for row in rows_of(doc):
            row.pop("publicOmit", None)   # a full file written before the mark
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(doc, fh)
        out_dir = os.path.join(self.tmp, "legacy", "public2")
        sources_path = os.path.join(self.tmp, "legacy", "sources.json")
        publish.publish(R1, full_dir=full_dir, public_dir=out_dir, sources_path=sources_path)
        with open(path, encoding="utf-8") as fh:
            marked = json.load(fh)
        with open(os.path.join(out_dir, f"{R1}.json"), encoding="utf-8") as fh:
            public = json.load(fh)
        published = {r["id"] for r in rows_of(public)}
        omitted = [r for r in marked["top"] + marked["alsoSeen"] if r["id"] not in published]
        self.assertTrue(omitted, "the day has a row the public copy omits")
        self.assertTrue(all(r.get("publicOmit") in publish.OMITTED_KEYS for r in omitted), [r["id"] for r in omitted])
        self.assertEqual(sum(public["counts"]["publicOmitted"].values()) - public["counts"]["publicOmitted"]["personHeld"],
                         sum(1 for r in rows_of(marked) if r.get("publicOmit")))
        # a published row is never marked
        self.assertFalse(any(r.get("publicOmit") for r in rows_of(marked) if r["id"] in published or
                             r.get("protocol") == "Zentrix"))


# ---------------------------------------------------------------- the ambiguity rules, one by one

class AmbiguityRulesOneByOne(Radar):
    two_days = AmbiguousRefsNeverMatch.two_days
    assert_no_false_change = AmbiguousRefsNeverMatch.assert_no_false_change

    def test_todays_same_second_items_with_a_single_item_the_day_before(self):
        ostrova = item("Ostrova Pool drained of $2 million", CD + "ostrova-pool-2m", "Ostrova Pool lost $2 million.")
        zentrix = item("Zentrix exploited for $3 million", CD + "zentrix-3m", "Zentrix lost $3 million.")
        records = [rec("Zentrix", "Zentrix was exploited.", amount=3000000, target="CEX")]
        day1, out = self.two_days({"coindesk": [ostrova]}, {"coindesk": [ostrova, zentrix]}, "today-dup",
                                  records=[], records2=records)
        ref = "coindesk@2026-11-25T10:00:00Z"
        # day one has the ref once: only today's run makes it ambiguous
        self.assertEqual(sum(1 for r in rows_of(day1) for s in r["sources"] if s.get("ref") == ref), 1)
        self.assert_no_false_change(out)
        ostrova_id = next(r["id"] for r in rows_of(day1) if r["protocol"].startswith("Ostrova"))
        for kind, (full, _public, _text) in out.items():
            with self.subTest(history=kind):
                z = next(r for r in full["top"] + full["alsoSeen"] if r["protocol"] == "Zentrix")
                self.assertNotEqual(z["id"], ostrova_id, "the other incident's id is never taken")
                self.assertEqual(z["id"], f"{D1}-zentrix")

    def story(self, orgs, ref):
        return {"category": "launch", "docRef": None, "sources": [{"id": "coindesk", "ref": ref}],
                "keys": {"orgs": orgs, "authorities": [], "topic": ["mainnet", "upgrade"], "distinct": []}}

    def prev(self, orgs, ref):
        return {"group": general.GROUP["launch"], "category": "launch", "radarDate": R1, "docRef": None,
                "public": False, "urls": {ref}, "orgs": frozenset(o.lower() for o in orgs), "auth": frozenset(),
                "topic": frozenset(), "distinct": frozenset()}

    def test_the_news_lane_never_matches_by_an_ambiguous_ref(self):
        ref = "coindesk@2026-11-25T10:00:00Z"
        story, prev = self.story(["Zentrix"], ref), self.prev(["Zentrix"], ref)
        self.assertEqual(general.match_candidates(story, {"stories": [prev]}), [prev], "a shared ref matches")
        self.assertEqual(general.match_candidates(story, {"stories": [prev], "ambiguousRefs": {ref}}), [])
        self.assertEqual(general._shared_keys(story, prev, {ref}), set())

    def test_the_news_lane_never_joins_two_organisations_by_a_ref(self):
        ref = "coindesk@2026-11-25T10:00:00Z"
        story, prev = self.story(["Zentrix"], ref), self.prev(["Harbrook Exchange"], ref)
        self.assertEqual(general._shared_keys(story, prev), set())
        self.assertEqual(general.match_candidates(story, {"stories": [prev]}), [])

    def test_a_public_carry_never_carries_an_ambiguous_ref(self):
        ref = "coindesk@2026-11-25T10:00:00Z"
        previous = {"public": True, "radarDate": R1, "sources": [{"id": "coindesk", "ref": ref, "tier": "B",
                                                                  "kind": "news", "vote": "own-reporting"}]}
        incident = {"protocol": "Zentrix", "sources": []}
        self.assertEqual(len(history.carried_sources(previous, incident)), 1, "carried when not ambiguous")
        self.assertEqual(history.carried_sources(previous, incident, ambiguous={ref}), [])

    def test_a_full_carry_never_ties_a_loss_to_an_ambiguous_ref(self):
        ref = "coindesk@2026-11-25T10:00:00Z"
        previous = {"radarDate": R1, "sources": [{"id": "coindesk", "ref": ref, "url": CD + "a", "tier": "B",
                                                  "kind": "news", "publisher": "CoinDesk", "title": "x"}],
                    "lossEntries": [{"by": "coindesk", "ref": ref, "url": CD + "b", "amountUsd": 2000000,
                                     "quote": "$2 million"}]}
        incident = {"protocol": "Zentrix", "sources": []}
        carried = history.carried_sources(previous, incident)
        self.assertEqual(len(carried), 1)
        self.assertEqual(len(carried[0].losses), 1, "tied by its ref when not ambiguous")
        self.assertEqual(history.carried_sources(previous, incident, ambiguous={ref})[0].losses, [])


# ---------------------------------------------------------------- two more rules pinned

class TwoMoreRules(Radar):
    def test_a_handle_shaped_record_name_with_an_inner_digit_underscore_or_dot(self):
        for name in ("Qv_2", "Sable.Wick", "Vexley99"):
            with self.subTest(name=name):
                self.assertTrue(vet.handle_shaped(name))
                m = types.SimpleNamespace(kind="structured", record={"name": name, "targetType": "DeFi Protocol"},
                                          item={}, title="", lead="", excerpt="")
                self.assertTrue(vet.record_person_signal(m))
                row = {"protocol": name, "sources": [{"id": "defillama-hacks", "kind": "structured", "tracker": True,
                                                      "title": f"DefiLlama hacks: {name} (2026-11-25)", "excerpt": ""}]}
                self.assertEqual(publish.stored_person_row(row), "personRecord")
        for name in ("CyberConnect", "PancakeSwap", "Zentrix"):
            self.assertFalse(vet.handle_shaped(name), name)

    def test_unknown_subject_rows_from_a_history_file_never_match(self):
        self.run_radar(R1, name="unk", feeds={"coindesk": [item("Zentrix exploited for $3 million", CD + "zentrix-3m",
                                                                "Zentrix lost $3 million.")]})
        full_dir = os.path.join(self.tmp, "unk", "full")
        make_live(full_dir)
        path = os.path.join(full_dir, f"{R1}.json")
        with open(path, encoding="utf-8") as fh:
            doc = json.load(fh)
        for row in rows_of(doc):
            row["protocol"] = "Unknown subject"
            row["sources"] = [dict(s, ref=None) for s in row["sources"]]
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(doc, fh)
        hist = history.load_history([full_dir], __import__("datetime").date.fromisoformat(R2))
        loaded = [i for i in hist["incidents"] if i.get("protocol") == "Unknown subject"]
        self.assertTrue(loaded)
        self.assertTrue(all(i["aliases"] == set() for i in loaded))
        today = {"protocol": "Unknown subject", "lane": "crypto", "type": loaded[0].get("type"),
                 "dateUtc": loaded[0].get("dateUtc"), "sources": [], "reportedLosses": []}
        self.assertIsNone(history.match_previous(today, hist))


if __name__ == "__main__":
    unittest.main()
