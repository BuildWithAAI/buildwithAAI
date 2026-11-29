"""Decision D6: a name comes only from a structured organisation record.

The public copy gives a row (in every lane) a subject name and a named id only when (a) a member is a record of a
tracker on vet.ORGANISATION_TRACKERS whose OWN record name vets to that allowlist entry and whose OWN category is on that
tracker's closed list, and (b) the D1 tie fires on no member. Free text never names a row, however it is phrased. One
helper (vet.record_vetted / vet.public_subject) decides it for the live run and for the re-projection of a stored file.

  1. every leak shape of rounds 7, 8 and 9 publishes no name and no named id without such a record (live run, and the
     stored full file re-projected with its publicOmit marks stripped);
  2. a structured organisation record plus a news member tied to a person: an omitted, counted row;
  3. a record with an empty or unknown category gives no name;
  4. a record of a tracker that is not on the closed list gives no name;
  5. a record that vets to entry A beside a headline that says entry B: only A can be published;
  6. a stored vetting is never trusted; the D1 sibling rule still reaches a record-backed sibling; the migration keeps
     the neutral numbers a day already published; the validator's backstop refuses a name without a tracker source.

Every name here is made up (Brindle, Thornet and Zentrix are entries of a made-up allowlist; Quorrin Vexley, Marlowfen
Labs and Lisbon-like places are made-up text).
"""

import copy
import json
import unittest

from radarlib import GENERAL_SCHEMA, general, publish, vet

from .test_public_copy_r3 import rec
from .test_public_copy_r4 import CD, item, rows_of
from .test_public_copy_r6 import ALLOW6, D1, R1, TIED, _AllowlistPatched, member, org_member, org_source, stored
from .test_public_copy_r7 import TIED7
from .test_public_copy_r8 import TIED8

# verify9's shapes (leak R01-R34 and the code verifier's appositives), written with "{S}" for the allowlisted subject
TIED9 = {
    "R01-founder-of": "{S}, the founder of Marlowfen Labs, lost $2 million.",
    "R02-trader-at": "{S}, a trader at Marlowfen Labs, lost $2 million.",
    "R03-trader-in": "{S}, a trader in Lisbon, lost $2 million.",
    "R04-millionaire": "{S}, a crypto millionaire, lost $2 million.",
    "R05-engineer": "{S}, a software engineer, lost $2 million.",
    "R06-teenager": "{S}, a teenager, lost $2 million.",
    "R07-businessman": "{S}, a businessman, lost $2 million.",
    "R08-degen": "{S}, a well-known degen, lost $2 million.",
    "R09-who-is": "{S}, who is a crypto trader, lost $2 million.",
    "R11-colon-quote": "{S}: My wallet was drained",
    "R12-revealed": "{S} revealed he lost $2 million.",
    "R13-disclosed": "{S} disclosed he lost $2 million.",
    "R14-according-to": "According to {S}, he lost $2 million.",
    "R15-had-his": "{S} had his wallet drained of $2 million.",
    "R16-scammed-out-of": "{S} was scammed out of her savings.",
    "R17-email-account": "{S}'s email account was hacked and $2 million was taken.",
    "R18-hardware-wallet": "{S}'s hardware wallet was drained of $2 million.",
    "R22-entire-savings": "{S}'s entire crypto life savings were stolen.",
    "R23-real-name": "{S}, whose real name is Quorrin Vexley, lost $2 million.",
    "R24-x-user": "X user {S} lost $2 million.",
    "R25-trader-title": "Trader {S} lost $2 million.",
    "R26-mr": "Mr. {S} lost $2 million.",
    "R27-parenthesis-name": "{S} (Quorrin Vexley) lost $2 million.",
    "c9-developer-in": "{S}, a developer in Lisbon, lost $2 million.",
    "c9-followers": "{S}, a trader with 40,000 followers, lost $2 million.",
    "c9-victim-of": "{S}, a victim of address poisoning, lost $2 million.",
    "c9-trader-on-x": "{S}, a pseudonymous trader on X, lost $2 million.",
    "c9-investor-in": "{S}, an investor in Texas, lost $2 million.",
    "c9-holder-of": "{S}, a holder of the token, lost $2 million.",
}


def every_shape():
    """(label, subject, title, text) for every leak shape of rounds 6 to 9 in the suite."""
    out = [(f"r6-{k}", s, t, e) for k, (s, t, e) in TIED.items()]
    out += [(f"r7-{k}", s, f"{s} drained of $2 million", t) for k, (s, t) in TIED7.items()]
    out += [(f"r8-{k}", s, f"{s} drained of $2 million", t) for k, (s, t) in TIED8.items()]
    out += [(f"r9-{k}", "Brindle", f"{'Brindle'} drained of $2 million", t.format(S="Brindle")) for k, t in TIED9.items()]
    # the colon quote in a title, and in a second member only
    out.append(("r9-R11-title", "Brindle", "Brindle: My wallet was drained of $2 million", "The funds moved to a mixer."))
    return out


def full_doc(rows):
    """A minimal full radar file around stored rows (top) for publish.public_doc."""
    return {"schema": publish.SCHEMA, "runDate": "2026-11-26", "generatedUtc": "2026-11-26T05:00:00Z", "mode": "live",
            "window": {}, "scoring": {"weights": {}}, "top": rows, "alsoSeen": [], "listedOnly": [], "laneTop": {},
            "corrections": [], "seenRecordRefs": [], "sources": [], "history": {"files": []}, "counts": {}}


def news_row(protocol, text, rid=None, title=None, **extra):
    row = stored(protocol, title or f"{protocol} drained of $2 million", text)
    row.update(id=rid or f"{D1}-{publish.slugify(protocol)}", lane="crypto", type="exploit", status="developing",
               dateUtc=D1, firstSeenUtc=D1, reportedLosses=[], score={"total": 50.0, "factors": {}},
               shortReady={"ready": False, "missing": []}, **extra)
    return row


class EveryLeakShapeWithoutARecord(_AllowlistPatched):
    """1: without a structured organisation record, no shape publishes a name or a named id."""

    def test_the_helper_names_nothing(self):
        for label, subject, title, text in every_shape():
            with self.subTest(case=label):
                self.assertTrue(vet.vet_name(subject, ALLOW6))
                self.assertIsNone(vet.public_subject(stored(subject, title, text), (), ALLOW6))
                self.assertIsNone(vet.public_subject({"protocol": subject}, [member(title, text)], ALLOW6))
                self.assertFalse(vet.vet_incident({"protocol": subject}, ALLOW6, [member(title, text)])["subjectVetted"])
                # a shape the D1 tie reads still omits the row; one it misses is published by type (no name either way)
                if vet.tied_person_signal([title, text], subject, ALLOW6):
                    self.assertEqual(vet.person_row({"protocol": subject}, [member(title, text)], ALLOW6), "personRecord")
                    self.assertEqual(publish.stored_person_row(stored(subject, title, text), ALLOW6), "personRecord")

    def test_a_run_and_its_reprojection_name_nothing(self):
        for label, subject, title, text in every_shape():
            with self.subTest(case=label):
                full, public, ptext = self.run_radar(R1, name=label, feeds={"coindesk": [item(title, CD + label, text)]})
                self.assertNotIn(subject.lower(), ptext.lower())
                self.assertFalse([r for r in rows_of(public) if r.get("subject")])
                self.assertFalse([r for r in rows_of(public) if not publish.NEUTRAL_INCIDENT_RE.match(r["id"])])
                self.assertFalse([r for r in rows_of(full) if r.get("subjectVetted")], "the full file vets nothing either")
                stripped = copy.deepcopy(full)
                for r in rows_of(stripped):
                    r.pop("publicOmit", None)
                again = json.dumps(publish.public_doc(stripped, self.config))
                self.assertNotIn(subject.lower(), again.lower())

    def test_organisation_coverage_without_a_record_is_published_by_type(self):
        # no person signal at all: the row stays, by its type, under a neutral id
        _full, public, text = self.run_radar(R1, name="plain", feeds={"coindesk": [item(
            "Zentrix exploited for $5 million", CD + "plain", "The exchange paused withdrawals.")]})
        self.assertEqual([(r.get("subject"), r["subjectWithheld"]) for r in rows_of(public)], [(None, True)])
        self.assertTrue(publish.NEUTRAL_INCIDENT_RE.match(rows_of(public)[0]["id"]))
        self.assertNotIn("zentrix", text.lower())

    def test_a_person_word_omits_an_allowlisted_row_without_a_record(self):
        # the unvetted path: "a user lost his funds" omits a news-only row (with a record it is organisation coverage)
        text = "A user lost his funds on Brindle."
        self.assertEqual(vet.person_row({"protocol": "Brindle"}, [member("Brindle drained", text)], ALLOW6),
                         "personRecord")
        self.assertIsNone(vet.person_row({"protocol": "Brindle"}, [org_member("Brindle"), member("Brindle drained", text)],
                                         ALLOW6))


class ARecordAndATiedNewsMember(_AllowlistPatched):
    """2: the record backs the name (a), the tie (b) omits the row: counted, nothing of it public."""

    def test_the_row_is_omitted_and_counted(self):
        for label, text in (("appositive", "Brindle, a crypto trader, lost $2 million."),
                            ("told-he", "Brindle told followers he lost $2 million.")):
            with self.subTest(case=label):
                full, public, ptext = self.run_radar(
                    R1, name=label, records=[rec("Brindle", "The protocol paused deposits.", amount=2000000)],
                    feeds={"coindesk": [item("Brindle drained of $2 million", CD + label, text)]})
                self.assertEqual(len(rows_of(full)), 1, "the record and the news item are one row")
                self.assertTrue(rows_of(full)[0]["subjectVetted"], "(a) holds")
                self.assertEqual(rows_of(full)[0]["publicOmit"], "personRecord")
                self.assertEqual(rows_of(public), [])
                self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 1)
                self.assertNotIn("brindle", ptext.lower())
                stripped = copy.deepcopy(full)
                for r in rows_of(stripped):
                    r.pop("publicOmit", None)
                again = publish.public_doc(stripped, self.config)
                self.assertEqual(rows_of(again), [])
                self.assertEqual(again["counts"]["publicOmitted"]["personRecord"], 1)

    def test_the_helper_alone_refuses_a_tied_row(self):
        # (b) in the one helper itself, not only in the person-row path
        row = dict(stored("Brindle", "Brindle drained", "Brindle, a crypto trader, lost $2 million."))
        row["sources"] = [org_source("Brindle")] + row["sources"]
        self.assertIsNone(vet.public_subject(row, (), ALLOW6))
        row["sources"][1]["excerpt"] = "The protocol paused deposits."
        self.assertEqual(vet.public_subject(row, (), ALLOW6), "Brindle")

    def test_a_record_backed_organisations_coverage_is_named(self):
        _full, public, _text = self.run_radar(
            R1, name="org", records=[rec("Zentrix", "The exchange paused withdrawals.", amount=5000000, target="CEX")],
            feeds={"coindesk": [item("Zentrix exploited for $5 million", CD + "org", "A user lost his funds on Zentrix.")]})
        self.assertEqual([(r["id"], r.get("subject"), r.get("subjectBasis")) for r in rows_of(public)],
                         [(f"{D1}-zentrix", "Zentrix", "structuredRecord")])


class TheCategoryAndTheTracker(_AllowlistPatched):
    """3 and 4: an empty or unknown category, or a tracker off the closed list, gives no evidence."""

    def test_an_empty_or_unknown_category_names_nothing(self):
        for target in (None, "", "Wallet", "Token", "Individual", "Unknown Thing", "cex"):
            with self.subTest(target=target):
                self.assertIsNone(vet.record_vetted("Zentrix", vet.records(None, [org_member("Zentrix", target)]), ALLOW6))
                _full, public, text = self.run_radar(
                    R1, name=f"t-{target}", records=[rec("Zentrix", "The exchange paused withdrawals.", amount=5000000,
                                                         target=target)])
                self.assertFalse([r for r in rows_of(public) if r.get("subject")])
                self.assertNotIn("zentrix", text.lower())
        self.assertEqual(vet.record_vetted("Zentrix", vet.records(None, [org_member("Zentrix", "CEX")]), ALLOW6), "Zentrix")

    def test_a_tracker_off_the_list_names_nothing(self):
        # SlowMist Hacked (no organisation category), and a structured entry of any other source id, even with a
        # category from DefiLlama's list
        for tracker in ("slowmist-hacked", "web3isgoinggreat", "coindesk", None):
            with self.subTest(tracker=tracker):
                src = dict(org_source("Zentrix", "CEX"), id=tracker)
                self.assertIsNone(vet.public_subject({"protocol": "Zentrix", "sources": [src]}, (), ALLOW6))
        _full, public, text = self.run_radar(R1, name="sm", slowmist=[
            {"day": D1, "target": "Zentrix", "description": "The exchange paused withdrawals.", "loss": "$120,000",
             "reference": "https://hacked.slowmist.io/"}])
        self.assertFalse([r for r in rows_of(public) if r.get("subject")])
        self.assertNotIn("zentrix", text.lower())

    def test_the_stored_category_field_wins_over_the_excerpt(self):
        # a full file written since D6 carries recordCategory: a "target:" in the excerpt (a description's free text
        # could hold one) is then never read
        src = dict(org_source("Zentrix"), recordCategory=None, excerpt="Zentrix · 2026-11-25 · target: CEX")
        self.assertIsNone(vet.public_subject({"protocol": "Zentrix", "sources": [src]}, (), ALLOW6))
        legacy = {k: v for k, v in src.items() if k != "recordCategory"}
        self.assertEqual(vet.public_subject({"protocol": "Zentrix", "sources": [legacy]}, (), ALLOW6), "Zentrix")

    def test_the_record_name_rules(self):
        self.assertEqual(vet.record_entry("Zentrix CEX", ALLOW6), "Zentrix")
        self.assertEqual(vet.record_entry("Brindle AMM", ALLOW6), "Brindle")
        self.assertEqual(vet.record_entry("Brindle V3", ALLOW6), "Brindle")
        self.assertEqual(vet.record_entry("ZTX Exchange", ALLOW6), "Zentrix")              # an alias, as an entry
        for name in ("Zentrix (Quorrin Vexley)", "Zentrix Wallet", "Zentrix Quorrin", "Quorrin CEX", "zentrix_cex", None):
            self.assertIsNone(vet.record_entry(name, ALLOW6), name)


class TheRecordsEntryNotTheHeadlines(_AllowlistPatched):
    """5: a record of entry A beside a headline that says entry B: B is never published; A only for a row about A."""

    def test_the_helper(self):
        recs = vet.records(None, [org_member("Brindle")])
        self.assertEqual(vet.record_vetted("Brindle", recs, ALLOW6), "Brindle")
        self.assertIsNone(vet.record_vetted("Thornet", recs, ALLOW6))
        self.assertIsNone(vet.record_vetted("Brindle and Thornet", recs, ALLOW6), "every part needs its own record")
        both = vet.records(None, [org_member("Brindle"), org_member("Thornet")])
        self.assertEqual(vet.record_vetted("Brindle and Thornet", both, ALLOW6), "Brindle and Thornet")
        row = {"protocol": "Thornet", "sources": [org_source("Brindle"),
                                                  {"id": "coindesk", "kind": "news", "title": "Thornet drained"}]}
        self.assertIsNone(vet.public_subject(row, (), ALLOW6))
        self.assertEqual(vet.public_subject(dict(row, protocol="Brindle"), (), ALLOW6), "Brindle")

    def test_a_run(self):
        full, public, text = self.run_radar(
            R1, name="ab", records=[rec("Brindle", "The protocol paused deposits.", amount=2000000)],
            feeds={"coindesk": [item("Thornet drained of $2 million", CD + "ab", "The protocol paused deposits.")]})
        self.assertLessEqual({r.get("subject") for r in rows_of(public)}, {None, "Brindle"})
        self.assertNotIn("thornet", text.lower())
        stripped = copy.deepcopy(full)
        for r in rows_of(stripped):
            r.pop("publicOmit", None)
        self.assertNotIn("thornet", json.dumps(publish.public_doc(stripped, self.config)).lower())


class TheStoredFileAndTheBackstop(_AllowlistPatched):
    """6: re-projection of a stored file, the D1 sibling rule, the migration's numbering, the validator."""

    def setUp(self):
        super().setUp()
        self.config = publish.load_sources_cfg()

    def test_a_stored_vetting_is_never_trusted(self):
        for basis in ("allowlist", "record", "structuredRecord"):
            with self.subTest(basis=basis):
                row = news_row("Brindle", "The protocol paused deposits.", subjectVetted=True,
                               subjectCanonical="Brindle", subjectBasis=basis)
                out = publish.public_doc(full_doc([row]), self.config, ALLOW6)
                self.assertEqual([(r["id"], r.get("subject")) for r in out["top"]], [(f"{D1}-w20261126-1", None)])

    def test_a_tied_news_row_takes_its_record_backed_sibling(self):
        tied = news_row("Brindle", "Brindle, a crypto trader, lost $2 million.")
        backed = news_row("Brindle", "The protocol paused deposits.", rid=f"{D1}-brindle-2")
        backed["sources"] = [org_source("Brindle")] + backed["sources"]
        self.assertEqual(vet.public_subject(backed, (), ALLOW6), "Brindle", "alone it would be named")
        out = publish.public_doc(full_doc([tied, backed]), self.config, ALLOW6)
        self.assertEqual(out["top"], [])
        self.assertEqual(out["counts"]["publicOmitted"]["personRecord"], 2)
        rows = [tied, backed]
        publish.omit_tied_siblings(rows, publish.tied_keys(rows, ALLOW6), ALLOW6)
        self.assertEqual(backed.get("publicOmit"), "personRecord")

    def test_the_migration_keeps_published_neutral_numbers(self):
        # a full file written before D6: row 1 had the named id of an allowlisted subject, row 2 the neutral number 1
        first = news_row("Brindle", "The protocol paused deposits.")
        second = news_row("Marlowfen", "The protocol paused deposits.", rid=f"{D1}-marlowfen")
        out = publish.public_doc(full_doc([first, second]), self.config, ALLOW6)
        self.assertEqual([r["id"] for r in out["top"]], [f"{D1}-w20261126-2", f"{D1}-w20261126-1"])

    def test_an_omitted_row_without_a_record_loses_every_ref(self):
        # the run's subject_may_be_person and the re-projection's _seen_refs agree: an omitted allowlisted row that no
        # organisation record backs may be about the person, so even its tracker record's ref is left out
        ref = "slowmist-hacked@2026-11-25$120000"
        row = news_row("Brindle", "A user lost his funds on Brindle.", publicOmit="personRecord")
        row["sources"] = [{"id": "slowmist-hacked", "kind": "structured", "tracker": True, "ref": ref,
                           "recordCategory": None, "title": "SlowMist Hacked: Brindle (2026-11-25)",
                           "excerpt": "Brindle · 2026-11-25 · reported loss $120,000"}] + row["sources"]
        self.assertEqual(publish._seen_refs({"seenRecordRefs": [ref]}, [row], ALLOW6), [])
        backed = copy.deepcopy(row)
        backed["sources"].insert(0, org_source("Brindle"))
        self.assertEqual(publish._seen_refs({"seenRecordRefs": [ref]}, [backed], ALLOW6), [ref],
                         "a record-backed organisation's own record ref stays")

    def test_a_storys_organisation_keys_are_only_its_published_actors(self):
        story = {"id": "g-2026-11-25-zentrix-launch", "lane": "general", "category": "launch",
                 "categoryLabel": general.CATEGORY_LABEL["launch"], "stage": "live", "stageLabel": general.STAGE_LABEL["live"],
                 "stageClass": "final", "status": "developing", "dateUtc": D1, "firstRadarDate": "2026-11-26",
                 "personRisk": False, "actors": ["Zentrix"], "jurisdictions": [], "figures": [],
                 "keys": {"orgs": ["Zentrix", "Thornet"], "authorities": []}, "sources": [org_source("Zentrix")]}
        doc = full_doc([])
        doc["general"] = {"schema": GENERAL_SCHEMA, "lane": "general", "stories": [story], "singles": [], "top": []}
        out = publish.public_doc(doc, self.config, ALLOW6)
        got = out["general"]["stories"]
        self.assertEqual([(s["actors"], s["keys"]["orgs"]) for s in got], [(["Zentrix"], ["Zentrix"])])
        self.assertEqual(publish.validate_public(out, self.config, ALLOW6), [])

    def test_the_validator_refuses_a_name_without_an_organisation_tracker(self):
        backed = news_row("Brindle", "The protocol paused deposits.")
        backed["sources"] = [org_source("Brindle")] + backed["sources"]
        cfg = self.config
        out = publish.public_doc(full_doc([backed]), cfg, ALLOW6)
        self.assertEqual([r.get("subject") for r in out["top"]], ["Brindle"])
        self.assertEqual(publish.validate_public(out, cfg, ALLOW6), [])
        planted = copy.deepcopy(out)
        planted["top"][0]["sources"] = [s for s in planted["top"][0]["sources"] if s["id"] != "defillama-hacks"]
        self.assertEqual(publish.validate_public(planted, cfg, ALLOW6),
                         ["top[].subject: no structured organisation record among its sources (D6)"])


if __name__ == "__main__":
    unittest.main()
