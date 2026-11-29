"""Repair round 11 (verify11 minors).

  1. A tracker record whose own name the redaction replaced whole ("[code]" for a handle-shaped "sablewick_eth",
     "[address]" for "0x...") is a person signal in the stored row too: the live run and the re-projection of the full
     file with its marks stripped both omit the row and count it, and its record ref never reaches seenRecordRefs.
  2. D6(a) needs a member of kind "structured": a member, a stored source or a public source with the tracker id
     defillama-hacks but kind "news" names nothing (the three kind checks of record_of and _has_organisation_tracker).

Every name here is made up (Zentrix is an entry of the made-up test allowlist; sablewick is a made-up handle).
"""

import copy
import json
import types
import unittest

from radarlib import publish, vet

from .test_public_copy_d6 import full_doc, news_row
from .test_public_copy_r3 import rec
from .test_public_copy_r4 import rows_of
from .test_public_copy_r6 import ALLOW6, D1, R1, _AllowlistPatched, org_member, org_source


def strip_marks(full):
    full = copy.deepcopy(full)
    for r in rows_of(full):
        for k in ("publicOmit", "subjectVetted", "subjectCanonical", "subjectBasis"):
            r.pop(k, None)
    return full


class ARecordNameTheRedactionReplaced(_AllowlistPatched):
    """1: the stored title "DefiLlama hacks: [code] (<date>)" stands for a handle the run saw."""

    def setUp(self):
        super().setUp()
        self.config = publish.load_sources_cfg()

    def test_the_stored_entry_is_a_person_signal(self):
        for placeholder in ("[code]", "[address]"):
            with self.subTest(name=placeholder):
                src = dict(org_source("Zentrix", "CEX"), title=f"DefiLlama hacks: {placeholder} ({D1})",
                           excerpt=f"{placeholder} · {D1} · loss not stated · target: CEX")
                self.assertTrue(publish._stored_record_signal(src, ALLOW6))
                row = news_row("Unknown subject", "Funds were drained.")
                row["sources"] = [src]
                self.assertEqual(publish.stored_person_row(row, ALLOW6), "personRecord")
        # an organisation's record keeps its name and is no signal (the control)
        self.assertFalse(publish._stored_record_signal(org_source("Zentrix", "CEX"), ALLOW6))

    def test_a_run_and_its_reprojection_omit_and_count_it(self):
        full, public, text = self.run_radar(
            R1, name="code-name", records=[rec("sablewick_eth", "Funds were drained.", amount=2000000, target="CEX")])
        titles = [s.get("title") for r in rows_of(full) for s in r.get("sources") or ()]
        self.assertIn(f"DefiLlama hacks: [code] ({D1})", titles, "the parser redacted the handle in the full file")
        reprojected = publish.public_doc(strip_marks(full), self.config)
        for label, doc in (("live", public), ("re-projection", reprojected)):
            with self.subTest(path=label):
                self.assertEqual(rows_of(doc), [])
                self.assertEqual(doc["counts"]["publicOmitted"].get("personRecord"), 1)
                self.assertFalse([r for r in doc.get("seenRecordRefs") or () if r.startswith("defillama-hacks@")])
                self.assertNotIn("sablewick", json.dumps(doc).lower())
                self.assertEqual(publish.validate_public(doc, self.config), [])


class TheRecordMustBeStructured(_AllowlistPatched):
    """2: the tracker id alone is no record: kind "news" gives no name, in a run's member, a stored source and a public
    row."""

    def test_a_member_of_kind_news(self):
        member = org_member("Zentrix", "CEX")
        self.assertEqual(vet.record_vetted("Zentrix", vet.records(None, [member]), ALLOW6), "Zentrix")
        news = types.SimpleNamespace(**dict(vars(member), kind="news"))
        self.assertIsNone(vet.record_of(news))
        self.assertIsNone(vet.record_vetted("Zentrix", vet.records(None, [news]), ALLOW6))

    def test_a_stored_source_of_kind_news(self):
        src = dict(org_source("Zentrix", "CEX"), title=f"DefiLlama hacks: Zentrix (2026-11-20)")
        self.assertEqual(vet.public_subject({"protocol": "Zentrix", "sources": [src]}, ALLOW6), "Zentrix")
        news = dict(src, kind="news")
        self.assertIsNone(vet.record_of(news))
        self.assertIsNone(vet.public_subject({"protocol": "Zentrix", "sources": [news]}, ALLOW6))

    def test_the_validator_refuses_a_name_backed_only_by_a_news_kind_source(self):
        cfg = publish.load_sources_cfg()
        backed = news_row("Zentrix", "The exchange paused withdrawals.")
        backed["sources"] = [org_source("Zentrix", "CEX")] + backed["sources"]
        out = publish.public_doc(full_doc([backed]), cfg, ALLOW6)
        self.assertEqual([r.get("subject") for r in out["top"]], ["Zentrix"])
        self.assertEqual(publish.validate_public(out, cfg, ALLOW6), [])
        planted = copy.deepcopy(out)
        for s in planted["top"][0]["sources"]:
            if s["id"] == "defillama-hacks":
                s["kind"] = "news"
        self.assertIn("top[].subject: no structured organisation record among its sources (D6)",
                      publish.validate_public(planted, cfg, ALLOW6))


if __name__ == "__main__":
    unittest.main()
