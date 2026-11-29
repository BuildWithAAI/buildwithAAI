"""Public copy, repair round 6 (v6 findings), radar half.

  blocking (D1): an allowlisted subject no longer switches off a person signal TIED TO THE SUBJECT. "<subject>, a crypto
      trader", "<subject> said his wallet ...", "<subject> told followers he lost ...", "<subject>'s seed phrase",
      "<subject> lost his savings" make the row a person row (one helper, vet.tied_person_signal, behind vet.person_row
      and publish.stored_person_row): omitted, counted under personRecord, every ref kept out of seenRecordRefs. Generic
      person words in an allowlisted organisation's coverage (an executive quoted, a user who lost his funds ON the
      exchange, the exchange's hot wallet) do not.
  minor: the novelty reason of a row that matches nothing in a history whose public copies left rows out is neutral
      ("new to the public history ..."), in both lanes.
  minor (D5): a row whose only refs in the history are ambiguous reads "possibly in an earlier radar (shared reference,
      not matched)"; when lane, type and date agree with exactly one earlier withheld row, the LOCAL full file names it
      under possiblySameAs (never the public copy, never a match, carry or correction).
  minor: the history-file duplicate rule (a ref on two rows of one history file never matches) has a test.
  minor: validate_public reports a malformed public file (path and rule) instead of raising.
  minor: an allowlist alias that ends in an organisation word ("ZTX Exchange") is vetted on the longer headline span;
      only the canonical spelling is published.

Every name here is made up (Zentrix, Harbrook Exchange, Vaultora, Brindle, Thornet, Ostrova, Pruett ...). Brindle and
Thornet are added to a copy of the allowlist as one-token protocols and then used as a person's nickname.
"""

import copy
import datetime as dt
import json
import os
import shutil
import tempfile
import types
import unittest
from unittest import mock

from radarlib import classify, general, history, publish, score, vet

from .test_public_copy import _MAPS, ALLOW, Radar, classified, full_paths
from .test_public_copy_r3 import make_live, rec
from .test_public_copy_r4 import CD, item, rows_of

D1, R1, R2 = "2026-11-25", "2026-11-26", "2026-11-27"

# the made-up test allowlist plus two one-token protocols that a person's nickname can equal
ALLOW6 = copy.deepcopy(ALLOW)
ALLOW6["protocols"] = ALLOW6["protocols"] + ["Brindle", "Thornet"]


def member(title, excerpt="", kind="news"):
    return types.SimpleNamespace(kind=kind, title=title, lead="", excerpt=excerpt, item={}, record={},
                                 person_risk=False)


def stored(protocol, title, excerpt=""):
    return {"protocol": protocol, "sources": [{"id": "coindesk", "kind": "news", "title": title, "excerpt": excerpt,
                                               "ref": "coindesk@2026-11-25T10:00:00Z"}]}


# decision D6: a structured organisation record (a DefiLlama hacks record of an organisation category) of the subject,
# as a run's member and as a stored source entry. The D1 counter-cases below test the tie on a record-backed
# organisation: without such a record the subject is an unvetted one (any person signal omits the row).
def org_member(subject, category="DeFi Protocol"):
    return types.SimpleNamespace(kind="structured", sid="defillama-hacks", title=f"DefiLlama hacks: {subject} ({D1})",
                                 lead="", excerpt="", item={}, record={"name": subject, "targetType": category},
                                 person_risk=False)


def org_source(subject, category="DeFi Protocol"):
    return {"id": "defillama-hacks", "kind": "structured", "tracker": True, "recordCategory": category,
            "title": f"DefiLlama hacks: {subject} ({D1})", "excerpt": f"{subject} · {D1} · loss not stated",
            "ref": f"defillama-hacks@{D1}$na"}


def with_org(row, subject=None):
    subject = subject or row["protocol"]
    return dict(row, sources=[org_source(subject)] + list(row["sources"]))


# (subject, title, excerpt): a person signal tied to the subject itself
TIED = {
    "r1-appositive": ("Brindle", "Brindle, a crypto trader, loses $2 million after his seed phrase leaked",
                      "Brindle said his wallet was drained."),
    "r2-told-he": ("Thornet", "Thornet loses $900,000 to address poisoning",
                   "Thornet told followers he lost $900,000 from his wallet."),
    "said-his": ("Brindle", "Brindle drained of $2 million", "Brindle said his wallet was drained."),
    "possessive-seed": ("Thornet", "Thornet's seed phrase leaked, $1 million gone", ""),
    "lost-his": ("Brindle", "Brindle lost his savings to a fake wallet app", ""),
    "investor": ("Thornet", "Thornet, an investor, drained of $400,000", ""),
    # repair round 7: a user named between the subject and the pronoun no longer unties ("<subject> said ... his")
    "user-between": ("Zentrix", "Zentrix drained of $3 million", "Zentrix said a user lost his funds on the exchange."),
}
# (subject, title, excerpt): an allowlisted organisation's coverage with generic person words (not tied)
UNTIED = {
    "executive-quoted": ("Harbrook Exchange", "Harbrook Exchange drained of $4 million",
                         "Harbrook Exchange said its CEO told staff he expects a full refund."),
    "user-on-exchange": ("Zentrix", "Zentrix drained of $3 million",
                         "The exchange said a user lost his funds on Zentrix."),
    "a-user-lost-his": ("Zentrix", "Zentrix drained of $3 million", "A user lost his funds on Zentrix."),
    "hot-wallet": ("Zentrix", "Zentrix's hot wallet drained of $3 million", "Zentrix's hot wallet was emptied."),
    "exchange-apposition": ("Zentrix", "Zentrix, a crypto exchange, drained of $3 million", ""),
}


class TiedPersonSignal(unittest.TestCase):
    """D1 at the unit level: the one helper, and both callers (the run's members and a stored full-file row)."""

    def test_a_signal_tied_to_an_allowlisted_subject_omits_the_row(self):
        for label, (subject, title, excerpt) in TIED.items():
            with self.subTest(case=label):
                self.assertTrue(vet.vet_name(subject, ALLOW6), "the subject is on the allowlist")
                self.assertTrue(vet.tied_person_signal([title, excerpt], subject, ALLOW6))
                self.assertEqual(vet.person_row({"protocol": subject}, [member(title, excerpt)], ALLOW6),
                                 "personRecord")
                self.assertEqual(publish.stored_person_row(stored(subject, title, excerpt), ALLOW6), "personRecord")
                self.assertTrue(vet.subject_may_be_person({"protocol": subject}, [member(title, excerpt)], ALLOW6))

    def test_generic_person_words_in_an_organisations_coverage_do_not(self):
        for label, (subject, title, excerpt) in UNTIED.items():
            with self.subTest(case=label):
                self.assertTrue(vet.vet_name(subject, ALLOW6))
                self.assertFalse(vet.tied_person_signal([title, excerpt], subject, ALLOW6))
                both = [org_member(subject), member(title, excerpt)]
                self.assertIsNone(vet.person_row({"protocol": subject}, both, ALLOW6))
                self.assertIsNone(publish.stored_person_row(with_org(stored(subject, title, excerpt)), ALLOW6))
                self.assertFalse(vet.subject_may_be_person({"protocol": subject}, both, ALLOW6))
                # D6: without the record the subject is not vetted, so the row's refs may be a person's
                self.assertTrue(vet.subject_may_be_person({"protocol": subject}, [member(title, excerpt)], ALLOW6))

    def test_a_reprojection_keeps_every_ref_of_a_tied_row_out_of_seenRecordRefs(self):
        # publish._seen_refs on a stored full file: an allowlisted organisation's omitted row loses only its person's
        # records; a row whose subject a signal ties to a person loses every ref
        ref = "defillama-hacks@2026-11-25$900000"
        row = {"protocol": "Thornet", "publicOmit": "personRecord", "sources": [
            {"id": "defillama-hacks", "kind": "structured", "tracker": True, "ref": ref,
             "title": "DefiLlama hacks: Thornet (2026-11-25)", "excerpt": "Protocol Logic · target: DeFi Protocol"},
            {"id": "coindesk", "kind": "news", "ref": "coindesk@2026-11-25T10:00:00Z",
             "title": "Thornet loses $900,000", "excerpt": "Thornet told followers he lost $900,000 from his wallet."}]}
        full = {"seenRecordRefs": [ref]}
        self.assertEqual(publish._seen_refs(full, [row], ALLOW6), [])
        untied = copy.deepcopy(row)
        untied["sources"][1]["excerpt"] = "Thornet paused deposits."
        self.assertEqual(publish._seen_refs(full, [untied], ALLOW6), [ref], "an organisation's own record ref stays")

    def test_a_title_and_an_excerpt_are_never_read_as_one_sentence(self):
        # the title has the subject and a speech verb, the excerpt has the pronoun: not tied
        self.assertFalse(vet.tied_person_signal(["Zentrix says withdrawals resume",
                                                 "His team found the bug, a researcher said."], "Zentrix", ALLOW6))


class _AllowlistPatched(Radar):
    """The run with ALLOW6 as the news gate's allowlist: vetting AND the radar's own known-organisation lists (so a
    made-up one-token entry is known as an organisation, as a real entry would be)."""

    def setUp(self):
        super().setUp()
        patcher = mock.patch.object(vet, "_allowlist", lambda allowlist=None: ALLOW6 if allowlist is None else allowlist)
        patcher.start()
        self.addCleanup(patcher.stop)
        cache = mock.patch.dict(classify._ALLOWLIST_CACHE, {classify._ALLOWLIST: ALLOW6}, clear=True)
        cache.start()
        self.addCleanup(cache.stop)


class TiedSignalEndToEnd(_AllowlistPatched):
    def assert_omitted(self, full, public, text, nickname):
        self.assertEqual(rows_of(public), [])
        self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 1)
        self.assertNotIn(nickname.lower(), text.lower(), "no subject, no named id")
        self.assertEqual([r.get("publicOmit") for r in rows_of(full)], ["personRecord"])
        self.assertEqual(publish.validate_public(public, self.config), [])

    def test_r1_the_appositive_shape(self):
        full, public, text = self.run_radar(R1, name="r1", feeds={"coindesk": [item(
            "Brindle, a crypto trader, loses $2 million after his seed phrase leaked", CD + "r1",
            "Brindle said his wallet was drained.")]})
        self.assert_omitted(full, public, text, "Brindle")

    def test_r2_the_told_shape_with_a_tracker_record_whose_ref_stays_out(self):
        full, public, text = self.run_radar(
            R1, name="r2",
            records=[rec("Thornet", "Thornet told followers he lost $900,000 from his wallet.", amount=900000)],
            feeds={"coindesk": [item("Thornet loses $900,000 to address poisoning", CD + "r2",
                                     "Thornet told followers he lost $900,000 from his wallet.")]})
        self.assert_omitted(full, public, text, "Thornet")
        self.assertIn("defillama-hacks@2026-11-25$900000", [s.get("ref") for s in rows_of(full)[0]["sources"]])
        self.assertEqual(full["seenRecordRefs"], [], "the person row's record ref is not in the full file's list")
        self.assertEqual(public["seenRecordRefs"], [])
        self.assertNotIn("defillama-hacks@", text)

    def test_v14_an_allowlisted_record_that_mentions_another_person_stays(self):
        # the existing rule for an allowlisted organisation: generic person words in its coverage leave its row public
        _full, public, _text = self.run_radar(R1, name="v14", records=[rec("Vaultora", "Pruett lost his savings.")])
        self.assertEqual([r.get("subject") for r in rows_of(public)], ["Vaultora"])
        self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 0)

    def test_counter_an_exchange_quoting_its_executive_or_a_users_loss_stays(self):
        # D6: each exchange has its own structured organisation record (a DefiLlama CEX record); the D1 tie, the second
        # layer, leaves its ordinary coverage public
        cases = {"exec": ("Harbrook Exchange drained of $4 million",
                          "Harbrook Exchange said its CEO told staff he expects a full refund.", "Harbrook Exchange"),
                 "user": ("Zentrix drained of $3 million", "A user lost his funds on Zentrix.", "Zentrix"),
                 "hot": ("Zentrix's hot wallet drained of $3 million", "Zentrix's hot wallet was emptied.", "Zentrix")}
        for label, (title, excerpt, subject) in cases.items():
            with self.subTest(case=label):
                amount = 4000000 if label == "exec" else 3000000
                _full, public, _text = self.run_radar(
                    R1, name=label, records=[rec(subject, "The exchange paused withdrawals.", amount=amount, target="CEX")],
                    feeds={"coindesk": [item(title, CD + label, excerpt)]})
                self.assertEqual([r.get("subject") for r in rows_of(public)], [subject])
                self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 0)


class AnAliasEndingInAnOrganisationWord(_AllowlistPatched):
    def test_the_longer_span_vets_and_only_the_canonical_spelling_is_published(self):
        # D6: the exchange's own structured organisation record (under its entry's name) backs the canonical name
        full, public, text = self.run_radar(R1, name="alias", records=[rec("ZTX Exchange", "The exchange paused withdrawals.",
                                                                          amount=3000000, target="CEX")],
                                            feeds={"coindesk": [item(
            "ZTX Exchange drained of $3 million", CD + "ztx", "The exchange paused withdrawals.")]})
        self.assertEqual([r.get("protocol") for r in rows_of(full)], ["ZTX Exchange"])
        self.assertEqual([(r["id"], r.get("subject")) for r in rows_of(public)], [("2026-11-25-zentrix", "Zentrix")])
        self.assertNotIn("ztx", text.lower())

    def test_a_name_off_the_allowlist_is_still_cut_and_withheld(self):
        self.assertEqual(classify.extract_subject("Marlowfen Exchange drained of $3 million")[0], "Marlowfen")
        _full, public, text = self.run_radar(R1, name="off", feeds={"coindesk": [item(
            "Marlowfen Exchange drained of $3 million", CD + "mx", "The exchange paused withdrawals.")]})
        self.assertEqual([r.get("subject") for r in rows_of(public)], [None])
        self.assertNotIn("marlowfen", text.lower())


class NeutralNoveltyWording(unittest.TestCase):
    def test_one_neutral_wording_in_both_lanes(self):
        wording = "new to the public history (it leaves out rows about people, so this may have been seen before)"
        self.assertEqual(score.NOT_IN_PUBLIC_HISTORY, wording)
        self.assertEqual(general.NOT_IN_PUBLIC_HISTORY, wording)
        incident = {"dateUtc": R1, "type": "exploit"}
        value, why = score.novelty_factor(incident, None, dt.date.fromisoformat(R2), dt.date.fromisoformat(R1), {},
                                          history_omits=True)
        self.assertEqual(value, score.NOT_IN_PUBLIC_HISTORY_CAP)
        self.assertTrue(why.startswith(wording))
        value, why = score.novelty_factor(incident, None, dt.date.fromisoformat(R2), dt.date.fromisoformat(R1), {},
                                          history_omits=True, possibly_seen=True)
        self.assertEqual(value, score.NOT_IN_PUBLIC_HISTORY_CAP, "the cap is kept")
        self.assertTrue(why.startswith(score.POSSIBLY_SEEN))


def public_row(iid, ref, subject=None, kind="exploit"):
    row = {"id": iid, "dateUtc": D1, "lane": "crypto", "type": kind, "status": "developing",
           "sources": [{"id": "coindesk", "ref": ref}], "reportedLosses": []}
    if subject:
        row["subject"] = subject
    return row


class TheHistoryFileDuplicateRule(unittest.TestCase):
    """v6 mutant P15: a ref on two rows of ONE history file is ambiguous, even when today's run has it once."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="radar-r6-hist-")
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def write(self, rows):
        doc = {"schema": history.PUBLIC_SCHEMA, "mode": "live", "historyEligible": True, "runDate": R1,
               "top": rows, "alsoSeen": [], "counts": {"publicOmitted": {}}}
        with open(os.path.join(self.tmp, f"{R1}.json"), "w", encoding="utf-8") as fh:
            json.dump(doc, fh)
        return history.load_history([self.tmp], dt.date.fromisoformat(R2))

    def today(self, ref):
        return {"protocol": "Unknown subject", "dateUtc": D1, "lane": "crypto", "type": "exploit",
                "sources": [{"id": "coindesk", "ref": ref}], "reportedLosses": []}

    def test_a_ref_twice_in_a_history_file_and_once_today_never_matches(self):
        ref = "coindesk@2026-11-25T10:00:00Z"
        hist = self.write([public_row("2026-11-25-w20261126-1", ref), public_row("2026-11-25-w20261126-2", ref)])
        self.assertIn(ref, hist["ambiguousRefs"])
        self.assertIsNone(history.match_previous(self.today(ref), hist))

    def test_the_same_ref_once_in_the_history_file_still_matches(self):
        ref = "coindesk@2026-11-25T10:00:00Z"
        hist = self.write([public_row("2026-11-25-w20261126-1", ref)])
        self.assertEqual(history.match_previous(self.today(ref), hist)["id"], "2026-11-25-w20261126-1")

    def test_possibly_same_names_exactly_one_withheld_row(self):
        ref = "coindesk@2026-11-25T10:00:00Z"
        today = self.today(ref)
        # one withheld and one named row share the ref: the withheld one is the only candidate
        hist = self.write([public_row("2026-11-25-w20261126-1", ref), public_row("2026-11-25-zentrix", ref, "Zentrix")])
        sharers = history.ambiguous_sharers(today, hist)
        self.assertEqual(len(sharers), 2)
        self.assertEqual(history.possibly_same(today, sharers), "2026-11-25-w20261126-1")
        # two withheld rows: no mark (never a guess between two)
        hist = self.write([public_row("2026-11-25-w20261126-1", ref), public_row("2026-11-25-w20261126-2", ref)])
        self.assertIsNone(history.possibly_same(today, history.ambiguous_sharers(today, hist)))
        # another type: no mark
        hist = self.write([public_row("2026-11-25-w20261126-1", ref, kind="phishing"),
                           public_row("2026-11-25-zentrix", ref, "Zentrix")])
        self.assertIsNone(history.possibly_same(today, history.ambiguous_sharers(today, hist)))


class PossiblyInAnEarlierRadarDayTwo(Radar):
    """D5 end to end: two same-second items of one outlet on day one (one allowlisted, one withheld). Day two on public
    history cannot match the withheld one (the ref is ambiguous): it says so, and the local full file names the one
    earlier withheld row it may be. Nothing of it reaches the public copy; there is no carry and no correction."""

    def test_day_two_on_public_history(self):
        day1 = {"coindesk": [item("Zentrix exploited for $3 million", CD + "zentrix-3m", "Zentrix lost $3 million."),
                             item("Ostrova Pool drained of $2 million", CD + "ostrova-2m",
                                  "Ostrova Pool lost $2 million in an exploit.")]}
        # D6: Zentrix is named through its own structured organisation record
        zentrix = [rec("Zentrix", "The exchange paused withdrawals.", amount=3000000, target="CEX")]
        full1, public1, _ = self.run_radar(R1, feeds=day1, name="d1", records=zentrix)
        withheld = [r["id"] for r in rows_of(public1) if r.get("subject") is None]
        self.assertEqual(len(withheld), 1)
        pdir = os.path.join(self.tmp, "d1", "public")
        make_live(pdir)
        full2, public2, text2 = self.run_radar(R2, feeds=day1, history_dirs=[pdir], name="d2", records=zentrix)
        rows = [r for r in rows_of(full2) if r.get("protocol") not in ("Zentrix",)]
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertTrue(row["score"]["factors"]["novelty"]["reason"].startswith(score.POSSIBLY_SEEN))
        self.assertEqual(row.get("possiblySameAs"), withheld[0])
        self.assertNotEqual(row["id"], withheld[0], "never matched by it")
        self.assertEqual([l["amountUsd"] for l in row["reportedLosses"]], [2000000], "nothing carried")
        self.assertEqual(full2.get("corrections") or [], [])
        self.assertNotIn("possiblySameAs", text2)
        # the new full-file field is classified (dropped), like every other field of the full file
        self.assertEqual(sorted(p for p in full_paths(full2, maps=_MAPS) if p and not classified(p)), [])
        self.assertEqual(publish.validate_public(public2, self.config), [])


class MalformedPublicFilesAreReported(unittest.TestCase):
    """validate_public reports (path and rule) instead of raising on a malformed public file."""

    @classmethod
    def setUpClass(cls):
        here = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
        with open(os.path.join(here, "content", "zoora-security", "radar", "2026-11-28.json"), encoding="utf-8") as fh:
            cls.doc = json.load(fh)

    def test_three_malformed_shapes(self):
        self.assertEqual(publish.validate_public(self.doc), [], "the committed file passes")
        shapes = {
            "laneTop.crypto": lambda d: d["laneTop"].__setitem__("crypto", 1),
            "corrections[]": lambda d: d.__setitem__("corrections", [5]),
            "general.top": lambda d: d["general"].__setitem__("top", 3),
        }
        for path, plant in shapes.items():
            with self.subTest(shape=path):
                doc = copy.deepcopy(self.doc)
                plant(doc)
                problems = publish.validate_public(doc)
                self.assertTrue(problems)
                self.assertTrue(any(p.startswith(path + ":") for p in problems), problems)


if __name__ == "__main__":
    unittest.main()
