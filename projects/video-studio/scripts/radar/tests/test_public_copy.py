"""The public radar copy (public-copy spec sections 2, 4 and 8): what the automated path commits carries no source text.

  (a) every string of the public file is from a closed vocabulary or of a strict structural form, and a planted key,
      string or link hash fails the validator;
  (b) a person's name planted in every text field a source can carry never reaches the public JSON;
  (c) every field of a full file is classified (published or dropped), the readers read only published fields, and an
      unclassified new field is never copied;
  (d) a fresh clone with public history only: day two still matches, carries and corrects, saying less, never more;
  (e) the committed tree holds only public radar files (radar half).

Every name, outlet text and link here is made up (Zentrix, Quorrin Vexley, qvexley, Brindlemoor, Sampleland ...). The
allowlist is a made-up one (fixtures/public/allowlist.json), patched in for vetting; the news gate's real file is only
read by the tests that run the real offline fixtures.
"""

import contextlib
import copy
import datetime as dt
import io
import glob
import json
import os
import re
import shutil
import tempfile
import unittest
import urllib.parse
from unittest import mock

from radarlib import SCHEMA, classify, cluster, general, history, pipeline, publish, score, vet

from .helpers import FIXTURES, RADAR, SOURCES
from .test_regressions import rss, ts

PUBLIC_FIXTURES = os.path.join(FIXTURES, "public")
with open(os.path.join(PUBLIC_FIXTURES, "allowlist.json"), encoding="utf-8") as _fh:
    ALLOW = json.load(_fh)
with open(os.path.join(PUBLIC_FIXTURES, "planted.json"), encoding="utf-8") as _fh:
    PLANTED = json.load(_fh)
with open(SOURCES, encoding="utf-8") as _fh:
    REAL = json.load(_fh)
BYID = {s["id"]: s for s in REAL["sources"]}
NAMES = ("quorrin", "vexley", "qvexley")
PROJECT = os.path.dirname(os.path.dirname(RADAR))


def cli(argv):
    """radar.py's main, its printing kept out of the test output."""
    from radar import main
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        return main(argv)


def leaks(text):
    """Planted tokens in a text, in plain, lower-case and URL-encoded form (counts only)."""
    low = text.lower()
    return [n for n in NAMES if n in low or urllib.parse.quote(n) in low]


def made_up_allowlist(allowlist=None):
    return ALLOW if allowlist is None else allowlist


def pub(day, hour=10):
    d = dt.date.fromisoformat(day)
    return dt.datetime(d.year, d.month, d.day, hour, tzinfo=dt.timezone.utc).strftime("%a, %d %b %Y %H:%M:%S +0000")


def llama_record(r):
    return {"date": ts(r["day"]), "name": r["name"], "classification": "Protocol Logic", "technique": "Logic Error",
            "amount": r["amount"], "chain": ["Nimbuschain"], "bridgeHack": False, "targetType": r["target"],
            "source": r.get("source") or "", "returnedFunds": None, "description": r["description"],
            "defillamaId": "4242" if r.get("ids") else None, "parentProtocolId": None}


def slowmist_html(cases):
    items = "".join(
        f'<li><span class="time">{c["day"]}</span><h3><em>Hacked target: </em>{c["target"]}</h3>'
        f'<p><em>Description of the event: </em>{c["description"]}</p>'
        f'<p><span><em>Amount of loss: </em>{c["loss"]}</span><span><em>Attack method: </em>Private Key Leakage</span></p>'
        f'<p class="link-reference"><a href="{c["reference"]}">View Reference Sources</a></p></li>' for c in cases)
    return f'<html><body><div class="case-box"><div class="case-content"><ul>{items}</ul></div></div></body></html>'


class Radar(unittest.TestCase):
    """Runs the offline pipeline on made-up fixtures written to a temp dir, with the public copy."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="radar-public-")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        patcher = mock.patch.object(vet, "_allowlist", made_up_allowlist)
        patcher.start()
        self.addCleanup(patcher.stop)
        # the crypto news lane knows the made-up organisations, place and authority too (its own name book)
        general._name_book()
        book = mock.patch.dict(general._BOOK, {
            "zentrix": ("Zentrix", "org"), "harbrook exchange": ("Harbrook Exchange", "org"),
            "sampleland": ("Sampleland", "place"), "sampleland bureau": ("Sampleland Bureau", "authority"),
            "nimbuschain": ("Nimbuschain", "chain")})
        book.start()
        self.addCleanup(book.stop)
        rx = mock.patch.dict(general._KNOWN_RX, clear=True)   # the name regex is built from the book: rebuild it
        rx.start()
        self.addCleanup(rx.stop)

    def run_radar(self, run_date, records=None, slowmist=None, feeds=None, history_dirs=None, name="run", public=True):
        root = os.path.join(self.tmp, name)
        fixtures = os.path.join(root, "fixtures")
        os.makedirs(fixtures)
        sources = []
        if records is not None:
            with open(os.path.join(fixtures, "defillama-hacks.json"), "w", encoding="utf-8") as fh:
                json.dump([llama_record(r) for r in records], fh)
            sources.append(dict(BYID["defillama-hacks"]))
        if slowmist is not None:
            with open(os.path.join(fixtures, "slowmist.html"), "w", encoding="utf-8") as fh:
                fh.write(slowmist_html(slowmist))
            sources.append(dict(BYID["slowmist-hacked"], fixture="slowmist.html"))
        for sid, items in (feeds or {}).items():
            with open(os.path.join(fixtures, f"{sid}.xml"), "w", encoding="utf-8") as fh:
                fh.write(rss([{"title": i["title"], "url": i["url"], "pub": pub(i["day"], i.get("hour", 10)),
                               "desc": i.get("desc", "")} for i in items]))
            sources.append(dict(BYID[sid], fixture=f"{sid}.xml"))
        config = dict(REAL, sources=sources)
        sources_path = os.path.join(root, "sources.json")
        with open(sources_path, "w", encoding="utf-8") as fh:
            json.dump(config, fh)
        out, public_dir = os.path.join(root, "full"), os.path.join(root, "public")
        doc, json_path, _ = pipeline.run_collect(
            dt.date.fromisoformat(run_date), offline=True, out_dir=out, cache_dir=os.path.join(root, "cache"),
            sources_path=sources_path, fixtures_dir=fixtures, history_dir=history_dirs, log=lambda msg: None,
            public_dir=public_dir if public else None)
        self.config = config
        if not public:
            return doc, None, None
        public_path = os.path.join(public_dir, f"{run_date}.json")
        with open(public_path, encoding="utf-8") as fh:
            text = fh.read()
        return doc, json.loads(text), text


def all_strings(value):
    if isinstance(value, dict):
        for v in value.values():
            yield from all_strings(v)
    elif isinstance(value, list):
        for v in value:
            yield from all_strings(v)
    elif isinstance(value, str):
        yield value


def offline_fixture_day(tmp, public_dir=None):
    """The real offline fixtures of 2026-11-24 (real allowlist), with the public copy."""
    doc, _, _ = pipeline.run_collect(dt.date(2026, 11, 24), offline=True, out_dir=os.path.join(tmp, "full"),
                                     cache_dir=None, log=lambda msg: None, public_dir=public_dir)
    return doc


def synthetic_general_day(tmp):
    """The crypto news lane's synthetic outlets (fixtures/general/synthetic-sources.json)."""
    path = os.path.join(FIXTURES, "general", "synthetic-sources.json")
    doc, _, _ = pipeline.run_collect(dt.date(2026, 11, 28), offline=True, out_dir=os.path.join(tmp, "gfull"),
                                     cache_dir=None, sources_path=path, log=lambda msg: None)
    with open(path, encoding="utf-8") as fh:
        return doc, json.load(fh)


# ---------------------------------------------------------------- (a)

_INDEPENDENT = [re.compile(p) for p in (
    r"^\d{4}-\d{2}-\d{2}$", r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$", r"^\d{4}-\d{2}-\d{2}\.json$",
    r"^\d{4}-\d{2}-\d{2}\.\d{1,4}$", r"^\d{1,4}(?:\.\d{1,4}){1,2}$",
    r"^(?:eip|bip):\d{1,6}$|^act:mica$", r"^[a-z]{2,12}:\d{1,9}$",
    r"^[a-z0-9][a-z0-9-]{1,40}@\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$", r"^[a-z0-9][a-z0-9-]{1,40}@\d{4}-\d{2}-\d{2}\$(\d{1,15}|na)$",
    r"^(?:\d{4}-\d{2}-\d{2}|undated)-w\d{8}-\d+(?:-\d+)?$", r"^listed-\d{4}-\d{2}-\d{2}-\d+(?:-\d+)?$",
    r"^g-\d{4}-\d{2}-\d{2}-(?:regulation|enforcement|launch|company)-w\d{8}-\d+(?:-\d+)?$",
)]


def _slug(text):
    return re.sub(r"[^a-z0-9]+", "-", " ".join(text.lower().split()).replace(".", "-")).strip("-")


def _own_named_ids(doc):
    """Named ids written apart from publish.py: an incident id that is <date|undated>-<slug of its own row's published
    subject>, a story id that is g-<date>-<slug of its own published actors (two at most)>-<category>."""
    out = set()
    for g in ("top", "alsoSeen", "listedOnly"):
        for row in doc.get(g) or ():
            if row.get("subject") and re.fullmatch(rf"(?:\d{{4}}-\d{{2}}-\d{{2}}|undated)-{re.escape(_slug(row['subject']))}(?:-\d+)?",
                                                   row.get("id", "")):
                out.add(row["id"])
    for g in ("stories", "singles"):
        for row in (doc.get("general") or {}).get(g) or ():
            actors = row.get("actors") or []
            if actors:
                slug = _slug("-".join(_slug(a) for a in actors[:2]) + "-" + row.get("category", ""))
                if re.fullmatch(rf"g-\d{{4}}-\d{{2}}-\d{{2}}-{re.escape(slug)}(?:-\d+)?", row.get("id", "")):
                    out.add(row["id"])
    return out


def strings_with_place(doc):
    """(path pattern, the dict that holds the string, the string) for every string of a doc."""
    def walk(value, path, parent):
        if isinstance(value, dict):
            for k, v in value.items():
                yield from walk(v, f"{path}.{k}" if path else k, value)
        elif isinstance(value, list):
            for v in value:
                yield from walk(v, f"{path}[]", parent)
        elif isinstance(value, str):
            yield path, parent, value
    yield from walk(doc, "", None)


def independent_ok(s, sources_cfg, allowlist, path=None, row=None, ids=frozenset()):
    """Test (a)'s own check, written apart from publish.py and FIELD-AWARE: a vocabulary value, a strict structural
    pattern, an outlet id or name of sources.json, an allowlist entry (or a join of entries), or a named id that is the
    slug of its own row's published subject or actors (ids). Repair round 3 (P2): no record-shaped name passes, in any
    place (rule 2 is removed)."""
    if any(s in v for v in publish.VOCAB.values()):
        return True
    if any(p.match(s) for p in _INDEPENDENT):
        return True
    if s in {x["id"] for x in sources_cfg["sources"]} | {x["name"] for x in sources_cfg["sources"]}:
        return True
    entries = {e for k in ("organisations", "protocols", "securityFirms", "chains", "places", "agencies")
               for e in allowlist.get(k) or () if isinstance(e, str)}
    parts = re.split(r", | and ", s)
    return s in entries or all(p in entries for p in parts) or s in ids


def bad_strings(doc, sources_cfg, allowlist):
    ids = _own_named_ids(doc)
    return [p for p, row, s in strings_with_place(doc) if not independent_ok(s, sources_cfg, allowlist, p, row, ids)]


class EveryStringIsVocabularyOrStructure(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="radar-public-a-")
        cls.public_dir = os.path.join(cls.tmp, "public")
        cls.full = offline_fixture_day(cls.tmp, cls.public_dir)
        with open(os.path.join(cls.public_dir, "2026-11-24.json"), encoding="utf-8") as fh:
            cls.public = json.load(fh)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, True)

    def test_the_offline_day_validates(self):
        self.assertEqual(publish.validate_public(self.public, REAL), [])
        self.assertEqual(self.public["schema"], publish.PUBLIC_SCHEMA)
        self.assertTrue(self.public["top"], "the fixture day has incidents")
        self.assertTrue(self.public["general"]["stories"], "the fixture day has crypto news stories")

    def test_every_string_independently(self):
        real = vet._allowlist(None)
        bad = bad_strings(self.public, REAL, real)
        self.assertEqual(bad, [], "string(s) that are neither vocabulary nor structure in their place")
        self.assertEqual(publish.string_problems(self.public, REAL), [])

    def test_a_record_shaped_name_never_passes(self):
        # finding (round 1): the independent check accepted any record-shaped name or any named id at any path;
        # repair round 3 (P2): not even as its own row's subject with basis "record"
        real = vet._allowlist(None)
        for mutate in (lambda d: d["top"][0]["sources"][0].update(publisher="Vexley"),
                       lambda d: d["top"][0].update(mechanismBy="Vexley"),
                       lambda d: d["laneTop"]["crypto"].append("2026-11-24-quorrin-vexley"),
                       lambda d: d["top"][0].update(subject="Vexley", subjectBasis="allowlist", subjectWithheld=False),
                       lambda d: d["top"][0].update(id="2026-11-24-quorrin-vexley"),
                       lambda d: d.update(radarVersion="1-quorrin-vexley"),
                       lambda d: d.update(parserVersion="9vexley")):
            doc = copy.deepcopy(self.public)
            mutate(doc)
            self.assertTrue(bad_strings(doc, REAL, real))
            self.assertTrue(publish.string_problems(doc, REAL))
        doc = copy.deepcopy(self.public)
        row = next(r for r in doc["top"] if publish.NEUTRAL_INCIDENT_RE.match(r["id"]))
        row.update(subject="Vexley", subjectBasis="record", subjectWithheld=False)
        self.assertEqual(bad_strings(doc, REAL, real), ["top[].subject", "top[].subjectBasis"])
        self.assertEqual(publish.string_problems(doc, REAL), ["top[].subject", "top[].subjectBasis"])
        self.assertTrue(publish.validate_public(doc, REAL))
        self.assertNotIn("record", publish.VOCAB["subjectBasis"])

    def test_versions_are_digits_and_dots(self):
        for bad in ("1-quorrin-vexley", "9vexley", "0.1a", "2026-11-29.1x"):
            self.assertTrue(self.planted(lambda d, b=bad: d.update(radarVersion=b)), bad)
            self.assertTrue(self.planted(lambda d, b=bad: d.update(parserVersion=b)), bad)
        for good in ("0.1", "1.2.3", "2026-11-29.1"):
            self.assertEqual(self.planted(lambda d, g=good: d.update(radarVersion=g, parserVersion=g)), [])

    def test_no_text_field_survives(self):
        keys = set()

        def walk(v):
            if isinstance(v, dict):
                keys.update(v)
                for x in v.values():
                    walk(x)
            elif isinstance(v, list):
                for x in v:
                    walk(x)
        walk(self.public)
        # ("held", "unclustered" and "ownerReview" are count names; "qualifier" is a figure's closed vocabulary)
        self.assertFalse(keys & {"title", "excerpt", "quote", "url", "urlRef", "urlWithheld", "notes", "protocol",
                                 "statusReason", "typeReason", "headline", "referenceUrl", "warnings", "rules",
                                 "seenRecordKeys", "facts", "subjectCanonical", "citeAs", "mechanismNote", "dateNote"})
        self.assertFalse({"unclustered", "ownerReview"} & set(self.public))
        self.assertNotIn("held", self.public["general"])
        text = json.dumps(self.public)
        self.assertNotIn("://", text)
        self.assertNotIn("[named person]", text)

    def planted(self, mutate):
        doc = copy.deepcopy(self.public)
        mutate(doc)
        return publish.validate_public(doc, REAL)

    def test_a_planted_key_fails(self):
        self.assertTrue(self.planted(lambda d: d.update(notes="x")))
        self.assertTrue(self.planted(lambda d: d["top"][0].update(title="Zentrix drained")))
        self.assertTrue(self.planted(lambda d: d["top"][0]["sources"][0].update(url="https://example.com/")))
        self.assertTrue(self.planted(lambda d: d["general"]["stories"][0].update(headline={"text": "x"})))
        self.assertTrue(self.planted(lambda d: d["counts"].update(newCount=1)))
        self.assertTrue(self.planted(lambda d: d["counts"]["publicOmitted"].update(somethingElse=1)))

    def test_a_planted_string_fails(self):
        self.assertTrue(self.planted(lambda d: d["top"][0].update(type="Quorrin Vexley")))
        self.assertTrue(self.planted(lambda d: d["top"][0]["sources"][0].update(publisher="Quorrin Vexley")))
        self.assertTrue(self.planted(lambda d: d["general"]["stories"][0].update(categoryLabel="Quorrin Vexley")))
        self.assertTrue(self.planted(lambda d: d["top"][0].update(subject="Quorrin Vexley", subjectBasis="allowlist",
                                                                 subjectWithheld=False)))
        # a publisher name that is real but belongs to another outlet
        self.assertTrue(self.planted(lambda d: d["sources"][0].update(name=REAL["sources"][-1]["name"])))

    def test_a_planted_link_hash_fails(self):
        self.assertTrue(self.planted(lambda d: d["top"][0]["sources"][0].update(ref="u:0123456789abcdef")))
        self.assertTrue(self.planted(lambda d: d["seenRecordRefs"].append("u:0123456789abcdef")))
        self.assertTrue(self.planted(lambda d: d["laneTop"]["crypto"].append("ref-2026-11-24-u1")))

    def test_an_id_that_spells_an_unpublished_subject_fails(self):
        def rename(d):
            d["top"][0]["id"] = "2026-11-24-quorrin-vexley"
            d["top"][0].pop("subject", None)
            d["top"][0].pop("subjectBasis", None)
            d["top"][0]["subjectWithheld"] = True
        self.assertTrue(self.planted(rename))

    def test_write_public_writes_nothing_on_a_failure(self):
        bad = dict(self.public, notes="x")
        out = os.path.join(self.tmp, "refused")
        with mock.patch.object(publish, "public_doc", return_value=bad):
            with self.assertRaises(publish.PublishError) as caught:
                publish.write_public(self.full, out, REAL)
        self.assertFalse(os.path.exists(os.path.join(out, "2026-11-24.json")))
        self.assertNotIn("x\"", str(caught.exception))   # paths only
        self.assertIn("notes", str(caught.exception))

    def test_the_cli_check(self):
        self.assertEqual(cli(["publish", "--date", "2026-11-24", "--public-dir", self.public_dir, "--check"]), 0)
        bad_dir = os.path.join(self.tmp, "bad")
        os.makedirs(bad_dir)
        with open(os.path.join(bad_dir, "2026-11-24.json"), "w", encoding="utf-8") as fh:
            json.dump(dict(self.public, notes="Quorrin Vexley"), fh)
        self.assertEqual(cli(["publish", "--date", "2026-11-24", "--public-dir", bad_dir, "--check"]), 1)
        full_dir = os.path.join(self.tmp, "fullcheck")
        os.makedirs(full_dir)
        with open(os.path.join(full_dir, "2026-11-24.json"), "w", encoding="utf-8") as fh:
            json.dump(self.full, fh)
        self.assertEqual(cli(["publish", "--date", "2026-11-24", "--public-dir", full_dir, "--check"]), 1)
        # the publish subcommand re-projects a full file, and never into its own directory
        out = os.path.join(self.tmp, "republished")
        self.assertEqual(cli(["publish", "--date", "2026-11-24", "--full-dir", full_dir, "--public-dir", out]), 0)
        self.assertEqual(cli(["publish", "--date", "2026-11-24", "--public-dir", out, "--check"]), 0)
        self.assertEqual(cli(["publish", "--date", "2026-11-24", "--full-dir", full_dir, "--public-dir", full_dir]), 2)


# ---------------------------------------------------------------- (b)

class PlantedNamesNeverReachThePublicFile(Radar):
    def run_planted(self):
        p = PLANTED
        return self.run_radar(p["runDate"], records=p["defillama"], slowmist=p["slowmist"], feeds=p["feeds"])

    def test_no_planted_name_in_the_public_json(self):
        full, public, text = self.run_planted()
        self.assertEqual(leaks(text), [], "a planted name reached the public file")
        self.assertEqual(publish.validate_public(public, self.config), [])
        self.assertNotIn("example-blog", text)
        self.assertNotIn("x.com", text)
        self.assertNotIn("medium.com", text)
        # the planted day did produce rows (the test is not vacuous)
        self.assertGreater(len(public["top"]) + len(public["alsoSeen"]) + len(public["listedOnly"]), 0)
        # the full file is the local one: it may hold what the public one never does (here: the planted wording)
        self.assertTrue(leaks(json.dumps(full)), "the planted day put no name in the full file at all")

    def test_only_vetted_strings_are_named(self):
        _full, public, _ = self.run_planted()
        for inc in public["top"] + public["alsoSeen"] + public["listedOnly"]:
            if "subject" in inc:
                self.assertIn(inc["subject"], ("Zentrix",), "only the allowlisted name is published")
                self.assertEqual(inc["subjectBasis"], vet.BASIS)
            else:
                self.assertTrue(publish.NEUTRAL_INCIDENT_RE.match(inc["id"]) or publish.NEUTRAL_LISTED_RE.match(inc["id"]))

    def test_record_names_that_only_look_like_organisations_are_withheld(self):
        for n, (name, target, ids) in enumerate((("Zentrix (Quorrin Vexley)", "DeFi Protocol", True),
                                  ("Zentrix [Quorrin Vexley]", "DeFi Protocol", True),
                                  ("Quorrin Vexley Capital", "DeFi Protocol", True),
                                  ("Quorrin Pool", "DeFi Protocol", False),
                                  ("Quorrin Pool", "Wallet", True))):
            with self.subTest(name=name, target=target, ids=ids):
                record = {"day": "2026-11-25", "name": name, "amount": 500000, "target": target, "ids": ids,
                          "description": f"{name} was exploited.", "source": ""}
                news = {"coindesk": [{"title": f"{name} exploited for $500,000",
                                      "url": "https://www.coindesk.com/tech/2026/11/25/exploit", "day": "2026-11-25"}]}
                _f, public, text = self.run_radar("2026-11-26", records=[record], feeds=news, name=f"record-{n}")
                self.assertEqual(leaks(text), [])
                rows = public["top"] + public["alsoSeen"] + public["listedOnly"]
                # the record is a row with a withheld subject, or a person's row held for the owner (only counted)
                self.assertTrue(rows or sum(public["counts"]["publicOmitted"].values()), "the record made no row")
                for inc in rows:
                    self.assertNotIn("subject", inc)
                    self.assertTrue(publish.NEUTRAL_INCIDENT_RE.match(inc["id"]) or publish.NEUTRAL_LISTED_RE.match(inc["id"]))

    def test_slowmist_records_vet_by_the_allowlist_only(self):
        for target in ("Quorrin Pool", "Qvexley"):
            with self.subTest(target=target):
                case = {"day": "2026-11-25", "target": target, "description": f"{target} was drained.",
                        "loss": "$300,000", "reference": "https://hacked.slowmist.io/"}
                _f, public, text = self.run_radar("2026-11-26", slowmist=[case], name=target.replace(" ", "-"))
                self.assertEqual(leaks(text), [])
                rows = public["top"] + public["alsoSeen"] + public["listedOnly"]
                self.assertTrue(all("subject" not in r for r in rows))

    def test_the_former_residual_a_listed_protocol_record_never_vets(self):
        # repair round 3 (P2): rule 2 is removed. The record that used to vet by its own name (a DefiLlama "DeFi
        # Protocol" record with a protocol id, "<word> <org word>", no person signal) never does: neutral id, no name.
        record = {"day": "2026-11-25", "name": "Quorrin Pool", "amount": 500000, "target": "DeFi Protocol", "ids": True,
                  "description": "The lending pool was exploited through a logic error.", "source": ""}
        news = {"coindesk": [{"title": "Quorrin Pool exploited for $500,000",
                              "url": "https://www.coindesk.com/tech/2026/11/25/pool-exploit", "day": "2026-11-25"}]}
        full, public, text = self.run_radar("2026-11-26", records=[record], feeds=news)
        rows = public["top"] + public["alsoSeen"] + public["listedOnly"]
        self.assertTrue(rows, "the record made a row")
        self.assertEqual([i for i in rows if "subject" in i], [])
        self.assertTrue(all(publish.NEUTRAL_INCIDENT_RE.match(i["id"]) or publish.NEUTRAL_LISTED_RE.match(i["id"])
                            for i in rows))
        self.assertEqual(leaks(text), [])
        self.assertNotIn("quorrin", text.lower())
        self.assertTrue(all(i.get("subjectBasis") != "record" for i in full["top"] + full["alsoSeen"]))

    def test_a_record_named_after_a_never_vet_entry_is_withheld(self):
        # finding (round 1): rule 2 must honour blocked/officials/show/terms/ambiguousNames like rule 1 does
        for n, name in enumerate(("qvexley", "Qvexley Finance", "Hashwork")):
            with self.subTest(name=name):
                record = {"day": "2026-11-25", "name": name, "amount": 500000, "target": "DeFi Protocol", "ids": True,
                          "description": "The protocol was drained through a logic error.", "source": ""}
                _f, public, text = self.run_radar("2026-11-26", records=[record], name=f"never-{n}")
                rows = public["top"] + public["alsoSeen"] + public["listedOnly"]
                # a withheld row, or (a lowercase handle-shaped record name, repair round 3) a person row, omitted
                self.assertTrue(rows or public["counts"]["publicOmitted"]["personRecord"], "the record made no row")
                for inc in rows:
                    self.assertNotIn("subject", inc)
                    self.assertTrue(publish.NEUTRAL_INCIDENT_RE.match(inc["id"]) or publish.NEUTRAL_LISTED_RE.match(inc["id"]))
                self.assertNotIn(name.lower().split()[0], text.lower())
                # and the validator refuses it as a published record subject
                self.assertFalse(vet.subject_ok(name, "record", ALLOW))

    def test_a_person_link_host_never_reaches_the_public_copy(self):
        self.assertEqual(publish.registered_public_url(BYID["cointelegraph"]), "https://cointelegraph.com/")
        self.assertEqual(publish.registered_public_url(BYID["defillama-hacks"]), "https://defillama.com/hacks")
        for source in REAL["sources"]:
            url = publish.registered_public_url(source)
            self.assertTrue(url and url.startswith("https://") and url.endswith(("/", "/hacks")), source["id"])

    def unmarked(self):
        """The planted day with its records' redaction marks taken out of their stored text. Every planted record names
        a person in its description, so since repair round 4 each of their rows is omitted (vet.person_row_member); the
        tests below need published rows to mark, so they start from this copy and its own public projection."""
        full, _, _ = self.run_planted()
        doc = copy.deepcopy(full)
        for row in doc["top"] + doc["alsoSeen"]:
            row.pop("publicOmit", None)
            for s in row.get("sources") or ():
                for k in ("excerpt", "lead", "qualifier"):
                    if isinstance(s.get(k), str):
                        s[k] = s[k].replace("[named person]", "a user")
        return doc, publish.public_doc(copy.deepcopy(doc), self.config)

    def test_rows_about_a_person_are_omitted_and_counted(self):
        full, public = self.unmarked()
        doc = copy.deepcopy(full)
        published = {i["id"] for i in public["top"] + public["alsoSeen"]}
        rows = [r for r in doc["top"] + doc["alsoSeen"] if r["id"] in published]
        self.assertGreaterEqual(len(rows), 2, "the planted day has two published incidents to mark")
        rows[0]["personRisk"] = True
        risk_id = rows[0]["id"]
        rows[1]["sources"].append({"id": "slowmist-hacked", "kind": "structured", "tracker": True, "tier": "A",
                                   "title": "SlowMist Hacked: [named person] (2026-11-25)", "eventDate": "2026-11-25"})
        record_id = rows[1]["id"]
        doc["laneTop"]["crypto"] = [risk_id, record_id] + doc["laneTop"]["crypto"]
        doc["corrections"] = [{"incidentId": risk_id, "protocol": "Quorrin Vexley", "previousRadarDate": "2026-11-25",
                               "changes": ["status developing -> confirmed"]}]
        doc["ownerReview"] = [{"held": "person-subject", "reason": "Quorrin Vexley", "sourceId": "coindesk"},
                              {"held": "sensitive", "reason": "x", "sourceId": "coindesk"}]
        story = {"id": "g-2026-11-25-regulation-w20261126-99", "lane": "general", "category": "regulation",
                 "personRisk": True, "actors": ["Quorrin Vexley"], "title": "Quorrin Vexley sues", "sources": []}
        doc.setdefault("general", {"schema": "zoora-security/radar-general@1", "lane": "general"})
        doc["general"]["stories"] = list(doc["general"].get("stories") or []) + [story]
        doc["general"]["held"] = [{"id": "g-2026-11-25-held-1", "reason": "person-subject"}]
        out = publish.public_doc(doc, self.config)
        self.assertEqual(publish.validate_public(out, self.config), [])
        ids = {i["id"] for i in out["top"] + out["alsoSeen"]}
        self.assertNotIn(risk_id, ids)
        self.assertNotIn(record_id, ids)
        self.assertNotIn(risk_id, out["laneTop"]["crypto"])
        self.assertEqual(out["corrections"], [])
        self.assertNotIn(story["id"], {s["id"] for s in out["general"]["stories"]})
        omitted = out["counts"]["publicOmitted"]
        before = public["counts"]["publicOmitted"]
        self.assertEqual(omitted["personRisk"], before["personRisk"] + 2)        # the incident and the story
        self.assertEqual(omitted["personRecord"], before["personRecord"] + 1)
        self.assertEqual(omitted["personHeld"], 2)        # the owner-review row and the held story (both replaced)
        self.assertEqual(out["counts"]["ownerReviewByHeld"], {"person-subject": 1, "sensitive": 1})
        self.assertEqual(leaks(json.dumps(out)), [])

    def joined_person_record(self, name="joined"):
        record = [{"day": "2026-11-25", "name": "Zentrix", "amount": 2400000, "target": "CEX", "ids": True,
                   "description": "Zentrix lost $2.4 million after a hot wallet private key was compromised.", "source": ""}]
        case = [{"day": "2026-11-25", "target": "Quorrin Vexley (@qvexley)",
                 "description": "Quorrin Vexley (@qvexley) had his Zentrix account compromised; the attacker drained $50,000.",
                 "loss": "$50,000", "reference": "https://x.com/qvexley/status/1"}]
        return self.run_radar("2026-11-26", records=record, slowmist=case, name=name)

    def test_a_person_record_joined_to_an_organisation_incident_is_omitted(self):
        full, public, text = self.joined_person_record()
        joined = [i for i in full["top"] + full["alsoSeen"]
                  if any(s.get("textWithheld") == "person-subject record" for s in i["sources"])]
        self.assertEqual(len(joined), 1, "the person's record joined the organisation's incident")
        self.assertNotIn(joined[0]["id"], {i["id"] for i in public["top"] + public["alsoSeen"]})
        self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 1)
        self.assertEqual(leaks(text), [])
        # each layer alone omits it: the pipeline's own marking, and the stored row (a re-projection by `publish`)
        with mock.patch.object(publish, "_person_record_row", return_value=False):
            _f, public2, _ = self.joined_person_record("joined-marking-only")
        self.assertEqual(public2["counts"]["publicOmitted"]["personRecord"], 1)
        self.assertEqual(public2["top"] + public2["alsoSeen"], [])
        again = publish.public_doc(full, self.config)
        self.assertEqual(again["counts"]["publicOmitted"]["personRecord"], 1)

    def test_day_two_on_public_history_does_not_resurface_a_person_record_incident(self):
        # review round 1: a person's record is not in the public seenRecordRefs, so on public history it looked newly
        # surfaced and made an old organisation incident "fresh" again. Records dated before the fresh window: on full
        # history neither record is new on day two, and on public history it must be the same.
        record = [{"day": "2026-11-22", "name": "Zentrix", "amount": 2400000, "target": "CEX", "ids": True,
                   "description": "Zentrix lost $2.4 million after a hot wallet private key was compromised.", "source": ""}]
        case = [{"day": "2026-11-22", "target": "Quorrin Vexley (@qvexley)",
                 "description": "Quorrin Vexley (@qvexley) had his Zentrix account compromised; the attacker drained $50,000.",
                 "loss": "$50,000", "reference": "https://x.com/qvexley/status/1"}]
        self.run_radar("2026-11-26", records=record, slowmist=case, name="p-day1")
        full_dir, public_dir = os.path.join(self.tmp, "p-day1", "full"), os.path.join(self.tmp, "p-day1", "public")
        for d in (full_dir, public_dir):   # live history (the offline run writes offline mode)
            path = os.path.join(d, "2026-11-26.json")
            with open(path, encoding="utf-8") as fh:
                doc = json.load(fh)
            doc["mode"], doc["historyEligible"] = "live", True
            with open(path, "w", encoding="utf-8") as fh:
                json.dump(doc, fh)
        on_full, _p, _ = self.run_radar("2026-11-27", records=record, slowmist=case, history_dirs=[full_dir], name="p-full")
        on_pub, _p, _ = self.run_radar("2026-11-27", records=record, slowmist=case, history_dirs=[public_dir], name="p-pub")
        self.assertTrue(on_pub["history"]["files"], "day two read the public copy")
        self.assertEqual(on_full["top"] + on_full["alsoSeen"], [], "on full history nothing is newly surfaced")
        self.assertEqual(on_pub["top"] + on_pub["alsoSeen"], [], "on public history the person's record surfaces nothing")
        self.assertEqual(on_pub["laneTop"], on_full["laneTop"])

    def test_omitted_rows_are_numbered_after_published_ones(self):
        # review round 1: the neutral counter has no gap where an omitted row (about a person) ranks
        rows = [{"id": "?w-1", "dateUtc": "2026-11-24"}, {"id": "?w-2", "dateUtc": "2026-11-27", "personRisk": True},
                {"id": "?w-3", "dateUtc": "2026-11-27"}]
        pipeline.number_withheld(rows, (), dt.date(2026, 11, 28), omitted=lambda r: bool(r.get("personRisk")))
        self.assertEqual([r["id"] for r in rows],
                         ["2026-11-24-w20261128-1", "2026-11-27-w20261128-3", "2026-11-27-w20261128-2"])

    def test_a_listed_lead_about_a_person_is_omitted(self):
        feeds = {"aiid": [{"title": "Deepfake of Quorrin Vexley used in crypto giveaway scam",
                           "url": "https://news.example.com/2026/11/25/deepfake", "day": "2026-11-25",
                           "desc": "A deepfake was used in a giveaway scam. (https://incidentdatabase.ai/cite/2000#9000)"}]}
        _f, public, _ = self.run_radar("2026-11-26", feeds=feeds, name="lead")
        self.assertEqual(len(public["listedOnly"]), 1, "the lead is listed (no words) when nothing marks a person")
        real = cluster.build_incident

        def person_risk(*args, **kwargs):
            return dict(real(*args, **kwargs), personRisk=True)
        with mock.patch.object(cluster, "build_incident", person_risk):
            full, public, text = self.run_radar("2026-11-26", feeds=feeds, name="lead-person")
        self.assertEqual(len(full["listedOnly"]), 1)
        self.assertEqual(public["listedOnly"], [])
        self.assertEqual(public["counts"]["publicOmitted"]["personRisk"], 1)
        self.assertEqual(leaks(text), [])

    def test_story_actors_are_published_only_when_every_actor_vets(self):
        full, _public, _ = self.run_planted()
        base = {"lane": "general", "category": "launch", "categoryLabel": general.CATEGORY_LABEL["launch"],
                "stage": "live", "stageLabel": general.STAGE_LABEL["live"], "stageClass": "final", "status": "developing",
                "dateUtc": "2026-11-25", "firstRadarDate": "2026-11-26", "personRisk": False, "sources": [],
                "jurisdictions": ["Sampleland"], "keys": {"orgs": ["Zentrix"], "authorities": []},
                "figures": [{"amount": 5.0, "currency": "USD", "by": "coindesk", "tier": "B", "field": "title"}]}
        stories = [
            dict(base, id="g-2026-11-25-launch-w20261126-50", actors=["Zentrix", "Quorrin Vexley"], actorsVetted=False,
                 actorsCanonical=[]),
            dict(base, id="g-2026-11-25-zentrix-launch", actors=["zentrix"]),                  # legacy: rules 0 and 1
            dict(base, id="g-2026-11-25-quorrin-vexley-launch", actors=["Quorrin Vexley"]),   # legacy, not vetted
            # D6: only a story with a structured organisation record of its actor names it
            dict(base, id="g-2026-11-25-zentrix-launch-2", actors=["zentrix"], sources=[
                {"id": "defillama-hacks", "kind": "structured", "tracker": True, "recordCategory": "DeFi Protocol",
                 "title": "DefiLlama hacks: Zentrix (2026-11-25)", "ref": "defillama-hacks@2026-11-25$na"}]),
            dict(base, id="g-2026-11-25-zentrix-launch-3", actors=["Zentrix"], actorsVetted=True,   # a stored vetting
                 actorsCanonical=["Zentrix"]),                                                  # is never trusted
        ]
        doc = copy.deepcopy(full)
        doc["general"]["stories"] = stories
        doc["general"]["top"] = [s["id"] for s in stories]
        out = publish.public_doc(doc, self.config)
        self.assertEqual(publish.validate_public(out, self.config), [])
        got = out["general"]["stories"]
        self.assertEqual([s["actors"] for s in got], [[], [], [], ["Zentrix"], []])
        self.assertEqual([s["actorsWithheld"] for s in got], [True, True, True, False, True])
        self.assertNotIn("figures", got[0])
        self.assertNotIn("figures", got[1])
        self.assertTrue(publish.NEUTRAL_STORY_RE.match(got[1]["id"]), "allowlisted, but no record: neutral (D6)")
        self.assertEqual(got[3]["id"], "g-2026-11-25-zentrix-launch-2")
        self.assertEqual(got[3]["jurisdictions"], ["Sampleland"])
        self.assertEqual(got[3]["keys"]["orgs"], ["Zentrix"])
        self.assertTrue(publish.NEUTRAL_STORY_RE.match(got[2]["id"]))
        self.assertTrue(publish.NEUTRAL_STORY_RE.match(got[4]["id"]))
        self.assertEqual(out["general"]["top"], [s["id"] for s in got])
        self.assertEqual(leaks(json.dumps(out)), [])

    def test_the_pipeline_omits_a_person_record_row_it_marked(self):
        full, public = self.unmarked()
        some = (full["top"] + full["alsoSeen"])[0]["id"]
        out = publish.public_doc(full, self.config, omit_ids={some})
        self.assertNotIn(some, {i["id"] for i in out["top"] + out["alsoSeen"]})
        self.assertEqual(out["counts"]["publicOmitted"]["personRecord"],
                         public["counts"]["publicOmitted"]["personRecord"] + 1)


# ---------------------------------------------------------------- (c)

def full_paths(value, path="", out=None, maps=()):
    """Every key path of a full doc; the keys of a known map become "*"."""
    out = set() if out is None else out
    if isinstance(value, dict):
        star = f"{path}.*" if path else "*"
        as_map = star in maps
        for key, child in value.items():
            full_paths(child, star if as_map else (f"{path}.{key}" if path else key), out, maps)
    elif isinstance(value, list):
        for item in value:
            full_paths(item, f"{path}[]", out, maps)
    else:
        out.add(path)
    return out


def _pattern(p):
    return re.compile("^" + re.escape(p).replace(r"\*", r"[^.]+") + "$")


_CLASSIFIED = [_pattern(p) for p in list(publish.FIELDS) + list(publish.DROPPED)]
_MAPS = {p[:-2] + ".*" if p.endswith(".*") else p for p in list(publish.KEY_VOCAB) + list(publish.DROPPED)
         if p.endswith(".*")}


def classified(path):
    parts = path.split(".")
    prefixes = [".".join(parts[:n]) for n in range(1, len(parts) + 1)]
    return any(p.match(x) for p in _CLASSIFIED for x in prefixes) or path.endswith("[]") and classified(path[:-2])


class FieldTableAndReaderContract(Radar):
    def full_docs(self):
        docs = [offline_fixture_day(self.tmp)]
        docs.append(synthetic_general_day(self.tmp)[0])
        p = PLANTED
        docs.append(self.run_radar(p["runDate"], records=p["defillama"], slowmist=p["slowmist"], feeds=p["feeds"],
                                   public=False)[0])
        for name in ("2026-11-22.json", "2026-11-23.json"):
            with open(os.path.join(FIXTURES, "history", name), encoding="utf-8") as fh:
                docs.append(json.load(fh))
        return docs

    def test_every_full_field_is_published_or_dropped(self):
        unclassified = set()
        for doc in self.full_docs():
            for path in full_paths(doc, maps=_MAPS):
                if path and not classified(path):
                    unclassified.add(path)
        self.assertEqual(sorted(unclassified), [], "a radar field is in neither FIELDS nor DROPPED: classify it")

    def test_a_new_unclassified_field_fails_the_completeness_check(self):
        self.assertFalse(classified("top[].newField"))
        self.assertFalse(classified("general.stories[].sources[].newField"))
        self.assertTrue(classified("top[].sources[].title"))
        self.assertTrue(classified("general.counts.excluded.*"))

    def test_the_readers_read_published_fields_only(self):
        missing = [p for p in publish.PUBLIC_READS if p not in publish.FIELDS and f"{p}[]" not in publish.FIELDS
                   and p not in ("schema",)]
        self.assertEqual(missing, [])

    def test_an_unclassified_field_is_never_copied(self):
        full = copy.deepcopy(offline_fixture_day(self.tmp))
        planted = "Quorrin Vexley"
        full["newField"] = planted
        full["top"][0]["newField"] = planted
        full["top"][0]["sources"][0]["newField"] = planted
        full["general"]["stories"][0]["newField"] = planted
        full["general"]["stories"][0]["keys"]["newKey"] = [planted]
        out = publish.public_doc(full, REAL)
        text = json.dumps(out)
        self.assertNotIn("newField", text)
        self.assertNotIn("newKey", text)
        self.assertEqual(leaks(text), [])

    def test_the_vocabularies_are_the_code_constants(self):
        self.assertEqual(publish.VOCAB["type"], tuple(dict.fromkeys(classify.TYPES)))
        self.assertEqual(publish.VOCAB["vote"], cluster.VOTES)
        self.assertEqual(publish.VOCAB["lane"], cluster.LANES)
        self.assertEqual(publish.VOCAB["status"], cluster.STATUSES)
        self.assertEqual(publish.VOCAB["mechanismStatus"], cluster.MECHANISM_STATUSES)
        self.assertEqual(publish.VOCAB["evergreen"], classify.EVERGREEN)
        self.assertEqual(set(publish.VOCAB["stage"]), {s for c in general.CATEGORIES for s in general.STAGE_ORDER[c]})
        self.assertEqual(set(publish.VOCAB["missing"]) - {"other"}, set(score.MISSING) | set(general.SHORT_MISSING))
        self.assertEqual(publish.VOCAB["generalChangeKind"], general.CHANGE_KINDS)
        self.assertEqual(publish.VOCAB["changeKind"], history.CHANGE_KINDS)
        self.assertEqual(set(publish.VOCAB["scoreFactor"]), set(score.WEIGHTS))
        self.assertEqual(set(publish.VOCAB["generalFactor"]), set(general.WEIGHTS))
        # every feed status the fetcher can set (its status= literals)
        with open(os.path.join(RADAR, "radarlib", "fetch.py"), encoding="utf-8") as fh:
            fetch_src = fh.read()
        emitted = set(re.findall(r'status="([a-z-]+)"', fetch_src)) | set(re.findall(r'status = "([a-z-]+)"', fetch_src))
        emitted |= set(re.findall(r'"([a-z-]+)" if err\.kind', fetch_src))
        self.assertTrue(emitted)
        self.assertLessEqual(emitted, set(publish.FEED_STATUSES))

    def test_every_value_the_runs_emit_is_in_its_vocabulary(self):
        for doc in self.full_docs()[:3]:
            for inc in doc["top"] + doc["alsoSeen"]:
                self.assertIn(inc["type"], publish.VOCAB["type"])
                self.assertTrue(set(inc["shortReady"]["missing"]) <= set(publish.VOCAB["missing"]))
                for s in inc["sources"]:
                    self.assertIn(s.get("kind"), publish.ENTRY_KINDS)
                    self.assertIn(s.get("vote"), publish.VOCAB["vote"])
            for row in doc["sources"]:
                self.assertIn(row["status"], publish.FEED_STATUSES)
            for row in doc["unclustered"]:
                self.assertNotEqual(cluster.unclustered_code(row["reason"]), "other", "a new unclustered reason")
            for row in doc["ownerReview"]:
                self.assertIn(row["held"], cluster.HELD_CODES)
            self.assertLessEqual(set(doc["counts"]) - {"candidatesByLane"}, set(publish.COUNT_KEYS))
            block = doc.get("general") or {}
            self.assertLessEqual(set(block.get("counts") or {}) - {"byCategory", "heldByReason", "excluded"},
                                 set(publish.GENERAL_COUNT_KEYS))
            self.assertLessEqual(set((block.get("counts") or {}).get("excluded") or {}), set(publish.GENERAL_EXCLUDED))
            for story in block.get("stories") or ():
                self.assertIn(story["stageLabel"], publish.VOCAB["stageLabel"])
                self.assertIn(story["categoryLabel"], publish.VOCAB["categoryLabel"])
                for f in story.get("figures") or ():
                    self.assertIn(f["currency"], publish.CURRENCIES)

    def test_an_unknown_vocabulary_value_maps_to_other_or_is_dropped(self):
        full = copy.deepcopy(offline_fixture_day(self.tmp))
        # every top row (which rows are published depends on the allowlist in force: repair round 3 omits a row whose
        # unvetted subject a member speaks of as a person)
        for row in full["top"]:
            row["type"] = "brand-new-type"
            row["sources"][0]["vote"] = "brand-new-vote"
            row["shortReady"]["missing"] = ["a brand new reason"]
        full["sources"][0]["status"] = "brand-new-status"
        full["counts"]["candidatesByLane"]["quorrin"] = 1
        full["scoring"]["weights"]["newFactor"] = 3
        full["general"]["counts"]["excluded"]["a-new-reason"] = 2
        full["top"][0]["score"]["factors"]["newFactor"] = {"points": 1, "value": 1, "weight": 1}
        out = publish.public_doc(full, REAL)
        self.assertEqual(publish.validate_public(out, REAL), [])
        self.assertNotIn("quorrin", out["counts"]["candidatesByLane"])
        self.assertNotIn("newFactor", out["scoring"]["weights"])
        self.assertNotIn("newFactor", out["top"][0]["score"]["factors"])
        self.assertNotIn("a-new-reason", out["general"]["counts"]["excluded"])
        self.assertEqual(out["top"][0]["type"], "other")
        self.assertEqual(out["sources"][0]["status"], "other")
        self.assertNotIn("vote", out["top"][0]["sources"][0])
        self.assertEqual(out["top"][0]["shortReady"]["missing"], ["other"])


# ---------------------------------------------------------------- (d)

DAY1 = {
    "coindesk": [
        {"title": "Zentrix exploited for $2 million in bridge attack",
         "url": "https://www.coindesk.com/tech/2026/11/25/zentrix-exploited", "day": "2026-11-25", "hour": 9,
         "desc": "The DeFi protocol Zentrix was exploited for $2 million on Nov. 25, the team said."},
        {"title": "Harbrook Exchange launches crypto custody service in Sampleland",
         "url": "https://www.coindesk.com/business/2026/11/25/harbrook-custody", "day": "2026-11-25", "hour": 11,
         "desc": "Harbrook Exchange launches crypto custody service in Sampleland on Tuesday, the company said."}],
    "cointelegraph": [
        {"title": "Brindlemoor Finance drained of $5 million in oracle exploit",
         "url": "https://cointelegraph.com/news/brindlemoor-finance-oracle-exploit", "day": "2026-11-25", "hour": 8,
         "desc": "The lending protocol Brindlemoor Finance was exploited for $5 million on Nov. 25, the team said."}],
    "decrypt": [
        {"title": "Harbrook Exchange launches crypto custody service in Sampleland, filing shows",
         "url": "https://decrypt.co/2026/11/25/harbrook-custody", "day": "2026-11-25", "hour": 12,
         "desc": "Harbrook Exchange launches crypto custody service in Sampleland on Tuesday."},
        {"title": "Calloway Lend drained of $3 million in flash loan exploit",
         "url": "https://decrypt.co/2026/11/25/calloway-lend-flash-loan", "day": "2026-11-25", "hour": 7,
         "desc": "The lending protocol Calloway Lend lost $3 million to a flash loan attack on Nov. 25, the team said."}],
}
DAY2 = {
    "coindesk": DAY1["coindesk"] + [
        {"title": "Zentrix confirms $2 million bridge exploit, pauses deposits",
         "url": "https://www.coindesk.com/tech/2026/11/26/zentrix-confirms", "day": "2026-11-26", "hour": 9,
         "desc": "Zentrix confirmed the $2 million exploit of Nov. 25 and paused deposits, the team said."}],
    "cointelegraph": DAY1["cointelegraph"] + [
        {"title": "Harbrook Exchange launches crypto custody service in Sampleland for banks",
         "url": "https://cointelegraph.com/news/harbrook-custody", "day": "2026-11-26", "hour": 10,
         "desc": "Harbrook Exchange launched its crypto custody service in Sampleland on Tuesday, the company said."}],
    "theblock": [
        {"title": "Calloway Lend drained of $3.05 million in flash loan exploit, team says",
         "url": "https://www.theblock.co/post/calloway-lend-losses", "day": "2026-11-26", "hour": 8,
         "desc": "The lending protocol Calloway Lend lost $3.05 million to a flash loan exploit on Nov. 25, the team said."}],
}
STATUS_RANK = {"developing": 0, "confirmed": 1}
# decision D6: Zentrix is named through its own structured organisation record (a DefiLlama DeFi Protocol record)
ZENTRIX_RECORD = [{"day": "2026-11-25", "name": "Zentrix", "amount": 2000000, "target": "DeFi Protocol", "ids": True,
                   "description": "The protocol paused deposits after a bridge exploit.", "source": ""}]


class DayTwoWithPublicHistoryOnly(Radar):
    def day_one(self):
        full, _public, _ = self.run_radar("2026-11-25", feeds=DAY1, name="day1", records=ZENTRIX_RECORD)
        # an offline run is never history: day one plays a live day, as the scheduled run would
        live = dict(full, mode="live")
        full_dir = os.path.join(self.tmp, "hist-full")
        public_dir = os.path.join(self.tmp, "hist-public")
        os.makedirs(full_dir)
        with open(os.path.join(full_dir, "2026-11-25.json"), "w", encoding="utf-8") as fh:
            json.dump(live, fh)
        publish.write_public(live, public_dir, self.config)
        return live, full_dir, public_dir

    def test_day_two(self):
        day1, full_dir, public_dir = self.day_one()
        with_full, _, _ = self.run_radar("2026-11-26", feeds=DAY2, history_dirs=[full_dir], name="day2-full",
                                         records=ZENTRIX_RECORD)
        with_public, public2, text2 = self.run_radar("2026-11-26", feeds=DAY2, history_dirs=[public_dir],
                                                     name="day2-public", records=ZENTRIX_RECORD)
        self.assertEqual(with_public["history"]["files"], ["2026-11-25.json"])
        self.assertEqual(publish.validate_public(public2, self.config), [])
        by_subject = {i["protocol"]: i for i in day1["top"] + day1["alsoSeen"]}
        today = {i["protocol"]: i for i in with_public["top"] + with_public["alsoSeen"]}
        self.assertIn("Zentrix", by_subject, "day one has the vetted incident")
        # a vetted incident keeps its id through a shared ref
        self.assertEqual(today["Zentrix"]["id"], by_subject["Zentrix"]["id"])
        self.assertTrue(by_subject["Zentrix"]["subjectVetted"])
        # a withheld incident with a shared ref keeps its neutral id
        self.assertTrue(publish.NEUTRAL_INCIDENT_RE.match(by_subject["Brindlemoor Finance"]["id"]))
        self.assertEqual(today["Brindlemoor Finance"]["id"], by_subject["Brindlemoor Finance"]["id"])
        # a withheld incident with no shared ref: the same loss within 5% and a date within a day (fallback key)
        self.assertTrue(publish.NEUTRAL_INCIDENT_RE.match(by_subject["Calloway Lend"]["id"]))
        self.assertEqual(today["Calloway Lend"]["id"], by_subject["Calloway Lend"]["id"])
        # a story that shares an article is a follow-up with its first date
        stories1 = day1["general"]["stories"]
        stories2 = with_public["general"]["stories"]
        self.assertTrue(stories1, "day one has a crypto news story")
        followed = [s for s in stories2 if s["followUp"]]
        self.assertTrue(followed, "no story followed up from public history")
        self.assertTrue(all(s["firstRadarDate"] == "2026-11-25" for s in followed))
        self.assertTrue(all(s["id"] in {x["id"] for x in stories1} for s in followed))
        # D6 (accepted consequence): a news story has no structured organisation record, so no actor is public
        named = [s for s in public2["general"]["stories"] if s["actors"]]
        self.assertEqual(named, [])
        self.assertTrue(public2["general"]["stories"], "the stories themselves stay, by category")
        # public history never says more than full history
        full_corr = {(c["incidentId"], k) for c in with_full["corrections"] for k in publish._change_kinds(c["changes"])}
        pub_corr = {(c["incidentId"], k) for c in with_public["corrections"] for k in publish._change_kinds(c["changes"])}
        self.assertLessEqual(pub_corr, full_corr)
        full_status = {i["id"]: i["status"] for i in with_full["top"] + with_full["alsoSeen"]}
        for inc in with_public["top"] + with_public["alsoSeen"]:
            if inc["id"] in full_status:
                self.assertLessEqual(STATUS_RANK[inc["status"]], STATUS_RANK[full_status[inc["id"]]], inc["id"])
        self.assertEqual(leaks(text2), [])

    def test_a_fresh_clone_reads_public_files_without_crashing(self):
        _day1, _full_dir, public_dir = self.day_one()
        # a mixed history: one day public, one day full of an older format, a broken file and a foreign file
        mixed = os.path.join(self.tmp, "mixed")
        shutil.copytree(public_dir, mixed)
        shutil.copy(os.path.join(FIXTURES, "history", "2026-11-23.json"), os.path.join(mixed, "2026-11-23.json"))
        with open(os.path.join(mixed, "2026-11-24.json"), "w", encoding="utf-8") as fh:
            fh.write("{not json")
        full, public, _ = self.run_radar("2026-11-26", feeds=DAY2, history_dirs=[mixed], name="mixed")
        self.assertEqual(publish.validate_public(public, self.config), [])
        self.assertIn("2026-11-25.json", full["history"]["files"])

    def test_the_full_file_wins_over_the_public_one_for_a_date(self):
        _day1, full_dir, public_dir = self.day_one()
        docs = history.history_docs([public_dir, full_dir], dt.date(2026, 11, 26), days=3)
        self.assertEqual([d["schema"] for _, _, d in docs], [SCHEMA])
        docs = history.history_docs([public_dir], dt.date(2026, 11, 26), days=3)
        self.assertEqual([d["schema"] for _, _, d in docs], [publish.PUBLIC_SCHEMA])


# ---------------------------------------------------------------- CLI and guard

class CommandLine(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="radar-public-cli-")
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def test_collect_writes_both_files_and_keeps_its_defaults(self):
        out, pub_dir = os.path.join(self.tmp, "full"), os.path.join(self.tmp, "pub")
        self.assertEqual(cli(["collect", "--date", "2026-11-24", "--offline-fixtures", "--no-cache", "--out-dir", out,
                               "--public-dir", pub_dir, "--quiet"]), 0)
        self.assertTrue(os.path.exists(os.path.join(out, "2026-11-24.json")))
        self.assertTrue(os.path.exists(os.path.join(pub_dir, "2026-11-24.json")))
        # --no-public wins: nothing public is written
        out2, pub2 = os.path.join(self.tmp, "full2"), os.path.join(self.tmp, "pub2")
        self.assertEqual(cli(["collect", "--date", "2026-11-24", "--offline-fixtures", "--no-cache", "--out-dir", out2,
                               "--public-dir", pub2, "--no-public", "--quiet"]), 0)
        self.assertFalse(os.path.exists(pub2))
        # the cutover (spec 4.1, unit U3): a live run's full file goes to the gitignored cache, the public copy to content/
        self.assertEqual(pipeline.DEFAULT_OUT, os.path.join(PROJECT, ".cache", "radar", "full"))
        self.assertEqual(pipeline.DEFAULT_PUBLIC, os.path.join(PROJECT, "content", "zoora-security", "radar"))

    def test_an_out_dir_without_public_dir_never_writes_the_committed_directory(self):
        # repair round 2: a replay with its own --out-dir puts its public copy under <out-dir>/public
        out = os.path.join(self.tmp, "replay")
        with mock.patch.object(pipeline, "run_collect", side_effect=ValueError("stop")) as spy:
            cli(["collect", "--date", "2026-11-24", "--no-network", "--no-cache", "--out-dir", out, "--quiet"])
        self.assertEqual(spy.call_args.kwargs["public_dir"], os.path.join(out, "public"))
        with mock.patch.object(pipeline, "run_collect", side_effect=ValueError("stop")) as spy:
            cli(["collect", "--date", "2026-11-24", "--no-network", "--no-cache", "--quiet"])
        self.assertEqual(spy.call_args.kwargs["public_dir"], pipeline.DEFAULT_PUBLIC)

    def test_the_public_copy_never_goes_into_the_full_directory(self):
        out = os.path.join(self.tmp, "same")
        self.assertEqual(cli(["collect", "--date", "2026-11-24", "--offline-fixtures", "--no-cache", "--out-dir", out,
                               "--public-dir", out, "--quiet"]), 2)
        with open(os.path.join(out, "2026-11-24.json"), encoding="utf-8") as fh:
            self.assertEqual(json.load(fh)["schema"], SCHEMA)    # the full file, never overwritten by the public one

    def test_history_dir_is_repeatable(self):
        out = os.path.join(self.tmp, "full")
        with mock.patch.object(pipeline, "run_collect", wraps=pipeline.run_collect) as spy:
            cli(["collect", "--date", "2026-11-24", "--offline-fixtures", "--no-cache", "--out-dir", out, "--quiet",
                  "--history-dir", os.path.join(self.tmp, "a"), "--history-dir", os.path.join(self.tmp, "b")])
        self.assertEqual(spy.call_args.kwargs["history_dir"], [os.path.join(self.tmp, "a"), os.path.join(self.tmp, "b")])


# ---------------------------------------------------------------- (e) the committed tree (radar half)

def committed_tree_problems(radar_dir, sources_cfg):
    """Every public radar file under radar_dir (and weekly/) validates and none is a full file; no .md but README.md."""
    problems = []
    for path in sorted(glob.glob(os.path.join(radar_dir, "*.json")) + glob.glob(os.path.join(radar_dir, "weekly", "*.json"))):
        name = os.path.relpath(path, radar_dir)
        try:
            with open(path, encoding="utf-8") as fh:
                doc = json.load(fh)
        except (OSError, ValueError):
            problems.append(f"{name}: unreadable")
            continue
        if isinstance(doc, dict) and doc.get("schema") == SCHEMA:
            problems.append(f"{name}: a FULL radar file")
            continue
        problems.extend(f"{name}: {p}" for p in publish.validate_public(doc, sources_cfg))
        # repair round 3 (verify3:code): the independent every-string walk runs on the committed files too, not only
        # on the fixture day (publish.string_problems and this file's own bad_strings, with the real allowlist)
        problems.extend(f"{name}: string {p}" for p in publish.string_problems(doc, sources_cfg))
        problems.extend(f"{name}: independent {p}" for p in bad_strings(doc, sources_cfg, vet._allowlist(None)))
    for path in glob.glob(os.path.join(radar_dir, "*.md")) + glob.glob(os.path.join(radar_dir, "weekly", "*.md")):
        if os.path.basename(path) != "README.md":
            problems.append(f"{os.path.relpath(path, radar_dir)}: a readable radar file")
    return problems


class CommittedTree(unittest.TestCase):
    def test_the_check_tells_a_public_tree_from_a_full_one(self):
        tmp = tempfile.mkdtemp(prefix="radar-public-e-")
        self.addCleanup(shutil.rmtree, tmp, True)
        good = os.path.join(tmp, "good")
        offline_fixture_day(tmp, good)
        with open(os.path.join(good, "README.md"), "w", encoding="utf-8") as fh:
            fh.write("about\n")
        self.assertEqual(committed_tree_problems(good, REAL), [])
        bad = os.path.join(tmp, "bad")
        shutil.copytree(good, bad)
        shutil.copy(os.path.join(tmp, "full", "2026-11-24.json"), os.path.join(bad, "2026-11-23.json"))
        shutil.copy(os.path.join(tmp, "full", "2026-11-24.md"), os.path.join(bad, "2026-11-24.md"))
        self.assertEqual(len(committed_tree_problems(bad, REAL)), 2)

    # Spec 8 (e): migrated by U4 (spec section 7); from now on this guards the committed tree.
    def test_the_committed_radar_files_are_public(self):
        radar_dir = os.path.join(PROJECT, "content", "zoora-security", "radar")
        self.assertTrue(glob.glob(os.path.join(radar_dir, "*.json")), "the committed public files are there")
        self.assertEqual(committed_tree_problems(radar_dir, REAL), [])

    def test_the_check_walks_every_string_of_a_committed_file(self):
        # repair round 3: a string that passes the field table's validator but is not vocabulary or structure (here a
        # planted name in a subject with a stale "record" basis) is caught by the walk on the committed tree
        tmp = tempfile.mkdtemp(prefix="radar-public-e2-")
        self.addCleanup(shutil.rmtree, tmp, True)
        radar_dir = os.path.join(PROJECT, "content", "zoora-security", "radar")
        for path in glob.glob(os.path.join(radar_dir, "*.json")):
            shutil.copy(path, tmp)
        self.assertEqual(committed_tree_problems(tmp, REAL), [])
        path = sorted(glob.glob(os.path.join(tmp, "*.json")))[-1]
        with open(path, encoding="utf-8") as fh:
            doc = json.load(fh)
        doc["sources"][0]["name"] = "Quorrin Vexley"
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(doc, fh)
        found = committed_tree_problems(tmp, REAL)
        self.assertTrue(any(": string " in p for p in found), found)
        self.assertTrue(any(": independent " in p for p in found), found)


if __name__ == "__main__":
    unittest.main()
