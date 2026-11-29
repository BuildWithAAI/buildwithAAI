"""Decision D10: a public radar copy is parsed STRICTLY by `publish --check` and by the history reader.

json.load keeps only the LAST value of a repeated key, so before D10 a public copy could hide a whole full file under
an earlier "top" and still pass `publish --check` (verify12). Each committed public copy is rewritten here with a
repeated key (top level, nested, written with a unicode escape, both values valid), text after the document, a
byte-order mark, NaN or Infinity, invalid UTF-8 and a lone surrogate: check_file refuses each with one line naming the
file and the rule (for a key: the key and its path) and never the hidden value. strictjson.loads equals json.loads on
every committed JSON file under content/ and on generated documents.

Every name here is made up (Tamsel Orvik, Brannoch).
"""

import datetime as dt
import json
import os
import random
import shutil
import subprocess
import sys
import tempfile
import unittest

from radarlib import history, publish, strictjson

PUBLIC = publish.DEFAULT_PUBLIC
DAYS = ("2026-11-24", "2026-11-28")
HIDDEN = "Tamsel Orvik of Brannoch lost his savings to this hack."
HIDDEN_FULL = {"schema": "zoora-security/radar@1",
               "top": [{"title": "Tamsel Orvik drained the bridge", "excerpt": "Brannoch article text",
                        "url": "https://example.com/x"}]}
RADAR_PY = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "radar.py")


def emit(doc, at=None, key_text=None, value_text=None, swap=None, raw=None):
    """JSON text of doc with an extra pair put FIRST in the object at path `at` (raw key and value text), or the value at
    path `swap` replaced by raw text."""
    def go(v, path):
        if swap is not None and path == swap:
            return raw
        if isinstance(v, list):
            return "[" + ", ".join(go(x, path + [i]) for i, x in enumerate(v)) + "]"
        if isinstance(v, dict):
            parts = [f"{json.dumps(k)}: {go(x, path + [k])}" for k, x in v.items()]
            if at is not None and path == at:
                parts.insert(0, f"{key_text}: {value_text}")
            return "{" + ", ".join(parts) + "}"
        return json.dumps(v)
    return go(doc, []) + "\n"


def first_nested(doc):
    def walk(v, path):
        if path and isinstance(v, dict) and v:
            return path
        items = enumerate(v) if isinstance(v, list) else v.items() if isinstance(v, dict) else ()
        for k, x in items:
            found = walk(x, path + [k])
            if found:
                return found
        return None
    return walk(doc, [])


def path_text(path):
    return "$" + "".join(f"[{p}]" if isinstance(p, int) else f".{p}" for p in path)


def variants(doc):
    nested = first_nested(doc)
    nk = next(iter(doc_at(doc, nested)))
    nv = nested + [nk]
    plain = json.dumps(doc, indent=2)
    before, after = emit(doc, swap=nv, raw='"@@"').split('"@@"')
    rep = 'repeated key "{0}" at {1} (a parser keeps only the last value)'
    return [
        ("repeated top-level key, earlier value hidden",
         emit(doc, at=[], key_text='"top"', value_text=json.dumps(HIDDEN_FULL)).encode(), rep.format("top", "$.top")),
        ("repeated nested key, earlier value hidden",
         emit(doc, at=nested, key_text=json.dumps(nk), value_text=json.dumps(HIDDEN)).encode(),
         rep.format(nk, path_text(nv))),
        ("repeated key written with a unicode escape",
         emit(doc, at=[], key_text='"to\\u0070"', value_text=json.dumps(HIDDEN_FULL)).encode(),
         rep.format("top", "$.top")),
        ("repeated key, both values valid",
         emit(doc, at=[], key_text='"top"', value_text=json.dumps(doc["top"])).encode(), rep.format("top", "$.top")),
        ("text after the document", (plain + "\n" + json.dumps({"note": HIDDEN}) + "\n").encode(),
         "text after the JSON document"),
        ("a byte-order mark", b"\xef\xbb\xbf" + plain.encode(), "a byte-order mark at the start"),
        ("NaN", emit(doc, swap=nv, raw="NaN").encode(), "NaN, Infinity or -Infinity"),
        ("Infinity", emit(doc, swap=nv, raw="Infinity").encode(), "NaN, Infinity or -Infinity"),
        ("-Infinity", emit(doc, swap=nv, raw="-Infinity").encode(), "NaN, Infinity or -Infinity"),
        ("a number too large to be finite", emit(doc, swap=nv, raw="1e400").encode(), "a number too large to be finite"),
        ("invalid UTF-8", before.encode() + b'"T\xff"' + after.encode(), "not valid UTF-8"),
        ("a lone surrogate", emit(doc, swap=nv, raw='"Tamsel \\ud800"').encode(), f"a lone surrogate at {path_text(nv)}"),
    ]


def doc_at(doc, path):
    for p in path:
        doc = doc[p]
    return doc


class PublishCheckIsStrict(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="radar-d10-")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def write(self, day, data):
        with open(os.path.join(self.tmp, f"{day}.json"), "wb") as fh:
            fh.write(data)

    def test_each_rule_refuses_each_committed_copy_in_one_line(self):
        for day in DAYS:
            with open(os.path.join(PUBLIC, f"{day}.json"), "rb") as fh:
                clean = fh.read()
            self.write(day, clean)
            self.assertEqual(publish.check_file(day, self.tmp), [], f"{day}: the committed copy passes")
            for name, data, rule in variants(json.loads(clean)):
                with self.subTest(day=day, variant=name):
                    self.write(day, data)
                    problems = publish.check_file(day, self.tmp)
                    path = os.path.join(self.tmp, f"{day}.json")
                    self.assertEqual(len(problems), 1, problems)
                    self.assertTrue(problems[0].startswith(f"not strict JSON (D10): {path}: {rule}"), problems[0])
                    self.assertNotIn("\n", problems[0])
                    for word in ("Tamsel", "Orvik", "Brannoch", "example.com"):
                        self.assertNotIn(word, problems[0])

    def test_the_command_refuses_on_its_own(self):
        """`radar.py publish --check` (what check-public runs for a radar file) exits 1 naming the rule only."""
        with open(os.path.join(PUBLIC, "2026-11-28.json"), "rb") as fh:
            doc = json.loads(fh.read())
        self.write("2026-11-28", emit(doc, at=[], key_text='"top"', value_text=json.dumps(HIDDEN_FULL)).encode())
        r = subprocess.run([sys.executable, "-I", RADAR_PY, "publish", "--date", "2026-11-28", "--public-dir", self.tmp,
                            "--check"], capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn('repeated key "top" at $.top', r.stderr)
        self.assertIn("public copy 2026-11-28: FAIL", r.stdout)
        for word in ("Tamsel", "Orvik", "Brannoch", "example.com"):
            self.assertNotIn(word, r.stdout + r.stderr)


class HistoryReadsAPublicCopyStrictly(unittest.TestCase):
    def test_a_copy_with_a_repeated_key_is_skipped(self):
        tmp = tempfile.mkdtemp(prefix="radar-d10-hist-")
        try:
            shutil.copy(os.path.join(PUBLIC, "2026-11-28.json"), tmp)
            run = dt.date(2026, 11, 29)
            self.assertEqual([name for _d, name, _doc in history.history_docs([tmp], run)], ["2026-11-28.json"])
            with open(os.path.join(tmp, "2026-11-28.json"), "rb") as fh:
                doc = json.loads(fh.read())
            with open(os.path.join(tmp, "2026-11-28.json"), "w", encoding="utf-8") as fh:
                fh.write(emit(doc, at=[], key_text='"top"', value_text=json.dumps(HIDDEN_FULL)))
            self.assertEqual(history.history_docs([tmp], run), [])
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


class EachRuleAtEveryDepth(unittest.TestCase):
    """verify13 minors: the walk descends into arrays, a key is checked for a lone surrogate, an integer too large to be
    finite is refused like a float, and the walk builds no path string until it raises."""

    def refused(self, text, rule):
        with self.assertRaises(strictjson.StrictJsonError) as cm:
            strictjson.loads(text.encode("utf-8"))
        self.assertIn(rule, str(cm.exception))

    def test_a_repeated_key_inside_an_array(self):
        self.refused('[{"a": 1, "a": 2}]', 'repeated key "a" at $[0].a')

    def test_a_lone_surrogate_inside_an_array(self):
        self.refused('["\\ud800"]', "a lone surrogate at $[0]")

    def test_a_lone_surrogate_in_a_key(self):
        self.refused('{"\\udc00": 1}', "a lone surrogate at $ (a key)")

    def test_an_integer_too_large_to_be_finite(self):
        self.refused("[1" + "0" * 400 + "]", "a number too large to be finite")

    def test_no_path_is_built_while_nothing_is_wrong(self):
        """The cost of a check stays near json.loads on a deep copy with long keys (verify13: 10 MB took 8.6 s when each
        element copied its whole ancestor path)."""
        calls = []
        real = strictjson._step

        def counting(*args):
            calls.append(args)
            return real(*args)

        doc = {"k" * 60: {"k" * 60: [0, 1, {"a": [2, 3]}]}}
        strictjson._step = counting
        try:
            self.assertEqual(strictjson.loads(json.dumps(doc).encode()), doc)
            self.assertEqual(calls, [])
            with self.assertRaises(strictjson.StrictJsonError) as cm:
                strictjson.loads(b'{"x": [{"y": {"z": 1, "z": 2}}]}')
            self.assertIn('repeated key "z" at $.x[0].y.z', str(cm.exception))
        finally:
            strictjson._step = real


class StrictEqualsJsonLoads(unittest.TestCase):
    def test_every_committed_json_file_under_content(self):
        content = os.path.dirname(os.path.dirname(PUBLIC))
        n = 0
        for top, _dirs, files in os.walk(content):
            for f in files:
                if f.endswith(".json"):
                    with open(os.path.join(top, f), "rb") as fh:
                        data = fh.read()
                    self.assertEqual(strictjson.loads(data), json.loads(data), f)
                    n += 1
        self.assertGreater(n, 5)

    def test_generated_documents(self):
        rnd = random.Random(20261129)
        strings = ["", "plain", "é ü ß", 'quote " and \\', "line\nbreak", "\x01", "emoji \U0001F600", "__proto__", "0"]
        numbers = [0, -1, 1.5, 1e21, 1e-7, 5e-324, 1.7976931348623157e308, 12345678901234567890]

        def value(depth):
            r = rnd.random()
            if depth > 4 or r < 0.35:
                return rnd.choice(strings + numbers + [True, False, None])
            if r < 0.65:
                return [value(depth + 1) for _ in range(rnd.randrange(4))]
            return {rnd.choice(strings): value(depth + 1) for _ in range(rnd.randrange(5))}

        for _ in range(300):
            v = value(0)
            for text in (json.dumps(v), json.dumps(v, indent=2), json.dumps(v, ensure_ascii=False)):
                self.assertEqual(strictjson.loads(text.encode("utf-8")), json.loads(text))


if __name__ == "__main__":
    unittest.main()
