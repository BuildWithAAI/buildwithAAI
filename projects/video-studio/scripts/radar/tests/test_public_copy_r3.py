"""Public copy, repair round 3 (verify3 findings).

  P2: rule 2 (a subject vetted by its DefiLlama record) is removed; the allowlist is the only rule, so each record shape
      a review found (a single surname, a handle-like, lowercase or dotted one-token name, "<given name> Capital",
      "Marlowfen Labs", one name on two trackers) never vets.
  P4: the person signals that used to refuse record vetting now OMIT the row (counted, refs out of seenRecordRefs).
  Blocking: a news ref "<outlet>@<publishedUtc>" may stand for two articles (one outlet, two items of one second, or a
      date-only feed); such a ref never matches, carries or corrects across days, and a shared ref never joins two rows
      whose names differ.
  Minor: on public history that left person rows out, a row that matches nothing is "not in the public history", never
      new, and gets no new-incident or new-story bonus.

Every name, outlet text and link here is made up (Zentrix, Ostrova, Marlowfen, Hollin, sablewick, Talvo Brenning ...).
"""

import copy
import json
import os

from radarlib import cluster, general, history, publish, score

from .test_public_copy import Radar

D1, R1, R2 = "2026-11-25", "2026-11-26", "2026-11-27"
CD = "https://www.coindesk.com/tech/2026/11/25/"
SUFFIX = " The crypto exploit hit DeFi users."
TOKENS = ("marlowfen", "hollin", "sablewick", "vexley", "brenning", "jessamy", "ostrova")


def rec(name, desc, amount=500000, day=D1, ids=True, target="DeFi Protocol"):
    return {"day": day, "name": name, "amount": amount, "target": target, "ids": ids, "description": desc, "source": ""}


def sm(target, desc, loss="$400,000"):
    return {"day": D1, "target": target, "description": desc, "loss": loss, "reference": "https://hacked.slowmist.io/"}


def item(title, url, desc="", hour=10, day=D1):
    return {"title": title, "url": url, "desc": desc + SUFFIX, "day": day, "hour": hour}


def rows_of(doc):
    return doc["top"] + doc["alsoSeen"] + doc["listedOnly"]


def make_live(*dirs, date=R1):
    """The offline run writes offline mode; history reads live files only."""
    for d in dirs:
        path = os.path.join(d, f"{date}.json")
        with open(path, encoding="utf-8") as fh:
            doc = json.load(fh)
        doc["mode"], doc["historyEligible"] = "live", True
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(doc, fh)


class NoRecordRuleEndToEnd(Radar):
    """P2: every record shape the reviews found publishes no name, through collect and the public copy."""

    CASES = {
        "surname": [rec("Vexley", "Vexley was drained.")],
        "lowercase-handle": [rec("sablewick", "sablewick lost funds after a key leak.")],
        "dotted": [rec("sable.wick", "The protocol lost funds after a key leak.")],
        "labs": [rec("Marlowfen Labs", "Marlowfen Labs was exploited through a logic error.")],
        "given-name-capital": [rec("Jessamy Capital", "Jessamy Capital was exploited.")],
        "pool": [rec("Marlowfen Pool", "The pool was exploited through a logic error.")],
    }

    def test_no_record_name_is_published(self):
        for label, records in self.CASES.items():
            with self.subTest(case=label):
                full, public, text = self.run_radar(R1, records=records, name=label)
                rows = rows_of(public)
                self.assertTrue(rows or public["counts"]["publicOmitted"]["personRecord"], "the case made a row")
                for row in rows:
                    self.assertNotIn("subject", row)
                    self.assertTrue(publish.NEUTRAL_INCIDENT_RE.match(row["id"]) or publish.NEUTRAL_LISTED_RE.match(row["id"]))
                self.assertEqual([t for t in TOKENS if t in text.lower()], [])
                self.assertEqual(publish.validate_public(public, self.config), [])
                self.assertTrue(all(r.get("subjectBasis") in (None, "allowlist") for r in rows_of(full)))

    def test_one_name_on_two_trackers_with_neutral_text(self):
        _full, public, text = self.run_radar(R1, name="two-trackers",
                                             records=[rec("Hollin", "Hollin was exploited through a reentrancy bug.")],
                                             slowmist=[sm("Hollin", "Hollin lost funds to a logic error.")])
        self.assertTrue(rows_of(public))
        self.assertEqual([r for r in rows_of(public) if "subject" in r], [])
        self.assertNotIn("hollin", text.lower())


class PersonSignalsOmitTheRow(Radar):
    """P4 (verify3:leak, major): the verifier's shapes x1, x4, w1, w3 and w4 are omitted, counted, refs kept out."""

    CASES = {
        "x1": {"records": [rec("Marlowfen", "Marlowfen was exploited through a logic error.")],
               "slowmist": [sm("Marlowfen", "Marlowfen had his wallet drained after his key leaked.", loss="$500,000")]},
        "x4": {"records": [rec("Vexley", "Vexley was drained.")],
               "feeds": {"coindesk": [item("Vexley exploited for $500,000; his wife Talvo Brenning reports theft",
                                           CD + "vexley-wife")]}},
        "w1": {"records": [rec("Hollin", "Hollin lost funds after a phishing signature.", ids=False, target="Wallet")]},
        "w3": {"records": [rec("sablewick.eth", "sablewick.eth lost funds.", ids=False, target="Wallet")]},
        "w4": {"slowmist": [sm("Hollin", "Hollin's wallet was drained via a phishing signature.")]},
    }

    def check(self, label, case):
        full, public, text = self.run_radar(R1, name=label, **case)
        marked = [r for r in rows_of(full) if r.get("publicOmit")]
        self.assertTrue(marked, "the full file marks the row")
        self.assertEqual(rows_of(public), [])
        self.assertGreaterEqual(public["counts"]["publicOmitted"]["personRecord"], 1)
        self.assertEqual(public["seenRecordRefs"], [])
        self.assertNotIn("defillama-hacks@", text)
        self.assertNotIn("slowmist-hacked@", text)
        self.assertEqual([t for t in TOKENS if t in text.lower()], [])
        self.assertEqual(publish.validate_public(public, self.config), [])
        return full, public

    def test_each_shape_is_omitted(self):
        for label, case in self.CASES.items():
            with self.subTest(case=label):
                self.check(label, case)

    def test_a_re_projection_omits_them_from_the_stored_rows_alone(self):
        # `radar.py publish` of a full file without the pipeline's mark (a file written before this repair): the stored
        # record title, excerpt ("target: Wallet") and text decide the same
        for label, case in self.CASES.items():
            with self.subTest(case=label):
                full, _public = self.check(f"{label}-reproj", case)
                doc = copy.deepcopy(full)
                for row in rows_of(doc):
                    row.pop("publicOmit", None)
                doc["seenRecordRefs"] = sorted({s["ref"] for r in rows_of(full) for s in r.get("sources") or ()
                                                if s.get("ref") and "$" in s["ref"]})
                out = publish.public_doc(doc, self.config)
                self.assertEqual(rows_of(out), [])
                self.assertEqual(out["seenRecordRefs"], [])

    def test_a_legacy_na_ref_of_an_omitted_row_is_left_out(self):
        # a full file from before refs has seenRecordKeys only: its "$na" refs stand for any record of a tracker and
        # date, so the one of an omitted row's record goes (the 2026-11-24 and 2026-11-28 files were such files)
        full, _public = self.check("w1-legacy", self.CASES["w1"])
        doc = copy.deepcopy(full)
        for row in rows_of(doc):
            row.pop("publicOmit", None)
        doc.pop("seenRecordRefs", None)
        doc["seenRecordKeys"] = [f"defillama:Hollin@{D1}", "defillama:Zentrix@2026-11-20"]
        out = publish.public_doc(doc, self.config)
        self.assertEqual(out["seenRecordRefs"], ["defillama-hacks@2026-11-20$na"])
        # and an omitted "$na" ref takes every ref of its tracker and date
        self.assertFalse(publish._seen_refs({"seenRecordRefs": [f"defillama-hacks@{D1}$7"]}, [
            {"sources": [{"id": "defillama-hacks", "kind": "structured", "eventDate": D1, "ref": f"defillama-hacks@{D1}$na"}]}]))

    def test_an_allowlisted_organisation_is_not_omitted_for_a_pronoun(self):
        # the text signals were rule 2's refusals: they count only for a subject the allowlist does not vet
        _full, public, _ = self.run_radar(R1, name="org", records=[rec("Zentrix", "Zentrix was exploited.", target="CEX")],
                                          feeds={"coindesk": [item("Zentrix exploited for $500,000",
                                                                   CD + "zentrix-exploited",
                                                                   "A trader said his account was drained.")]})
        self.assertEqual([r.get("subject") for r in public["top"] + public["alsoSeen"]], ["Zentrix"])
        self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 0)


class AmbiguousRefsNeverMatch(Radar):
    """Blocking (verify3:leak): a same-second or a date-only news ref never joins two stories across days."""

    def two_days(self, day1, day2, label, records=None, records2=None):
        records2 = records if records2 is None else records2
        self.run_radar(R1, records=records, feeds=day1, name=f"{label}-d1")
        full_dir = os.path.join(self.tmp, f"{label}-d1", "full")
        public_dir = os.path.join(self.tmp, f"{label}-d1", "public")
        make_live(full_dir, public_dir)
        with open(os.path.join(full_dir, f"{R1}.json"), encoding="utf-8") as fh:
            day1_full = json.load(fh)
        out = {}
        for kind, hist in (("public", public_dir), ("full", full_dir)):
            out[kind] = self.run_radar(R2, records=records2, feeds=day2, history_dirs=[hist], name=f"{label}-{kind}")
        return day1_full, out

    def assert_no_false_change(self, out):
        for kind, (full, public, _text) in out.items():
            with self.subTest(history=kind):
                self.assertEqual(full["corrections"], [], "no figure or status change is invented")
                self.assertEqual(public["corrections"], [])
                for row in full["top"] + full["alsoSeen"]:
                    amounts = {round(e["amountUsd"]) for e in row["reportedLosses"]}
                    self.assertTrue(amounts <= {2000000} or amounts <= {3000000}, (row["protocol"], amounts))

    def test_two_items_of_one_outlet_in_the_same_second(self):
        feeds = {"coindesk": [item("Zentrix exploited for $3 million", CD + "zentrix-3m", "Zentrix lost $3 million."),
                              item("Ostrova Pool drained of $2 million", CD + "ostrova-pool-2m",
                                   "Ostrova Pool lost $2 million in an exploit.")]}
        records = [rec("Zentrix", "Zentrix was exploited.", amount=3000000, target="CEX")]
        day1, out = self.two_days(feeds, feeds, "same-second", records=records)
        ref = "coindesk@2026-11-25T10:00:00Z"
        self.assertEqual(sum(1 for r in day1["top"] + day1["alsoSeen"] for s in r["sources"] if s.get("ref") == ref), 2)
        self.assert_no_false_change(out)
        before = {r["protocol"]: r["id"] for r in day1["top"] + day1["alsoSeen"]}
        ostrova_before = next(i for p, i in before.items() if p.startswith("Ostrova"))
        for kind, (full, _public, _text) in out.items():
            with self.subTest(history=kind):
                ostrova = [r for r in full["top"] + full["alsoSeen"] if r["protocol"].startswith("Ostrova")]
                self.assertEqual(len(ostrova), 1)
                self.assertNotEqual(ostrova[0]["id"], before["Zentrix"], "the other incident's id is never taken")
                if kind == "full":
                    # full history has its name: the same incident as on day one
                    self.assertEqual(ostrova[0]["id"], ostrova_before)
                # public history: its name is withheld and its only ref is ambiguous; the fallback key needs an
                # incident date, which this one lacks, so it is not matched (a new neutral id: saying less, never wrong)
                self.assertFalse(any(s.get("carried") and s.get("id") == "defillama-hacks" for s in ostrova[0]["sources"]))

    def test_date_only_times(self):
        day1 = {"coindesk": [item("Ostrova Pool drained of $2 million", CD + "ostrova-pool-2m",
                                  "Ostrova Pool lost $2 million in an exploit.", hour=0)]}
        # day two: that item has rotated out; another article of the same outlet and the same date-only time
        day2 = {"coindesk": [item("Zentrix exploited for $3 million", CD + "zentrix-3m", "Zentrix lost $3 million.",
                                  hour=0)]}
        # the Zentrix record appears on day two only, so day one's single row is the withheld one with the midnight ref
        records = [rec("Zentrix", "Zentrix was exploited.", amount=3000000, target="CEX", day="2026-11-26")]
        day1_full, out = self.two_days(day1, day2, "date-only", records=[], records2=records)
        self.assertEqual(len(day1_full["top"] + day1_full["alsoSeen"]), 1)
        self.assertTrue(any(s.get("ref") == "coindesk@2026-11-25T00:00:00Z"
                            for r in day1_full["top"] + day1_full["alsoSeen"] for s in r["sources"]))
        self.assert_no_false_change(out)
        ostrova_id = next(r["id"] for r in day1_full["top"] + day1_full["alsoSeen"] if r["protocol"].startswith("Ostrova"))
        for kind, (full, _public, _text) in out.items():
            with self.subTest(history=kind):
                zentrix = next(r for r in full["top"] + full["alsoSeen"] if r["protocol"] == "Zentrix")
                self.assertNotEqual(zentrix["id"], ostrova_id)
                self.assertFalse(any(s.get("carried") for s in zentrix["sources"]))

    def test_the_rules_one_by_one(self):
        self.assertTrue(cluster.date_only_ref("coindesk@2026-11-25T00:00:00Z"))
        self.assertFalse(cluster.date_only_ref("coindesk@2026-11-25T10:00:00Z"))
        self.assertFalse(cluster.date_only_ref("defillama-hacks@2026-11-25$3000000"))
        self.assertEqual(cluster.duplicate_refs(["a@1", "b@2", "a@1", None, None]), {"a@1"})
        prev = {"radarDate": R1, "top": True, "id": "2026-11-25-ostrova-pool", "protocol": "Ostrova Pool",
                "aliases": cluster.aliases_for("Ostrova Pool"), "lane": "crypto", "type": "exploit",
                "dateUtc": D1, "firstSeenUtc": D1, "refs": {"coindesk@2026-11-25T10:00:00Z"}, "losses": set()}
        today = {"protocol": "Zentrix", "lane": "crypto", "type": "exploit", "dateUtc": D1,
                 "sources": [{"id": "coindesk", "ref": "coindesk@2026-11-25T10:00:00Z"}], "reportedLosses": []}
        hist = {"incidents": [prev]}
        # both sides named and the names differ: a shared ref never joins them
        self.assertIsNone(history.match_previous(today, hist))
        # a withheld previous name (public copy): the shared ref matches, unless it is ambiguous
        unnamed = dict(prev, protocol=None, aliases=set())
        self.assertIs(history.match_previous(today, {"incidents": [unnamed]}), unnamed)
        self.assertIsNone(history.match_previous(today, {"incidents": [unnamed],
                                                         "ambiguousRefs": {"coindesk@2026-11-25T10:00:00Z"}}))
        midnight = dict(today, sources=[{"id": "coindesk", "ref": "coindesk@2026-11-25T00:00:00Z"}])
        self.assertIsNone(history.match_previous(midnight, {"incidents": [dict(unnamed, refs={
            "coindesk@2026-11-25T00:00:00Z"})]}))
        # "Unknown subject" is no name: two such incidents never match by it
        self.assertEqual(history.match_previous(dict(today, protocol="Unknown subject", sources=[]),
                                                {"incidents": [dict(prev, protocol="Unknown subject",
                                                                    aliases=set())]}), None)

    def test_an_ambiguous_ref_never_compares_a_figure(self):
        ref = "coindesk@2026-11-25T10:00:00Z"
        prev = {"status": "developing", "type": "exploit", "losses": set(),
                "lossKeys": [("coindesk", frozenset({ref}), 3000000)]}
        today = {"status": "developing", "type": "exploit",
                 "reportedLosses": [{"by": "coindesk", "ref": ref, "amountUsd": 2000000}]}
        self.assertEqual(history.corrections(today, prev), ["coindesk now states 2,000,000 USD (previously 3,000,000 USD)"])
        # ambiguous: no "now states" line; a figure nobody stated before is only "new"
        self.assertEqual(history.corrections(today, prev, {ref}), ["new figure from coindesk: 2,000,000 USD"])
        self.assertEqual(history.corrections(dict(today, reportedLosses=[dict(today["reportedLosses"][0],
                                                                              amountUsd=3000000)]), prev, {ref}), [])


class NotInThePublicHistory(Radar):
    """Minor (verify3:day-two): a public history that left person rows out never lets a row be called new."""

    def test_the_security_lane(self):
        self.run_radar(R1, name="d1", records=[rec("Hollin", "Hollin lost funds.", ids=False, target="Wallet")])
        public_dir, full_dir = os.path.join(self.tmp, "d1", "public"), os.path.join(self.tmp, "d1", "full")
        make_live(public_dir, full_dir)
        with open(os.path.join(public_dir, f"{R1}.json"), encoding="utf-8") as fh:
            self.assertEqual(json.load(fh)["counts"]["publicOmitted"]["personRecord"], 1)
        feeds = {"coindesk": [item("Zentrix exploited for $3 million", CD + "zentrix-3m", "Zentrix lost $3 million.",
                                   day="2026-11-26")]}
        on_pub, _p, _ = self.run_radar(R2, feeds=feeds, history_dirs=[public_dir], name="pub")
        on_full, _p, _ = self.run_radar(R2, feeds=feeds, history_dirs=[full_dir], name="full")
        zp = next(r for r in on_pub["top"] + on_pub["alsoSeen"] if r["protocol"] == "Zentrix")
        zf = next(r for r in on_full["top"] + on_full["alsoSeen"] if r["protocol"] == "Zentrix")
        self.assertTrue(zp["score"]["factors"]["novelty"]["reason"].startswith(score.NOT_IN_PUBLIC_HISTORY))
        self.assertLessEqual(zp["score"]["factors"]["novelty"]["value"], score.NOT_IN_PUBLIC_HISTORY_CAP)
        self.assertEqual(zf["score"]["factors"]["novelty"]["value"], 1.0)
        self.assertLess(zp["score"]["total"], zf["score"]["total"])

    def test_the_news_lane_score(self):
        story = {"category": "launch", "stage": "live", "categoryLabel": "Launch", "_levels": set(), "actorsKnown": False,
                 "actors": [], "reach": {"value": 0.5, "reason": "x"}, "_newOutlets": True}
        fresh = general.score(story, [], {}, None, None, set())
        omits = general.score(story, [], {}, None, None, set(), history_omits=True)
        self.assertEqual(fresh["factors"]["novelty"]["reason"], "new story")
        self.assertEqual(omits["factors"]["novelty"]["reason"], general.NOT_IN_PUBLIC_HISTORY)
        self.assertNotIn("new story", json.dumps(omits))
        self.assertLess(omits["total"], fresh["total"])

    def test_the_count_reads_only_rows_from_public_copies(self):
        pub = {"schema": publish.PUBLIC_SCHEMA, "counts": {"publicOmitted": {"personRisk": 1, "personRecord": 2,
                                                                             "personHeld": 9}}}
        self.assertEqual(history.omitted_person_rows(pub), 3)
        self.assertEqual(history.omitted_person_rows(dict(pub, schema="zoora-security/radar@1")), 0)
        self.assertEqual(history.omitted_person_rows(dict(pub, counts={"publicOmitted": {"personHeld": 4}})), 0)


if __name__ == "__main__":
    import unittest
    unittest.main()
