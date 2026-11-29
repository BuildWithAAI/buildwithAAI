"""Regression tests for repair round 6 (2026-11-29: one narrowing, no new mechanism).

A security headline that puts a person word after an organisation's name ("<Org> User <First Last> Loses ...") made
that whole string the incident's subject: the person's name was in the incident's id, title, source title and link.
extract_subject now refuses a subject with a person word at any position, so such a headline has no subject and is
listed without words. Every organisation and person below is made up (Zentrix, Quorrin Vexley).
"""

from radarlib import classify

from . import test_repair_round5 as round5
from .test_regressions import Scenario as _Scenario


class APersonWordAnywhereInTheSubjectRefusesIt(_Scenario):
    def test_extract_subject_refuses_a_person_word_at_any_position(self):
        for title in ("Zentrix User Quorrin Vexley Loses $40,000 to Address Poisoning",
                      "Zentrix Customer Quorrin Vexley Loses $40,000 to Address Poisoning",
                      "Zentrix Trader Quorrin Loses $40,000 to Address Poisoning",
                      "Zentrix Investor Loses $40,000 to Address Poisoning",
                      "Investor Quorrin Loses $40,000 to Address Poisoning"):
            self.assertEqual(classify.extract_subject(title), (None, None), title)
        # an organisation's own headline keeps its subject
        self.assertEqual(classify.extract_subject("Zentrix Hacked for $4M in Bridge Exploit")[0], "Zentrix")
        self.assertEqual(classify.extract_subject("Zentrix confirms hot wallet breach")[0], "Zentrix")
        self.assertEqual(classify.extract_subject("Zentrix Warns Users of Phishing Site")[0], "Zentrix")

    def test_the_headline_becomes_no_incident_and_names_nobody(self):
        for word in ("User", "Customer"):
            with self.subTest(word=word):
                url = f"https://thedefiant.io/news/hacks/zentrix-{word.lower()}-quorrin-vexley-loses-40000"
                doc, committed, markdown, links = round5.UnclusteredAndListedLeadsCarryNoWords.run_with_cache(self, "2026-11-26", {"thedefiant": [dict(
                    title=f"Zentrix {word} Quorrin Vexley Loses $40,000 to Address Poisoning", url=url,
                    pub="Wed, 25 Nov 2026 10:00:00 GMT", desc="The victim copied a poisoned address.")]},
                    f"role-{word.lower()}")
                for name in round5.NAMES:
                    self.assertEqual(committed.lower().count(name) + markdown.lower().count(name), 0, name)
                self.assertEqual(doc["top"] + doc["alsoSeen"], [])
                self.assertNotIn("loses-40000", committed)
                for entry in doc["unclustered"]:
                    self.assertFalse({"title", "excerpt", "url"} & set(entry), entry)
