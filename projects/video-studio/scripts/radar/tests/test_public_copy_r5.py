"""Public copy, repair round 5 (v5 findings), radar half.

  major: a tracker record whose target type is an individual's (Wallet, Individual ...) marks its row as a person row
      WHATEVER its name: a record named after an allowlist entry ("Zentrix", or its alias "ZTX Exchange") is no longer
      exempt (vet.record_person_signal, publish._stored_record_signal). The row is omitted, counted under personRecord
      and its refs kept out of seenRecordRefs.
  minor: a full row whose only signal is its stored publicOmit mark is re-projected and omitted (stored_person_row).
  minor: is_allowlist_string refuses an allowlist entry holding a rule 0 character (parity with the daily subjectOk).
  minor: an article an outlet republished with a new time is not carried from public history as a second report of
      the same outlet (history._public_carried: one outlet, one report).

Every name here is made up (Zentrix, Vaultora, Talvo Brenning, Quorrin Vexley ...).
"""

import json
import os
import types
import unittest

from radarlib import publish, vet

from .test_public_copy import ALLOW, Radar
from .test_public_copy_r3 import make_live, rec
from .test_public_copy_r4 import CD, item, rows_of

D1, R1, R2 = "2026-11-25", "2026-11-26", "2026-11-27"


def member(name, target):
    return types.SimpleNamespace(kind="structured", record={"name": name, "targetType": target}, item={},
                                 title=f"DefiLlama hacks: {name} (2026-11-25)", lead="", excerpt="")


def stored(name, target):
    return {"protocol": name, "sources": [{"id": "defillama-hacks", "kind": "structured", "tracker": True,
                                           "title": f"DefiLlama hacks: {name} (2026-11-25)",
                                           "excerpt": f"Protocol Logic · target: {target} · Nimbuschain"}]}


class AnIndividualsRecordUnderAnAllowlistName(Radar):
    def test_the_member_and_stored_forms(self):
        for name in ("Zentrix", "ZTX Exchange", "Vaultora"):
            for target in ("Wallet", "Individual"):
                with self.subTest(name=name, target=target):
                    self.assertTrue(vet.vet_name(name), "the name is on the made-up allowlist")
                    self.assertTrue(vet.record_person_signal(member(name, target)))
                    self.assertTrue(vet.person_row_member(member(name, target)))
                    self.assertEqual(publish.stored_person_row(stored(name, target)), "personRecord")
            # an organisation's own record under the same name stays a published row
            self.assertFalse(vet.record_person_signal(member(name, "CEX")))
            self.assertIsNone(publish.stored_person_row(stored(name, "CEX")))

    def test_end_to_end_the_row_is_omitted_counted_and_its_refs_kept_out(self):
        for target in ("Wallet", "Individual"):
            for ids in (True, False):
                label = f"{target}-{ids}"
                with self.subTest(case=label):
                    full, public, text = self.run_radar(
                        R1, name=label, records=[rec("Zentrix", "Zentrix lost funds.", ids=ids, target=target)])
                    self.assertTrue([r for r in rows_of(full) if r.get("publicOmit") == "personRecord"])
                    self.assertEqual(rows_of(public), [])
                    self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 1)
                    self.assertEqual(public["seenRecordRefs"], [])
                    self.assertNotIn("defillama-hacks@", text)
                    self.assertNotIn("zentrix", text.lower())
                    self.assertEqual(publish.validate_public(public, self.config), [])

    def test_an_organisations_record_under_the_same_name_is_still_published(self):
        _full, public, _text = self.run_radar(R1, name="cex", records=[rec("Zentrix", "Zentrix lost funds.", target="CEX")])
        self.assertEqual([r.get("subject") for r in rows_of(public)], ["Zentrix"])


class TheStoredMarkAloneOmitsTheRow(unittest.TestCase):
    def test_a_row_carrying_only_publicOmit(self):
        row = {"protocol": "Zentrix", "publicOmit": "personRecord",
               "sources": [{"id": "coindesk", "kind": "news", "ref": "coindesk@2026-11-25T10:00:00Z"}]}
        self.assertIsNone(publish.stored_person_row(dict(row, publicOmit=None), ALLOW), "no other signal")
        self.assertEqual(publish.stored_person_row(row, ALLOW), "personRecord")
        self.assertEqual(publish.stored_person_row(dict(row, publicOmit="personHeld"), ALLOW), "personHeld")


class RuleZeroCharactersInTheValidator(unittest.TestCase):
    def test_an_allowlist_entry_with_a_forbidden_character_is_refused(self):
        allow = dict(ALLOW, organisations=["Zentrix", "Zentrix (Quorrin Vexley)", "Vaultora: Labs"])
        self.assertTrue(vet.is_allowlist_string("Zentrix", allow))
        self.assertFalse(vet.is_allowlist_string("Zentrix (Quorrin Vexley)", allow))
        self.assertFalse(vet.is_allowlist_string("Vaultora: Labs", allow))
        self.assertFalse(vet.subject_ok("Zentrix (Quorrin Vexley)", "allowlist", allow))


class ARepublishedArticleIsOneReport(Radar):
    def test_the_same_url_with_a_new_time_on_public_history(self):
        url = CD + "vaultora-2m"
        day1 = [item("Vaultora drained of $2 million", url, "Vaultora lost $2 million in an exploit.", day=D1)]
        self.run_radar(R1, name="d1", feeds={"coindesk": day1})
        pdir, fdir = os.path.join(self.tmp, "d1", "public"), os.path.join(self.tmp, "d1", "full")
        make_live(pdir, fdir)
        day2 = [item("Vaultora drained of $2 million (updated)", url, "Vaultora lost $2 million in an exploit.",
                     day=R1, hour=9)]
        for tag, hist in (("pub", pdir), ("full", fdir)):
            with self.subTest(history=tag):
                _full, public, _text = self.run_radar(R2, name=f"d2-{tag}", feeds={"coindesk": day2},
                                                      history_dirs=[hist])
                # D6: a news-only row is published by type (no structured organisation record names it)
                rows = rows_of(public)
                self.assertEqual(len(rows), 1)
                self.assertIsNone(rows[0].get("subject"))
                outlets = [s["ref"].split("@")[0] for s in rows[0]["sources"]]
                self.assertEqual(outlets, ["coindesk"], rows[0]["sources"])
                self.assertEqual([(l["amountUsd"], l.get("by")) for l in rows[0].get("reportedLosses", [])],
                                 [(2000000, "coindesk")])


if __name__ == "__main__":
    unittest.main()
