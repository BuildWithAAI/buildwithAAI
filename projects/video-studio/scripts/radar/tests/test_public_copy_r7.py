"""Public copy, seventh verification (verify7), radar half.

  blocking (D1 forms): the tie reads ordinary variants of D1's own four forms. "<S>, 34, a crypto trader", "<S> - a
      crypto trader -", "<S> claimed/confirmed ... his", "<S>'s private keys", "<S>'s X account ... his", and the
      victim-story shapes "<S> said the attacker drained his wallet", "<S> lost $2 million after an attacker emptied his
      wallet". Only an organisation's own role (CEO, founder, staff ...) between the subject and the pronoun unties.
  blocking (news lane): a story whose allowlisted actor a text ties to a person is omitted (personRecord), live and
      from a stored full file.
  major (stored path): a redaction placeholder ("[named person]", "[code]") in a stored text is read as the row's own
      subject; a row that continues an omitted row of the full history stays omitted.
  major (siblings): a row omitted for a D1 tie takes that day's rows of its lane with the same canonical subject.
  test strength: one test per D1 rule a mutant could delete unnoticed (the pronoun before "said", the canonical
      spelling, the parts of "A and B", the tracker item's description, a stored quote), and the over-caution side
      (a pronoun in the next sentence) and D5's window and lane.

Every name here is made up (Zentrix, Harbrook Exchange, Brindle, Thornet, Nimbuschain, Pruett ...). Brindle and Thornet
are one-token protocols of a copy of the allowlist (ALLOW6) used as a person's nickname.
"""

import copy
import json
import os
import types
import unittest
from unittest import mock

from radarlib import general, history, publish, safety, vet

from .test_public_copy_r4 import CD, item, rows_of
from .test_public_copy_r3 import rec
from .test_public_copy_r6 import ALLOW6, D1, R1, R2, _AllowlistPatched, member, org_member, stored, with_org

POLICY = "https://www.coindesk.com/policy/2026/11/25/"
BUSINESS = "https://www.coindesk.com/business/2026/11/25/"

# (subject, text): D1's forms in their ordinary variants (verify7 G-shapes), each a person row
TIED7 = {
    "G2-age-appositive": ("Brindle", "Brindle, 34, a crypto trader, lost the funds."),
    "G8-dash-appositive": ("Brindle", "Brindle - a crypto trader - lost $2 million."),
    "year-old-appositive": ("Thornet", "Thornet, 41-year-old investor, lost the funds."),
    "G3-claimed": ("Brindle", "Brindle claimed he lost $2 million."),
    "G11-confirmed-his-own": ("Thornet", "Thornet confirmed that his own wallet was emptied."),
    "G4-said-the-attacker": ("Brindle", "Brindle said the attacker drained his wallet."),
    "G13-said-a-user": ("Brindle", "Brindle said a user drained his wallet."),
    "told-the-scammer": ("Thornet", "Thornet told followers the scammer drained his wallet."),
    "lost-after-an-attacker": ("Brindle", "Brindle lost $2 million after an attacker emptied his wallet."),
    "said-a-hacker": ("Brindle", "Brindle said a hacker took his savings."),
    "G5-private-keys": ("Thornet", "Thornet's private keys were stolen by malware."),
    "G9-x-account": ("Brindle", "Brindle's X account was hijacked and his followers were scammed."),
    "G7-wife": ("Brindle", "Brindle's wife said the family lost $2 million."),
    "G10-ledger": ("Thornet", "Thornet's Ledger was drained."),
    "G6-who-his": ("Brindle", "Brindle, who lost his savings, asked for help."),
    "said-before": ("Thornet", "His seed phrase leaked, Thornet said."),
    "admitted": ("Brindle", "Brindle admitted he reused the seed phrase."),
    "explained": ("Thornet", "Thornet explained that her wallet was emptied."),
}
# (subject, text): an allowlisted organisation's ordinary coverage, never a person row
UNTIED7 = {
    "K1-ceo-quoted": ("Zentrix", 'Zentrix said its CEO would cover losses. "We are on it," he said.'),
    "K2-user-lost": ("Zentrix", "A user lost his funds on Zentrix."),
    "K3-hot-wallet": ("Zentrix", "Zentrix's hot wallet drained of $5 million."),
    "official-account": ("Zentrix", "Zentrix's official X account posted a warning."),
    "founder-between": ("Harbrook Exchange", "Harbrook Exchange said its founder told staff he expects a refund."),
    "next-sentence": ("Zentrix", "Zentrix says withdrawals resume. He said the team found the bug."),
    "exchange-apposition": ("Zentrix", "Zentrix, a crypto exchange, drained of $3 million."),
}


def news_item(title, url, desc):
    """A news-lane item (no exploit wording appended, unlike test_public_copy_r4.item)."""
    return {"title": title, "url": url, "desc": desc, "day": D1, "hour": 10}


def item_member(title, description):
    """A tracker record member whose ITEM carries the text (vet.member_texts reads the item's description)."""
    return types.SimpleNamespace(kind="news", title=title, lead="", excerpt="", item={"description": description},
                                 record={}, person_risk=False)


class TheFormsAndTheirVariants(unittest.TestCase):
    def test_every_variant_of_d1s_forms_ties(self):
        for label, (subject, text) in TIED7.items():
            with self.subTest(case=label):
                self.assertTrue(vet.vet_name(subject, ALLOW6))
                self.assertTrue(vet.tied_person_signal([text], subject, ALLOW6))
                self.assertEqual(vet.person_row({"protocol": subject}, [member(f"{subject} drained", text)], ALLOW6),
                                 "personRecord")
                self.assertEqual(publish.stored_person_row(stored(subject, f"{subject} drained", text), ALLOW6),
                                 "personRecord")

    def test_an_organisations_coverage_does_not(self):
        for label, (subject, text) in UNTIED7.items():
            with self.subTest(case=label):
                self.assertFalse(vet.tied_person_signal([text], subject, ALLOW6))
                self.assertIsNone(vet.person_row({"protocol": subject}, [org_member(subject), member(f"{subject} drained", text)],
                                                 ALLOW6))
                self.assertIsNone(publish.stored_person_row(with_org(stored(subject, f"{subject} drained", text)), ALLOW6))


class EachRuleHasATest(unittest.TestCase):
    """verify7 mutants that survived: each D1 rule, in person_row AND stored_person_row."""

    def both(self, protocol, member_, stored_row):
        self.assertEqual(vet.person_row({"protocol": protocol}, [member_], ALLOW6), "personRecord")
        self.assertEqual(publish.stored_person_row(stored_row, ALLOW6), "personRecord")

    def test_the_pronoun_before_said(self):
        text = "His seed phrase leaked, Brindle said."
        self.both("Brindle", member("Brindle drained", text), stored("Brindle", "Brindle drained", text))
        # an organisation's role between the pronoun and the subject unties it
        self.assertFalse(vet.tied_person_signal(["His team is on it, the CEO of Brindle said."], "Brindle", ALLOW6))

    def test_the_canonical_spelling_when_the_subject_vets_through_an_alias(self):
        self.assertEqual(vet.vet_name("ZTX Exchange", ALLOW6), "Zentrix")
        text = "Zentrix, a crypto trader, lost his savings."
        self.both("ZTX Exchange", member("ZTX Exchange drained", text), stored("ZTX Exchange", "ZTX Exchange drained", text))

    def test_the_parts_of_a_and_b(self):
        text = "Thornet, a trader, lost $1 million."
        self.assertEqual(vet.vet_name("Brindle and Thornet", ALLOW6), "Brindle and Thornet")
        self.both("Brindle and Thornet", member("Brindle and Thornet drained", text),
                  stored("Brindle and Thornet", "Brindle and Thornet drained", text))

    def test_the_tracker_items_description(self):
        self.assertEqual(vet.person_row({"protocol": "Brindle"},
                                        [item_member("Brindle drained", "Brindle lost his savings to a drainer.")],
                                        ALLOW6), "personRecord")
        self.assertEqual(vet.member_texts(item_member("t", "d")), ["t", "", "", "d"])

    def test_a_stored_quote_field(self):
        row = {"protocol": "Brindle", "sources": [{"id": "coindesk", "kind": "news", "title": "Brindle drained",
                                                    "excerpt": "", "quote": "Brindle said his wallet was drained.",
                                                    "ref": "coindesk@2026-11-25T10:00:00Z"}]}
        self.assertEqual(publish.stored_person_row(row, ALLOW6), "personRecord")
        self.assertIsNone(publish.stored_person_row(dict(row, sources=[dict(row["sources"][0], quote="")]), ALLOW6))

    def test_a_redaction_placeholder_is_the_rows_own_subject(self):
        for text in ("[named person] told followers he lost $2 million.", "[code] told followers he lost $2 million."):
            with self.subTest(text=text):
                self.assertEqual(publish.stored_person_row(stored("Brindle", "Brindle drained", text), ALLOW6),
                                 "personRecord")
        # a record-backed organisation (D6): a placeholder that is not tied leaves it public
        self.assertIsNone(publish.stored_person_row(with_org(stored("Brindle", "Brindle drained",
                                                                    "[named person] lost funds on the protocol.")), ALLOW6))


class SiblingRows(unittest.TestCase):
    def test_omit_tied_siblings_marks_same_lane_subject_and_day_only(self):
        # the tie key is the allowlist spelling of the subject (not the D6 vetting: a news-only tied row takes a
        # record-backed sibling with it)
        rows = [{"protocol": "nimbuschain", "lane": "crypto", "dateUtc": D1},
                {"protocol": "Nimbuschain", "lane": "ai", "dateUtc": D1},
                {"protocol": "Nimbuschain", "lane": "crypto", "dateUtc": R1},
                {"protocol": "Zentrix", "lane": "crypto", "dateUtc": D1}]
        publish.omit_tied_siblings(rows, {("crypto", "Nimbuschain", D1)}, ALLOW6)
        self.assertEqual([r.get("publicOmit") for r in rows], ["personRecord", None, None, None])


class EndToEnd(_AllowlistPatched):
    def test_the_victim_story_shapes_are_omitted(self):
        for label, excerpt in (("scammer", "Brindle told followers the scammer drained his wallet."),
                               ("attacker", "Brindle lost $2 million after an attacker emptied his wallet."),
                               ("age", "Brindle, 34, a crypto trader, lost the funds.")):
            with self.subTest(case=label):
                full, public, text = self.run_radar(R1, name=label, feeds={"coindesk": [item(
                    "Brindle loses $2 million to address poisoning", CD + label, excerpt)]})
                self.assertEqual(rows_of(public), [])
                self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 1)
                self.assertNotIn("brindle", text.lower())
                self.assertEqual(publish.validate_public(public, self.config), [])

    def test_the_counter_cases_stay_public(self):
        # D6: Zentrix's own structured organisation record backs the name; the tie leaves ordinary coverage public
        for label, (title, excerpt) in {"ceo": ("Zentrix exploited for $5 million", 'Zentrix said its CEO would cover losses.'),
                                        "user": ("Zentrix exploited for $5 million", "A user lost his funds on Zentrix.")}.items():
            with self.subTest(case=label):
                _full, public, _text = self.run_radar(R1, name=label, records=[rec("Zentrix", "The exchange paused withdrawals.", target="CEX")],
                                                      feeds={"coindesk": [item(title, CD + label, excerpt)]})
                self.assertEqual([r.get("subject") for r in rows_of(public)], ["Zentrix"])

    def test_a_reprojection_without_marks_and_with_a_tied_sibling(self):
        full, _public, _text = self.run_radar(R1, name="told", feeds={"coindesk": [item(
            "Brindle drained of $2 million", CD + "told", "Brindle told followers he lost $2 million.")]})
        self.assertEqual([r.get("publicOmit") for r in rows_of(full)], ["personRecord"])
        stripped = copy.deepcopy(full)
        for r in rows_of(stripped):
            r.pop("publicOmit", None)
        public = publish.public_doc(stripped, self.config)
        self.assertEqual(rows_of(public), [])
        self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 1)
        # a second, neutral row of the same subject, lane and day (two items that did not cluster) goes with it
        neutral, _p, _t = self.run_radar(R1, name="neutral", feeds={"coindesk": [item(
            "Brindle drained of $2 million", CD + "neutral", "The protocol paused deposits.")]})
        sibling = copy.deepcopy(rows_of(neutral)[0])
        sibling["id"] = sibling["id"] + "-2"
        self.assertIsNone(sibling.get("publicOmit"))
        stripped["alsoSeen"] = list(stripped["alsoSeen"]) + [sibling]
        public = publish.public_doc(stripped, self.config)
        self.assertEqual(rows_of(public), [])
        self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 2)
        self.assertEqual(publish.mark_omitted(stripped, None), 2)

    def test_day_two_on_full_history_keeps_the_omission(self):
        full1, public1, _ = self.run_radar(R1, name="d1", feeds={"coindesk": [item(
            "Brindle drained of $2 million", CD + "d1", "Brindle told followers he lost $2 million.")]})
        self.assertEqual(public1["counts"]["publicOmitted"]["personRecord"], 1)
        full_dir = os.path.join(self.tmp, "d1-live")
        os.makedirs(full_dir)
        with open(os.path.join(full_dir, f"{R1}.json"), "w", encoding="utf-8") as fh:
            json.dump(dict(full1, mode="live"), fh)    # a live run's full file (offline runs are never history)
        full2, public2, text2 = self.run_radar(R2, name="d2", history_dirs=[full_dir], feeds={"coindesk": [
            item("Brindle drained of $2 million, losses confirmed", CD + "d2", "The protocol confirmed the losses.",
                 day="2026-11-26")]})
        self.assertEqual([r.get("publicOmit") for r in rows_of(full2)], ["personRecord"])
        self.assertEqual(rows_of(public2), [])
        self.assertNotIn("brindle", text2.lower())

    def test_a_carried_omission_needs_no_text(self):
        # day one's mark is the only evidence (its stored text says nothing of a person): day two keeps the omission
        full1, _p, _t = self.run_radar(R1, name="m1", feeds={"coindesk": [item(
            "Brindle drained of $2 million", CD + "m1", "Brindle told followers he lost $2 million.")]})
        row = rows_of(full1)[0]
        self.assertEqual(row.get("publicOmit"), "personRecord")
        for s in row["sources"]:
            s["excerpt"] = "The protocol paused deposits."
        self.assertIsNone(publish.stored_person_row(dict(row, publicOmit=None), None), "no text signal left")
        full_dir = os.path.join(self.tmp, "m1-live")
        os.makedirs(full_dir)
        with open(os.path.join(full_dir, f"{R1}.json"), "w", encoding="utf-8") as fh:
            json.dump(dict(full1, mode="live"), fh)
        full2, public2, text2 = self.run_radar(R2, name="m2", history_dirs=[full_dir], feeds={"coindesk": [
            item("Brindle drained of $2 million, losses confirmed", CD + "m2", "The protocol confirmed the losses.",
                 day="2026-11-26")]})
        self.assertEqual([r.get("publicOmit") for r in rows_of(full2)], ["personRecord"])
        self.assertEqual(rows_of(public2), [])
        self.assertNotIn("brindle", text2.lower())


class NewsLane(_AllowlistPatched):
    """The news lane's own name book reads the allowlist file: Brindle is added to it as an organisation, as a real
    one-token entry would be."""

    def setUp(self):
        super().setUp()
        book = dict(general._name_book(), brindle=("Brindle", "org"))
        for cache, value in ((general._BOOK, book), (general._KNOWN_RX, {})):    # the name regex is built from the book
            patcher = mock.patch.dict(cache, value, clear=True)
            patcher.start()
            self.addCleanup(patcher.stop)
        # the redactor's allowlist words are built once per process: rebuild them from ALLOW6 for this test only
        for name in ("_ALLOW_WORDS", "_ALLOW_PHRASES", "_AI_PHRASES"):
            patcher = mock.patch.object(safety, name, None)
            patcher.start()
            self.addCleanup(patcher.stop)

    def stories(self, public):
        g = public.get("general") or {}
        return (g.get("stories") or []) + (g.get("singles") or [])

    def test_a_tied_actor_omits_the_story(self):
        cases = {"possessive": ("Brindle sued over token sale", POLICY + "p", "Brindle's savings were frozen by the court."),
                 "appositive": ("Brindle, a crypto influencer, raises $5 million for new fund", BUSINESS + "a",
                                "Brindle raised $5 million.")}
        for label, (title, url, excerpt) in cases.items():
            with self.subTest(case=label):
                full, public, text = self.run_radar(R1, name=label, feeds={"coindesk": [news_item(title, url, excerpt)]})
                fstories = (full["general"].get("stories") or []) + (full["general"].get("singles") or [])
                self.assertEqual([s.get("publicOmit") for s in fstories], ["personRecord"])
                self.assertEqual(self.stories(public), [])
                self.assertNotIn("brindle", text.lower())
                self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 1)
                # the stored path omits it too (a full file without the mark)
                for s in fstories:
                    s.pop("publicOmit", None)
                self.assertEqual(self.stories(publish.public_doc(full, self.config)), [])

    def test_an_organisations_story_keeps_its_actor(self):
        # D6 (accepted consequence): a news story has no structured organisation record, so its allowlisted actor is
        # never public; the story itself stays, by its category, under a neutral id
        _full, public, text = self.run_radar(R1, name="org", feeds={"coindesk": [news_item(
            "Brindle raises $40 million in funding round", BUSINESS + "o", "Brindle raised $40 million, its CEO said.")]})
        stories = self.stories(public)
        self.assertEqual([(s.get("actors"), s.get("actorsWithheld")) for s in stories], [([], True)])
        self.assertTrue(publish.NEUTRAL_STORY_RE.match(stories[0]["id"]), stories[0]["id"])
        self.assertNotIn("brindle", text.lower())
        self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 0)


class PossiblySameWindowAndLane(unittest.TestCase):
    """D5 is a mark for a person, never a match: only an earlier withheld row of the same lane and type, within a day."""

    def prev(self, day, lane="crypto"):
        return {"aliases": set(), "id": f"{day}-w20261128-1", "lane": lane, "type": "exploit", "dateUtc": day}

    def test_three_days_apart_or_another_lane_gets_no_mark(self):
        today = {"dateUtc": "2026-11-25", "lane": "crypto", "type": "exploit"}
        self.assertEqual(history.possibly_same(today, [self.prev("2026-11-24")]), "2026-11-24-w20261128-1")
        self.assertIsNone(history.possibly_same(today, [self.prev("2026-11-22")]))
        self.assertIsNone(history.possibly_same(today, [self.prev("2026-11-25", lane="ai")]))


if __name__ == "__main__":
    unittest.main()


class TheCheckLoadsNoPlantedModule(unittest.TestCase):
    """verify7 major (D2): check-public runs `python3 -I radar.py publish --check`; radar.py puts its own folder AFTER
    the standard library, so a module planted next to it (json.py) never shadows one the radar imports."""

    def test_a_planted_stdlib_name_is_not_loaded(self):
        import shutil
        import subprocess
        import sys
        import tempfile
        here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        tmp = tempfile.mkdtemp(prefix="radar-r7-plant-")
        self.addCleanup(shutil.rmtree, tmp, True)
        shutil.copy(os.path.join(here, "radar.py"), tmp)
        shutil.copytree(os.path.join(here, "radarlib"), os.path.join(tmp, "radarlib"),
                        ignore=shutil.ignore_patterns("__pycache__"))
        with open(os.path.join(tmp, "json.py"), "w", encoding="utf-8") as fh:
            fh.write("raise SystemExit(7)\n")
        r = subprocess.run([sys.executable, "-I", "-B", os.path.join(tmp, "radar.py"), "publish", "--help"],
                           capture_output=True, text=True, cwd=tmp, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr[-500:])
