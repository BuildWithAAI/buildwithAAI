"""Vetting (public-copy spec section 3): when a subject or actor name may be public, and its canonical string.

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
            self.assertEqual(vet.vet_incident(incident(raw), [Member(raw)], ALLOWLIST)["subjectVetted"], False)

    def test_only_case_and_spacing_may_differ(self):
        self.assertTrue(vet.shape_ok("zentrix  "))
        self.assertFalse(vet.shape_ok("Zentrix's"))
        self.assertFalse(vet.shape_ok("Zentrix-Pay"))


class RuleOne(unittest.TestCase):
    def test_exact_match_returns_the_allowlist_spelling(self):
        self.assertEqual(vet.vet_name("ZENTRIX", ALLOWLIST), "Zentrix")
        self.assertEqual(vet.vet_name("kestrel  audit", ALLOWLIST), "Kestrel Audit")
        self.assertEqual(vet.vet_name("nimbuschain", ALLOWLIST), "Nimbuschain")
        result = vet.vet_incident(incident("zentrix"), (), ALLOWLIST)
        self.assertEqual(result, {"subjectVetted": True, "subjectCanonical": "Zentrix", "subjectBasis": "allowlist"})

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
        self.assertFalse(vet.vet_incident(incident("Zentrix", person_risk=True), (), ALLOWLIST)["subjectVetted"])
        self.assertEqual(vet.vet_actors(["Zentrix"], person_risk=True, allowlist=ALLOWLIST), (False, []))

    def test_actors_vet_only_together(self):
        self.assertEqual(vet.vet_actors(["zentrix", "Vaultora"], allowlist=ALLOWLIST), (True, ["Zentrix", "Vaultora"]))
        self.assertEqual(vet.vet_actors(["Zentrix", "Sampleland"], allowlist=ALLOWLIST), (False, []))
        self.assertEqual(vet.vet_actors([], allowlist=ALLOWLIST), (False, []))


class RuleTwo(unittest.TestCase):
    """A DefiLlama record vets its incident only when every condition holds; each test breaks one."""

    def vets(self, name="Quorrinswap", subject=None, **kw):
        member = Member(name, **kw)
        return vet.vet_incident(incident(subject or name), [member], ALLOWLIST)

    def test_the_good_case_vets_with_the_record_spelling(self):
        self.assertEqual(self.vets("Quorrinswap", subject="quorrinswap"),
                         {"subjectVetted": True, "subjectCanonical": "Quorrinswap", "subjectBasis": "record"})
        self.assertTrue(self.vets("Quorrin Finance")["subjectVetted"])

    def test_a_no_listed_protocol_id(self):
        self.assertFalse(self.vets(ids=False)["subjectVetted"])

    def test_a_target_type_outside_the_positive_set(self):
        for target in ("Wallet", "Token", "Crypto Card", None, "Something New"):
            self.assertFalse(self.vets(target=target)["subjectVetted"], target)
        self.assertFalse(self.vets("Zentrix Wallet", target="Wallet")["subjectVetted"])

    def test_b_another_name_or_a_bad_shape(self):
        self.assertFalse(self.vets("Quorrinswap", subject="Quorrinswap Labs")["subjectVetted"])
        self.assertFalse(self.vets("Quorrinswap (v2)", subject="Quorrinswap (v2)")["subjectVetted"])

    def test_c_two_tokens_need_an_organisation_word_and_three_never_vet(self):
        self.assertFalse(self.vets("Quorrin Vexley")["subjectVetted"])
        self.assertFalse(self.vets("Quorrin Vexley Capital")["subjectVetted"])
        self.assertTrue(self.vets("Quorrin Capital")["subjectVetted"])

    def test_d_a_person_signal_in_the_name(self):
        given = sorted(safety.FIRST_NAMES)[0].capitalize()
        self.assertFalse(self.vets(f"{given} Finance")["subjectVetted"])
        self.assertFalse(self.vets("Kiro Finance")["subjectVetted"])          # an AI name a person can have
        self.assertFalse(self.vets("@qvexley")["subjectVetted"])              # rule 0 and person_record

    def test_e_the_records_text_speaks_of_a_person(self):
        self.assertFalse(self.vets(description="Quorrinswap's founder said he lost the keys.")["subjectVetted"])
        self.assertTrue(self.vets(description="Quorrinswap paused its pools after an oracle bug.")["subjectVetted"])

    def test_slowmist_records_and_withheld_records_never_vet_by_rule_two(self):
        self.assertFalse(self.vets(sid="slowmist-hacked")["subjectVetted"])
        self.assertFalse(self.vets(withheld=["Quorrinswap"])["subjectVetted"])

    def test_the_ai_lane_has_no_record_rule(self):
        self.assertFalse(vet.vet_incident(incident("Quorrinswap", lane="ai"), [Member("Quorrinswap")],
                                          ALLOWLIST)["subjectVetted"])

    def test_the_validator_side(self):
        self.assertTrue(vet.subject_ok("Quorrin Finance", "record"))
        self.assertFalse(vet.subject_ok("Quorrin Vexley", "record"))
        self.assertTrue(vet.subject_ok("Zentrix", "allowlist", ALLOWLIST))
        self.assertFalse(vet.subject_ok("Quorrinswap", "allowlist", ALLOWLIST))
        self.assertFalse(vet.subject_ok("Zentrix", None, ALLOWLIST))

    def test_documented_residual_a_listed_protocol_record_with_a_bare_word_vets(self):
        # owner question 5: "Quorrin Pool" as a DefiLlama DeFi Protocol record with a protocol id vets (rule 2)
        self.assertTrue(self.vets("Quorrin Pool")["subjectVetted"])
        self.assertFalse(self.vets("Quorrin Pool", ids=False)["subjectVetted"])
        self.assertFalse(self.vets("Quorrin Pool", target="Wallet")["subjectVetted"])


if __name__ == "__main__":
    unittest.main()
