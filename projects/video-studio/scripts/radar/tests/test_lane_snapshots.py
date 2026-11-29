"""The two security lanes are untouched by the crypto news lane ("general").

Pinned before the lane's code existed: the sha256 of the offline document for 2026-11-24 (parser version
2026-11-25.2), and id, lane, status, score and title of every incident in it. With the "general" blocks and the
general-only source taken out of sources.json the document, minus the key "general", must still have that hash; with
the real sources.json every security key must hold the same value.
"""

import hashlib
import json
import os
import tempfile
import unittest

from radarlib import pipeline

from .helpers import FIXTURES, RUN_DATE, SOURCES

# the whole security document before repair round 5 (kept for reference; round 5 pins it without "unclustered")
BASELINE_SHA256 = "773f0e2dadc572a8cd675f9cbd27dba46dc35f99a7fcc6723a38ae78969ab71b"
SECURITY_KEYS = ("top", "alsoSeen", "laneTop", "unclustered", "listedOnly", "ownerReview", "corrections",
                 "seenRecordKeys", "warnings", "rules", "window", "scoring", "history", "schema", "mode")
INCIDENTS = [
    ("2026-10-29-binance", "crypto", "confirmed", 89.5, "Binance: social engineering"),
    ("2026-11-21-chainflip", "crypto", "confirmed", 70.9, "Chainflip: key compromise (suspected, per SlowMist)"),
    ("2026-11-16-lighter", "crypto", "confirmed", 68.9, "Lighter users: key compromise"),
    ("2026-11-21-cyber-bridge", "crypto", "developing", 68.3,
     "Cyber Bridge: reported bridge exploit (mechanism unknown, per DefiLlama) (developing)"),
    ("2026-11-23-openrouter", "ai", "developing", 63.4, "OpenRouter: reported data exposure through an AI tool (developing)"),
    ("2026-11-24-european-commission", "ai", "developing", 60.7,
     "European Commission: reported AI-assisted attack (developing)"),
    ("2026-11-22-endurance-bridge", "crypto", "developing", 57.2, "Endurance Bridge: reported key compromise (developing)"),
    ("2026-11-24-check-point", "ai", "developing", 53.4, "Check Point: reported AI-assisted attack (developing)"),
    ("2026-11-23-moldyroost", "crypto", "confirmed", 47.5, "MoldyRoost: security incident (mechanism not classified)"),
    ("2026-11-23-trezor-and-exodus", "crypto", "developing", 46.2,
     "Trezor and Exodus users: reported exploit (mechanism unknown) (developing)"),
    ("2026-11-23-stake-dao", "crypto", "developing", 43.3,
     "Stake DAO: reported security incident (mechanism not classified) (developing)"),
]


def offline(sources_path):
    doc, _, _ = pipeline.run_collect(RUN_DATE, offline=True, cache_dir=None, write=False, sources_path=sources_path,
                                     fixtures_dir=FIXTURES, log=lambda m: None)
    return doc


def security_only_sources(directory):
    """A copy of sources.json as it was before the lane: no "general" blocks, no general-only source, no lane text."""
    with open(SOURCES, encoding="utf-8") as fh:
        config = json.load(fh)
    config["sources"] = [{k: v for k, v in s.items() if k != "general"} for s in config["sources"]
                         if s.get("securityLanes", True)]
    config["policy"]["lanes"].pop("general", None)
    path = os.path.join(directory, "sources.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(config, fh)
    return path


class LaneSnapshots(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.before = offline(security_only_sources(cls.tmp.name))
        cls.after = offline(SOURCES)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_security_document_after_repair_round5(self):
        # repair round 5 changed two things only: an unclustered item carries no headline, excerpt or full link, and
        # the radar's "different figures" note carries no count. Everything else is pinned to the hash the round-4 code
        # gives for the same document with "unclustered" left out and the note's old count put back (all 5 notes said
        # "3 distinct"); the unclustered list keeps the same items, now words withheld.
        doc = {k: v for k, v in self.before.items() if k != "general"}
        # the hash was pinned at parser version 2026-11-25.2; a later parser version changes only that label here
        self.assertIn("parserVersion", doc)
        doc["parserVersion"] = "2026-11-25.2"
        unclustered = doc.pop("unclustered")
        self.assertEqual([(u["sourceId"], u["tier"], u["lane"], (u["publishedUtc"] or "")[:10], u["reason"])
                          for u in unclustered],
                         [("unit42-blog", "A", "ai", "2026-11-24", "security topic, not an incident report"),
                          ("theblock", "B", "crypto", "2026-11-23", "security topic, not an incident report"),
                          ("darkreading", "B", "ai", "2026-11-23", "no confident subject in the headline"),
                          ("therecord", "B", "ai", "2026-11-24", "no confident subject in the headline")])
        for u in unclustered:
            self.assertTrue(u["wordsWithheld"])
            self.assertFalse({"title", "excerpt", "url"} & set(u), u)
            self.assertRegex(u["urlRef"], r"^ref-2026-11-24-u\d+$")
        text = json.dumps(doc, sort_keys=True, ensure_ascii=False)
        # an undated incident never claims a date inside the window (5 score reasons in this document)
        self.assertEqual(text.count("first seen inside the fresh window (incident date not stated)"), 5)
        text = text.replace("first seen inside the fresh window (incident date not stated)",
                            "incident date inside the fresh window")
        self.assertEqual(text.count("Sources state different figures. Quote"), 5)
        self.assertNotIn("distinct)", text)
        text = text.replace("Sources state different figures. Quote", "Sources state different figures (3 distinct). Quote")
        self.assertEqual(hashlib.sha256(text.encode("utf-8")).hexdigest(),
                         "1c02d3de23ae7a90f7c78fd9f14da7a1acf633f07479165aa013032062ab3bf1")
        self.assertEqual(len(text.encode("utf-8")), 82158)

    def test_a_run_without_general_sources_has_an_empty_block(self):
        block = self.before["general"]
        self.assertEqual(block["schema"], "zoora-security/radar-general@1")
        self.assertEqual((block["counts"]["items"], block["counts"]["candidates"], block["stories"], block["held"]),
                         (0, 0, [], []))

    def test_every_security_key_is_unchanged_with_the_general_sources(self):
        for key in SECURITY_KEYS:
            with self.subTest(key=key):
                self.assertEqual(json.dumps(self.after[key], sort_keys=True), json.dumps(self.before[key], sort_keys=True))
        # the general-only source adds one source row and its items; nothing else moves
        changed = {k for k in self.before["counts"] if self.before["counts"][k] != self.after["counts"][k]}
        self.assertEqual(changed, {"sourcesTotal", "sourcesOk", "items"})
        rows_before = {r["id"]: r for r in self.before["sources"]}
        rows_after = {r["id"]: r for r in self.after["sources"]}
        self.assertEqual(set(rows_after) - set(rows_before), {"protos"})
        for sid, row in rows_before.items():
            self.assertEqual(rows_after[sid], row, sid)
        self.assertEqual((rows_after["protos"]["relevant"], rows_after["protos"]["incidentItems"]), (0, 0))

    def test_incidents_unchanged(self):
        got = [(i["id"], i.get("lane"), i["status"], i["score"]["total"], i["title"])
               for i in self.after["top"] + self.after["alsoSeen"]]
        self.assertEqual(got, INCIDENTS)

    def test_ai_incidents_unchanged(self):
        ai = [row for row in INCIDENTS if row[1] == "ai"]
        got = [(i["id"], i.get("lane"), i["status"], i["score"]["total"], i["title"])
               for i in self.after["top"] + self.after["alsoSeen"] if i.get("lane") == "ai"]
        self.assertEqual(got, ai)
        self.assertEqual(self.after["laneTop"]["ai"], [row[0] for row in ai])

    def test_general_stories_never_enter_the_security_lists(self):
        block = self.after["general"]
        general_ids = {s["id"] for s in block["stories"]} | {s["id"] for s in block["singles"]} | {h["id"] for h in block["held"]}
        self.assertTrue(general_ids)
        self.assertTrue(all(i.startswith("g-") for i in general_ids))
        incident_ids = [i["id"] for i in self.after["top"] + self.after["alsoSeen"]]
        self.assertFalse(any(i.startswith("g-") for i in incident_ids))
        listed = set(incident_ids) | {i for ids in self.after["laneTop"].values() for i in ids}
        self.assertFalse(general_ids & listed)
        self.assertFalse(any(u.get("id") in general_ids for u in self.after["unclustered"]))
        self.assertEqual(set(self.after["laneTop"]), {"crypto", "ai"})
        self.assertEqual(self.after["schema"], "zoora-security/radar@1")


if __name__ == "__main__":
    unittest.main()
