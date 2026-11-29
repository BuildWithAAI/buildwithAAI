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
# keys the public-copy change (spec 2.3, 3, 4.2) added to the full file; the pinned documents are compared without them
NEW_KEYS = ("ref", "vote", "subjectVetted", "subjectCanonical", "subjectBasis", "actorsVetted", "actorsCanonical",
            "independent", "seenRecordRefs", "publicOmit", "recordCategory", "recordChains")
# ids the public copy changed (spec 2.5): old name-bearing id -> (new neutral id, why the name is withheld). Repair round
# 3 removed the DefiLlama record rule (P2) and omits rows a person signal marks (P4), numbered after every published row.
# Decision D6 (names only from a structured organisation record): an allowlisted subject without one is withheld too,
# so the neutral numbers (rank order) are the ones below. Binance and Chainflip keep their names (DefiLlama CEX and DeFi
# Protocol records of their own).
CHANGED_IDS = {
    "2026-11-16-lighter": ("2026-11-16-w20261124-9",
                           "not on the allowlist, and its records say a trader's key leaked: a person row (P4), omitted "
                           "from the public copy and numbered last"),
    "2026-11-21-cyber-bridge": ("2026-11-21-w20261124-1", "not on the allowlist"),
    "2026-11-23-openrouter": ("2026-11-23-w20261124-2", "D6: no structured organisation record (AI lane, news only)"),
    "2026-11-24-european-commission": ("2026-11-24-w20261124-3",
                                       "an agency, not one of the four allowlist keys"),
    "2026-11-22-endurance-bridge": ("2026-11-22-w20261124-4",
                                    "not on the allowlist (it vetted by its DefiLlama record until repair round 3)"),
    "2026-11-24-check-point": ("2026-11-24-w20261124-5", "D6: no structured organisation record (AI lane, news only)"),
    "2026-11-23-moldyroost": ("2026-11-23-w20261124-6", "not on the allowlist"),
    "2026-11-23-trezor-and-exodus": ("2026-11-23-w20261124-7", "D6: no structured organisation record (news only)"),
    "2026-11-23-stake-dao": ("2026-11-23-w20261124-8", "not on the allowlist"),
}


# a listed lead whose subject no structured organisation record backs (D6) keeps the listed lead's counter form
CHANGED_LISTED_IDS = {
    "2026-11-07-claude-code": ("listed-2026-11-23-1", "D6: an incident database listing, no structured organisation record"),
}


def new_id(old):
    return CHANGED_IDS[old][0] if old in CHANGED_IDS else old


def strip_new_keys(value):
    """The document without the keys the public-copy change added (for the pinned hashes)."""
    if isinstance(value, dict):
        return {k: strip_new_keys(v) for k, v in value.items() if k not in NEW_KEYS}
    if isinstance(value, list):
        return [strip_new_keys(v) for v in value]
    return value


def old_ids(text):
    """The pinned text with every changed id put back to its old form."""
    for old, (new, _why) in list(CHANGED_IDS.items()) + list(CHANGED_LISTED_IDS.items()):
        text = text.replace(f'"{new}"', f'"{old}"')
    return text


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
        # the public-copy change added keys and changed ids (spec 2.3, 2.5): pinned without the new keys, old ids put
        # back; test_changed_ids_have_the_new_form pins the new ids
        doc = strip_new_keys({k: v for k, v in self.before.items() if k != "general"})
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
        text = old_ids(json.dumps(doc, sort_keys=True, ensure_ascii=False))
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
        self.assertEqual(got, [(new_id(row[0]), *row[1:]) for row in INCIDENTS])

    def test_ai_incidents_unchanged(self):
        ai = [(new_id(row[0]), *row[1:]) for row in INCIDENTS if row[1] == "ai"]
        got = [(i["id"], i.get("lane"), i["status"], i["score"]["total"], i["title"])
               for i in self.after["top"] + self.after["alsoSeen"] if i.get("lane") == "ai"]
        self.assertEqual(got, ai)
        self.assertEqual(self.after["laneTop"]["ai"], [row[0] for row in ai])

    def test_changed_ids_have_the_new_form(self):
        """Spec 2.5: a subject that does not vet gets "<date>-w<run date>-<n>" (n in rank order) and its old
        name-bearing id appears nowhere in the file; a vetted subject keeps "<date>-<slug of the canonical name>"."""
        text = json.dumps(self.after)
        incidents = {i["id"]: i for i in self.after["top"] + self.after["alsoSeen"]}
        for old, (new, why) in CHANGED_IDS.items():
            with self.subTest(old=old, why=why):
                self.assertRegex(new, r"^\d{4}-\d{2}-\d{2}-w20261124-\d+$")
                self.assertIn(new, incidents)
                self.assertFalse(incidents[new]["subjectVetted"])
                self.assertIsNone(incidents[new]["subjectCanonical"])
                self.assertNotIn(f'"{old}"', text)
        listed = {e["id"]: e for e in self.after["listedOnly"]}
        for old, (new, why) in CHANGED_LISTED_IDS.items():
            with self.subTest(old=old, why=why):
                self.assertIn(new, listed)
                self.assertFalse(listed[new]["subjectVetted"])
                self.assertNotIn(f'"{old}"', text)
        for incident_id, inc in incidents.items():
            if incident_id not in {new for new, _ in CHANGED_IDS.values()}:
                self.assertTrue(inc["subjectVetted"], incident_id)
                self.assertEqual(incident_id, f"{inc['dateUtc'] or inc['firstSeenUtc']}-"
                                              f"{pipeline.cluster.slugify(inc['subjectCanonical'])}")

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
