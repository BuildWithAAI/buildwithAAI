"""The cutover (spec "public copy" 4.1, unit U3): where a run writes by default, and the guard that keeps the full radar
file (titles, excerpts, links) out of content/, which is committed to a public repository.

Every name here is made up.
"""

import contextlib
import datetime as dt
import io
import json
import os
import shutil
import tempfile
import unittest
from unittest import mock

from radarlib import SCHEMA, pipeline

from .helpers import RADAR

PROJECT = os.path.dirname(os.path.dirname(RADAR))


def cli(argv):
    from radar import main
    err = io.StringIO()
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(err):
        code = main(argv)
    return code, err.getvalue()


class Guard(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="radar-cutover-")
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def test_the_cli_refuses_a_full_directory_under_content(self):
        target = os.path.join(PROJECT, "content", "zoora-security", "radar")
        before = sorted(os.listdir(target)) if os.path.isdir(target) else []
        code, err = cli(["collect", "--date", "2026-11-24", "--offline-fixtures", "--no-cache", "--out-dir", target,
                         "--quiet"])
        self.assertEqual(code, 2)
        self.assertIn("the full radar file never goes under content/", err)
        self.assertEqual(sorted(os.listdir(target)) if os.path.isdir(target) else [], before)   # nothing written

    def test_run_collect_refuses_content_itself_and_any_folder_below_it(self):
        for target in (os.path.join(PROJECT, "content"), os.path.join(PROJECT, "content", "elsewhere", "x")):
            with self.assertRaisesRegex(ValueError, "never goes under content/"):
                pipeline.run_collect(dt.date(2026, 11, 24), offline=True, out_dir=target, cache_dir=None, log=lambda m: None,
                                     write=False)

    def test_a_copy_of_the_studio_cannot_write_into_its_own_content_tree(self):
        # a scratch root (another checkout) has its own content/zoora-security: refused there too
        target = os.path.join(self.tmp, "studio", "content", "zoora-security", "radar")
        with self.assertRaisesRegex(ValueError, "never goes under content/"):
            pipeline.run_collect(dt.date(2026, 11, 24), offline=True, out_dir=target, cache_dir=None, log=lambda m: None)
        self.assertFalse(os.path.exists(target))

    def test_a_symlink_into_content_is_refused(self):
        link = os.path.join(self.tmp, "looks-harmless")
        os.symlink(os.path.join(PROJECT, "content"), link)
        with self.assertRaisesRegex(ValueError, "never goes under content/"):
            pipeline.guard_full_dir(os.path.join(link, "zoora-security", "radar"))

    def test_a_folder_outside_content_is_fine(self):
        pipeline.guard_full_dir(os.path.join(self.tmp, "full"))
        pipeline.guard_full_dir(os.path.join(PROJECT, ".cache", "radar", "full"))
        # a name that only starts with "content" is not under it
        pipeline.guard_full_dir(os.path.join(PROJECT, "content-drafts"))


class Defaults(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="radar-cutover-")
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def test_live_defaults(self):
        self.assertEqual(pipeline.DEFAULT_FULL, os.path.join(PROJECT, ".cache", "radar", "full"))
        self.assertEqual(pipeline.DEFAULT_PUBLIC, os.path.join(PROJECT, "content", "zoora-security", "radar"))
        seen = {}

        def fake(run_date, **kw):
            seen.update(kw)
            raise ValueError("stop here")
        with mock.patch.object(pipeline, "run_collect", side_effect=fake):
            code, _ = cli(["collect", "--date", "2026-11-24", "--no-network", "--quiet"])
        self.assertEqual(code, 2)
        self.assertEqual(seen["out_dir"], pipeline.DEFAULT_FULL)
        self.assertEqual(seen["public_dir"], pipeline.DEFAULT_PUBLIC)
        self.assertIsNone(seen["history_dir"])     # run_collect fills [full, public]

    def test_run_collect_reads_history_from_the_full_then_the_public_directory(self):
        with mock.patch.object(pipeline.history_mod, "load_history", side_effect=ValueError("stop")) as spy, \
                mock.patch.object(pipeline, "gather", return_value=({}, 0)):
            with self.assertRaises(ValueError):
                pipeline.run_collect(dt.date(2026, 11, 24), out_dir=os.path.join(self.tmp, "full"),
                                     public_dir=os.path.join(self.tmp, "pub"), cache_dir=None, log=lambda m: None)
        self.assertEqual(spy.call_args.args[0], [os.path.join(self.tmp, "full"), os.path.join(self.tmp, "pub")])

    def test_offline_writes_the_public_copy_into_its_own_public_folder(self):
        out = os.path.join(self.tmp, "off")
        code, _ = cli(["collect", "--date", "2026-11-24", "--offline-fixtures", "--no-cache", "--out-dir", out, "--quiet"])
        self.assertEqual(code, 0)
        with open(os.path.join(out, "2026-11-24.json"), encoding="utf-8") as fh:
            self.assertEqual(json.load(fh)["schema"], SCHEMA)
        with open(os.path.join(out, "public", "2026-11-24.json"), encoding="utf-8") as fh:
            self.assertTrue(json.load(fh)["schema"].startswith("zoora-security/radar-public@1"))
        self.assertFalse(os.path.exists(os.path.join(out, "public", "2026-11-24.md")))   # no public .md


if __name__ == "__main__":
    unittest.main()
