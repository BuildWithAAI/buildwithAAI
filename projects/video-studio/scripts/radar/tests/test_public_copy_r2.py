"""Public copy, repair round 2: rule 2 (record vetting) looked at EVERY member of the incident, a person-shaped tracker
record makes a person row, and incidentRef is a closed form. Repair round 3 removed rule 2 (P2) and turned each of these
person signals into an OMISSION (P4): the cases below are now rows the public copy leaves out, not withheld rows.

Every name, outlet text and link here is made up (Marlowfen, Elvar, Kelvane, Talvo Brenning, Zentrix ...).
"""

import copy
import json
import os
import shutil
import tempfile
import unittest

from radarlib import publish, vet

from .test_public_copy import ALLOW, REAL, Radar, offline_fixture_day

D = "2026-11-25"
RUN = "2026-11-26"
CD = "https://www.coindesk.com/tech/2026/11/25/"
CT = "https://cointelegraph.com/news/"
SUFFIX = " The crypto exploit hit DeFi users."
TOKENS = ("marlowfen", "elvar", "kelvane", "talvo", "brenning", "vexley")


def rec(name, desc, amount=500000, day=D, ids=True):
    return {"day": day, "name": name, "amount": amount, "target": "DeFi Protocol", "ids": ids, "description": desc,
            "source": ""}


def sm(target, desc, loss="$500,000"):
    return {"day": D, "target": target, "description": desc, "loss": loss, "reference": "https://hacked.slowmist.io/"}


def item(title, url, desc=""):
    return {"title": title, "url": url, "desc": desc, "day": D, "hour": 10}


class RecordVettingReadsEveryMember(Radar):
    """Finding 1 (blocking): an incident whose other sources say its name is a person is never record-vetted; since
    repair round 3 (P4) such a row is omitted from the public copy, counted, its refs not in seenRecordRefs."""

    def assert_withheld(self, name, **case):
        full, public, text = self.run_radar(RUN, name=name, **case)
        rows = public["top"] + public["alsoSeen"] + public["listedOnly"]
        omitted = sum(public["counts"]["publicOmitted"].values())
        self.assertTrue(rows or omitted, "the case made no row (the test would be vacuous)")
        # repair round 3: a person signal omits the row (it is no longer a withheld row with its refs)
        self.assertEqual(rows, [], "a row a person signal marks is omitted")
        self.assertGreaterEqual(public["counts"]["publicOmitted"]["personRecord"], 1)
        self.assertNotIn("defillama-hacks@", text)
        self.assertNotIn("slowmist-hacked@", text)
        for row in rows:
            self.assertNotIn("subject", row)
            self.assertTrue(publish.NEUTRAL_INCIDENT_RE.match(row["id"]) or publish.NEUTRAL_LISTED_RE.match(row["id"]),
                            row["id"])
        low = text.lower()
        self.assertEqual([t for t in TOKENS if t in low], [])
        self.assertEqual(publish.validate_public(public, self.config), [])
        return full, public

    def test_x1_a_slowmist_record_about_a_person(self):
        self.assert_withheld("x1", records=[rec("Marlowfen", "Marlowfen was exploited through a logic error.")],
                             slowmist=[sm("Marlowfen", "Marlowfen had his wallet drained after his key leaked.")])

    def test_x2_a_news_item_about_a_person(self):
        self.assert_withheld("x2", records=[rec("Marlowfen", "Marlowfen was exploited through a logic error.")],
                             feeds={"coindesk": [item("Crypto trader Marlowfen loses $500,000 in exploit",
                                                      CD + "trader-exploit", "He said his wallet was drained." + SUFFIX)]})

    def test_x3_a_headline_that_calls_the_name_an_investor(self):
        self.assert_withheld("x3", records=[rec("Elvar", "Elvar was exploited.")],
                             feeds={"cointelegraph": [item("Elvar, a DeFi investor, says he lost $500,000 in exploit",
                                                           CT + "investor-exploit", SUFFIX)]})

    def test_x7_a_second_record_of_the_same_name_about_a_person(self):
        self.assert_withheld("x7", records=[rec("Marlowfen", "Marlowfen was exploited."),
                                            rec("Marlowfen", "Marlowfen, a trader, lost funds again; he said.",
                                                amount=200000, day="2026-11-24")])

    def test_a_one_token_record_name_that_speaks_is_a_person(self):
        # finding 3 narrowing: "<Name> said" in the record's own text
        self.assert_withheld("said", records=[rec("Kelvane", "Kelvane lost $500,000; Kelvane said the key leaked.")])

    def test_the_neutral_case_never_vets(self):
        # repair round 3 (P2): the former documented residual (a record and a news item with no person signal) is a
        # withheld row: neutral id, no name
        _f, public, text = self.run_radar(RUN, name="neutral", records=[rec("Marlowfen", "Marlowfen was exploited.")],
                                          feeds={"coindesk": [item("Marlowfen exploited for $500,000",
                                                                   CD + "protocol-exploit")]})
        rows = public["top"] + public["alsoSeen"] + public["listedOnly"]
        self.assertTrue(rows, "the case made a row")
        self.assertEqual([r for r in rows if "subject" in r], [])
        self.assertNotIn("marlowfen", text.lower())

    def test_publish_re_projection_refuses_a_stored_record_basis(self):
        # a full file written while rule 2 existed (subjectBasis "record") is vetted again by the allowlist alone
        full, _public, _ = self.run_radar(RUN, name="reproj", records=[rec("Marlowfen", "Marlowfen was exploited.")],
                                          feeds={"coindesk": [item("Marlowfen exploited for $500,000",
                                                                   CD + "protocol-exploit")]})
        doc = copy.deepcopy(full)
        rows = doc["top"] + doc["alsoSeen"]
        self.assertTrue(rows)
        for row in rows:
            row.update(subjectVetted=True, subjectCanonical="Marlowfen", subjectBasis="record")
        out = publish.public_doc(doc, self.config)
        self.assertEqual(publish.validate_public(out, self.config), [])
        self.assertEqual([r for r in out["top"] + out["alsoSeen"] if "subject" in r], [])
        self.assertNotIn("marlowfen", json.dumps(out).lower())


class PersonShapedRecordIsAPersonRow(Radar):
    """Finding 4: a DefiLlama record named like a person ("Talvo Brenning") is omitted, not published as a row whose
    record ref resolves online to the name."""

    def test_c23(self):
        full, public, text = self.run_radar(RUN, name="c23", records=[rec("Talvo Brenning", "Talvo Brenning was exploited.")])
        rows = public["top"] + public["alsoSeen"] + public["listedOnly"]
        self.assertEqual(rows, [])
        self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 1)
        self.assertNotIn("defillama-hacks@2026-11-25$500000", text)
        self.assertNotIn("brenning", text.lower())
        # the full (local) file still holds the row
        self.assertTrue(full["top"] + full["alsoSeen"] + full["listedOnly"])
        # and a re-projection of the full file omits it as well (stored record title)
        out = publish.public_doc(full, self.config)
        self.assertEqual(out["top"] + out["alsoSeen"] + out["listedOnly"], [])
        # a full file written before this repair listed the ref: re-projection leaves it out by its seen key
        legacy = copy.deepcopy(full)
        legacy["seenRecordRefs"] = ["defillama-hacks@2026-11-25$500000"]
        self.assertNotIn("defillama-hacks@2026-11-25$500000", publish.public_doc(legacy, self.config)["seenRecordRefs"])

    def test_an_org_word_record_is_not_a_person_row(self):
        _f, public, _ = self.run_radar(RUN, name="pool", records=[rec("Zelvane Pool", "The pool was exploited.")])
        self.assertTrue(public["top"] + public["alsoSeen"] + public["listedOnly"])


class IncidentRefIsClosed(unittest.TestCase):
    """Finding 2: incidentRef accepts only the parser's "aiid:<n>"."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="radar-public-r2-")
        cls.public_dir = os.path.join(cls.tmp, "public")
        cls.full = offline_fixture_day(cls.tmp, cls.public_dir)
        with open(os.path.join(cls.public_dir, "2026-11-24.json"), encoding="utf-8") as fh:
            cls.public = json.load(fh)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, True)

    def test_the_pattern(self):
        ctx = publish._Ctx(REAL, ALLOW)
        self.assertTrue(publish._one("incidentRef", "aiid:1846", None, ctx))
        for bad in ("tbrenning:7", "qvexley:12", "aiidx:1", "aiid:", "aiid:12a"):
            self.assertFalse(publish._one("incidentRef", bad, None, ctx), bad)
            self.assertFalse(publish.string_ok(bad, REAL, ALLOW), bad)

    def test_a_planted_ref_fails_validation(self):
        doc = copy.deepcopy(self.public)
        if not doc["listedOnly"]:
            # since repair round 4 the fixture day's only listed lead is omitted (its database record's text names a
            # person); project it from a copy without that mark so there is a listed lead to plant on (never skipped)
            full = copy.deepcopy(self.full)
            for e in full["listedOnly"]:
                e.pop("publicOmit", None)
                for src in e.get("sources") or ():
                    for k in ("excerpt", "lead", "title"):
                        if isinstance(src.get(k), str):
                            # D6: an allowlisted subject without a structured organisation record is an unvetted one,
                            # so any person word in the text omits the lead: plant on a lead with neutral text
                            src[k] = "A report on a configuration problem."
            doc = publish.public_doc(full, REAL)
        self.assertTrue(doc["listedOnly"], "a listed lead to plant on")
        self.assertEqual(publish.validate_public(doc, REAL), [])
        entry = doc["listedOnly"][0]
        if not entry.get("subject"):
            # incidentRefs go only with a published subject: give the lead an allowlisted one, so only the ref's own
            # rule can refuse what is planted below
            entry.update(subject="Binance", subjectBasis=vet.BASIS, subjectWithheld=False,
                         sources=list(entry.get("sources") or []) + [{"id": "defillama-hacks", "tier": "A"}])
            if not publish.NEUTRAL_LISTED_RE.match(entry["id"]):
                entry["id"] = "listed-2026-11-24-99"
        entry["incidentRefs"] = ["aiid:1846"]
        self.assertEqual(publish.validate_public(doc, REAL), [], "the closed form passes")
        entry["incidentRefs"] = ["tbrenning:7"]
        self.assertEqual(publish.validate_public(doc, REAL), ["listedOnly[].incidentRefs[]: incidentRef"])
        self.assertIn("listedOnly[].incidentRefs[]", publish.string_problems(doc, REAL))


if __name__ == "__main__":
    unittest.main()
