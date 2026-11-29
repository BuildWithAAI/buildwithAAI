"""Vetting (public-copy spec section 3): when a subject or actor name may be public, and its canonical string; and
(repair round 3, P4) when a row is about a person and the public copy omits it.

Every name here is made up (Zentrix, Vaultora, Quorrin Vexley, Sampleland ...). The allowlist is a made-up one passed
to vet, never the news gate's real file.
"""

import unittest

from radarlib import safety, vet

ALLOWLIST = {
    "organisations": ["Zentrix", "Example Wire Labs"],
    "protocols": ["Vaultora", "Orbitfold"],
    "securityFirms": ["Kestrel Audit"],
    "chains": ["Nimbuschain"],
    "aliases": [["Zentrix", "ZTX Exchange"], ["Sampleland Bureau", "SLB"]],
    "places": ["Sampleland"],
    "agencies": ["Sampleland Bureau"],
    "publishers": ["Example Wire"],
    "blocked": ["qvexley"],
    "officials": [],
    "show": ["Zoodger Show"],
    "terms": ["Hashwork"],
    "ambiguousNames": ["Orbitfold"],
}


class Member:
    """A DefiLlama record's mention, as vet_incident reads it."""

    def __init__(self, name, target="DeFi Protocol", ids=True, description="", sid="defillama-hacks", withheld=None):
        self.kind = "structured"
        self.sid = sid
        self.record = {"name": name, "targetType": target, "defillamaId": "101" if ids else None,
                       "parentProtocolId": None}
        self.item = {"lead": description, "excerpt": f"{name} · 2026-11-20 · reported loss $1,000,000",
                     **({"withheldNames": withheld} if withheld else {})}


def incident(protocol, person_risk=False, lane="crypto"):
    return {"protocol": protocol, "personRisk": person_risk, "lane": lane}


class RuleZero(unittest.TestCase):
    def test_each_forbidden_character_fails(self):
        for ch in vet.FORBIDDEN_CHARS:
            with self.subTest(ch=ch):
                self.assertFalse(vet.shape_ok(f"Zentrix{ch}Quorrin"))
                self.assertIsNone(vet.vet_name(f"Zentrix {ch} Quorrin", ALLOWLIST))

    def test_a_parenthetical_never_vets_through_the_allowlisted_part(self):
        for raw in ("Zentrix (Quorrin Vexley)", "Zentrix [Quorrin Vexley]", "Zentrix: Quorrin Vexley"):
            self.assertIsNone(vet.vet_name(raw, ALLOWLIST), raw)
            self.assertEqual(vet.vet_incident(incident(raw), ALLOWLIST)["subjectVetted"], False)

    def test_only_case_and_spacing_may_differ(self):
        self.assertTrue(vet.shape_ok("zentrix  "))
        self.assertFalse(vet.shape_ok("Zentrix's"))
        self.assertFalse(vet.shape_ok("Zentrix-Pay"))


class RuleOne(unittest.TestCase):
    def test_exact_match_returns_the_allowlist_spelling(self):
        self.assertEqual(vet.vet_name("ZENTRIX", ALLOWLIST), "Zentrix")
        self.assertEqual(vet.vet_name("kestrel  audit", ALLOWLIST), "Kestrel Audit")
        self.assertEqual(vet.vet_name("nimbuschain", ALLOWLIST), "Nimbuschain")
        # decision D6: the allowlist alone vets nothing; a structured organisation record of the entry does
        withheld = {"subjectVetted": False, "subjectCanonical": None, "subjectBasis": None}
        self.assertEqual(vet.vet_incident(incident("zentrix"), ALLOWLIST), withheld)
        result = vet.vet_incident(incident("zentrix"), ALLOWLIST, [Member("Zentrix", target="CEX")])
        self.assertEqual(result, {"subjectVetted": True, "subjectCanonical": "Zentrix", "subjectBasis": "structuredRecord"})

    def test_an_alias_vets_as_its_groups_entry(self):
        self.assertEqual(vet.vet_name("ZTX Exchange", ALLOWLIST), "Zentrix")
        # a group with no entry of the four keys vets nothing (its members are an agency)
        self.assertIsNone(vet.vet_name("SLB", ALLOWLIST))

    def test_joins_vet_only_when_every_part_vets(self):
        self.assertEqual(vet.vet_name("zentrix and vaultora", ALLOWLIST), "Zentrix and Vaultora")
        self.assertEqual(vet.vet_name("Zentrix, Vaultora and Kestrel Audit", ALLOWLIST),
                         "Zentrix, Vaultora and Kestrel Audit")
        self.assertIsNone(vet.vet_name("Zentrix and Quorrin", ALLOWLIST))
        self.assertTrue(vet.is_allowlist_string("Zentrix and Vaultora", ALLOWLIST))
        self.assertFalse(vet.is_allowlist_string("zentrix", ALLOWLIST))   # the validator wants the exact spelling

    def test_places_agencies_publishers_never_vet_a_subject(self):
        for raw in ("Sampleland", "Sampleland Bureau", "Example Wire"):
            self.assertIsNone(vet.vet_name(raw, ALLOWLIST), raw)

    def test_blocked_ambiguous_show_and_terms_never_vet(self):
        for raw in ("qvexley", "Orbitfold", "Zoodger Show", "Hashwork"):
            self.assertIsNone(vet.vet_name(raw, ALLOWLIST), raw)

    def test_a_missing_allowlist_vets_nothing(self):
        self.assertIsNone(vet.vet_name("Zentrix", {}))
        self.assertIsNone(vet.vet_name("Zentrix", "not a dict"))

    def test_personal_risk_always_wins(self):
        self.assertFalse(vet.vet_incident(incident("Zentrix", person_risk=True), ALLOWLIST)["subjectVetted"])
        self.assertEqual(vet.vet_actors(["Zentrix"], person_risk=True, allowlist=ALLOWLIST), (False, []))

    def test_actors_vet_only_together(self):
        recs = vet.records(None, [Member("Zentrix", target="CEX"), Member("Vaultora")])
        self.assertEqual(vet.vet_actors(["zentrix", "Vaultora"], allowlist=ALLOWLIST, recs=recs), (True, ["Zentrix", "Vaultora"]))
        self.assertEqual(vet.vet_actors(["Zentrix", "Sampleland"], allowlist=ALLOWLIST, recs=recs), (False, []))
        # decision D6: allowlisted actors without a structured organisation record each are never vetted
        self.assertEqual(vet.vet_actors(["zentrix", "Vaultora"], allowlist=ALLOWLIST), (False, []))
        self.assertEqual(vet.vet_actors(["zentrix", "Vaultora"], allowlist=ALLOWLIST, recs=recs[:1]), (False, []))
        self.assertEqual(vet.vet_actors([], allowlist=ALLOWLIST), (False, []))


class NoRecordRule(unittest.TestCase):
    """Repair round 3 (P2): rule 2 is removed. Each record that used to vet by its own DefiLlama record, and each
    residual a review found (a single surname, a handle-like, lowercase or dotted one-token name, "<given name>
    Capital", "Marlowfen Labs"), NEVER vets: only the allowlist names a subject."""

    RECORDS = ("Quorrinswap", "Quorrin Finance", "Quorrin Capital", "Quorrin Pool", "Marlowfen", "Marlowfen Labs",
               "Vexley", "Hollin", "Elvar", "Jessamy Capital", "sablewick", "sablewick.eth", "sable.wick", "qvexley_2")

    def test_no_record_vets_whatever_its_shape_and_members(self):
        for name in self.RECORDS:
            for kw in ({}, {"description": f"{name} paused its pools after an oracle bug."}, {"target": "CEX"}):
                with self.subTest(name=name, kw=kw):
                    result = vet.vet_incident(incident(name), ALLOWLIST)
                    self.assertEqual(result, {"subjectVetted": False, "subjectCanonical": None, "subjectBasis": None})
                    self.assertIsNone(vet.vet_name(name, ALLOWLIST))

    def test_rule_two_is_gone_from_the_module(self):
        for gone in ("record_vets", "name_shape_ok", "POSITIVE_TARGET_TYPES", "RECORD_SOURCE"):
            self.assertFalse(hasattr(vet, gone), gone)
        self.assertEqual(vet.BASES, ("structuredRecord",))     # decision D6: the one basis of a public name
        self.assertFalse(hasattr(vet, "legacy_vet"))           # a stored vetting is never trusted

    def test_the_validator_side_accepts_only_exact_allowlist_strings(self):
        for name in self.RECORDS + ("Zentrix",):
            self.assertFalse(vet.subject_ok(name, "record", ALLOWLIST), name)
        b = vet.BASIS
        self.assertTrue(vet.subject_ok("Zentrix", b, ALLOWLIST))
        self.assertTrue(vet.subject_ok("Zentrix and Vaultora", b, ALLOWLIST))
        self.assertFalse(vet.subject_ok("zentrix", b, ALLOWLIST))      # exact spelling only
        self.assertFalse(vet.subject_ok("ZTX Exchange", b, ALLOWLIST))  # an alias is published as its entry
        self.assertFalse(vet.subject_ok("Quorrinswap", b, ALLOWLIST))
        self.assertFalse(vet.subject_ok("Zentrix", None, ALLOWLIST))
        self.assertFalse(vet.subject_ok("Zentrix", "allowlist", ALLOWLIST))   # the pre-D6 basis is refused

    def test_a_stored_vetting_is_never_trusted(self):
        # D6: the public name is recomputed from the stored row (vet.public_subject); a stored "record" or "allowlist"
        # vetting names nothing by itself
        org = {"id": "defillama-hacks", "kind": "structured", "title": "DefiLlama hacks: Zentrix (2026-11-20)",
               "recordCategory": "CEX"}
        for basis in ("record", "allowlist", "structuredRecord"):
            stored = {"protocol": "Quorrin Pool", "subjectVetted": True, "subjectCanonical": "Quorrin Pool",
                      "subjectBasis": basis, "sources": [org]}
            self.assertIsNone(vet.public_subject(stored, (), ALLOWLIST), basis)
            stored = dict(stored, protocol="Zentrix", subjectCanonical="Zentrix", sources=[])
            self.assertIsNone(vet.public_subject(stored, (), ALLOWLIST), basis)
            self.assertEqual(vet.public_subject(dict(stored, sources=[org]), (), ALLOWLIST), "Zentrix")


class News:
    """A news item's mention, as person_row reads it."""

    def __init__(self, title, lead=""):
        self.kind, self.sid, self.record, self.person_risk = "news", "coindesk", None, False
        self.title, self.lead, self.excerpt = title, lead, ""
        self.item = {"title": title, "lead": lead}


class SlowMist(Member):
    def __init__(self, name, description):
        super().__init__(name, target=None, ids=False, description=description, sid="slowmist-hacked")


class PersonRow(unittest.TestCase):
    """Repair round 3 (P4, verify3:leak major): a person signal marks the row as about a person (omitted, counted)."""

    def why(self, protocol, members):
        return vet.person_row(incident(protocol), members, ALLOWLIST)

    def test_the_verifiers_shapes(self):
        cases = {
            "x1": ("Marlowfen", [Member("Marlowfen", description="Marlowfen was exploited through a logic error."),
                                 SlowMist("Marlowfen", "Marlowfen had his wallet drained after his key leaked.")]),
            "x4": ("Vexley", [Member("Vexley", description="Vexley was drained."),
                              News("Vexley exploited for $500,000; his wife Talvo Brenning reports theft")]),
            "w1": ("Hollin", [Member("Hollin", target="Wallet", ids=False,
                                     description="Hollin lost funds after a phishing signature.")]),
            "w3": ("sablewick.eth", [Member("sablewick.eth", target="Wallet", ids=False,
                                            description="sablewick.eth lost funds.")]),
            "w4": ("Hollin", [SlowMist("Hollin", "Hollin's wallet was drained via a phishing signature.")]),
        }
        for label, (protocol, members) in cases.items():
            with self.subTest(case=label):
                self.assertEqual(self.why(protocol, members), "personRecord")

    def test_each_record_signal_alone(self):
        self.assertTrue(vet.record_person_signal(Member("Hollin", target="Individual", ids=False), ALLOWLIST))
        self.assertTrue(vet.record_person_signal(Member("Hollin", target="Wallet", ids=False), ALLOWLIST))
        self.assertTrue(vet.record_person_signal(Member("sablewick"), ALLOWLIST))           # lowercase, handle-like
        self.assertTrue(vet.record_person_signal(Member("sablewick.eth"), ALLOWLIST))       # an ENS name
        self.assertTrue(vet.record_person_signal(Member("qv_2"), ALLOWLIST))
        self.assertTrue(vet.record_person_signal(SlowMist("Hollin", "Hollin's hot wallet was drained."), ALLOWLIST))
        # an organisation-shaped record, an inner capital, and an allowlisted name are no person signal
        self.assertFalse(vet.record_person_signal(Member("Quorrin Pool"), ALLOWLIST))
        self.assertFalse(vet.record_person_signal(Member("QuorrinSwap"), ALLOWLIST))
        self.assertFalse(vet.record_person_signal(Member("Zentrix", target="CEX"), ALLOWLIST))
        # ... but an individual's target type is one whatever the name (repair round 5)
        self.assertTrue(vet.record_person_signal(Member("Zentrix", target="Wallet"), ALLOWLIST))
        self.assertFalse(vet.record_person_signal(SlowMist("Zentrix", "Zentrix's hot wallet was drained."), ALLOWLIST))

    def test_a_record_signal_omits_an_allowlisted_row_too(self):
        self.assertEqual(self.why("Zentrix", [Member("Zentrix", target="CEX"),
                                              Member("sablewick.eth", target="Wallet", ids=False)]), "personRecord")

    def test_text_signals_count_only_for_a_subject_the_allowlist_does_not_vet(self):
        talk = News("A trader lost his savings in the Zentrix exploit")
        self.assertIsNone(self.why("Zentrix", [Member("Zentrix", target="CEX"), talk]))
        # repair round 7 (D1): "<subject> says ... his" ties the pronoun to the subject, whoever else the sentence names
        self.assertEqual(self.why("Zentrix", [Member("Zentrix", target="CEX"),
                                              News("Zentrix says a trader lost his savings in the exploit")]),
                         "personRecord")
        self.assertEqual(self.why("Quorrinswap", [Member("Quorrinswap"), talk]), "personRecord")
        self.assertIsNone(self.why("Quorrinswap", [Member("Quorrinswap"), News("Quorrinswap paused its pools")]))

    def test_person_risk_and_a_withheld_record(self):
        self.assertEqual(vet.person_row(incident("Zentrix", person_risk=True), (), ALLOWLIST), "personRisk")
        self.assertEqual(self.why("Zentrix", [Member(None, withheld=["Quorrin Vexley"])]), "personRecord")


if __name__ == "__main__":
    unittest.main()
