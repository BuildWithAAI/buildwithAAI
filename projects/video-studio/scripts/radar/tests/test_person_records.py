"""A person an incident database lists as its record's subject is never named (2026-11-29).

The trackers list a hacked individual as "Name (@handle)". Before this rule the radar took that for a protocol: the
nickname became the incident's subject and id, the handle sat in the link fragment and in the record key, and a wallet
label built from the nickname stayed in the excerpt. Every name in this file is made up.
"""

import json
import unittest

from radarlib import parsers, safety

from .helpers import CTX, source
from .test_regressions import Scenario, llama
from .test_review_round3 import news

NICK, HANDLE = "Quorvex", "qvx_trades77"
RECORD_NAME = f"{NICK} (@{HANDLE})"
DESCRIPTION = (f"Prominent trader {NICK} (@{HANDLE}) had his wallet (label {NICK.lower()}mainwallet) compromised. "
               f"The attacker sold tokens including ${NICK.upper()}.")


def slowmist_page(target, description, day="2026-11-24", loss="$2,570,000"):
    return (f'<html><body><div class="case-content"><ul><li><span class="time">{day}</span>'
            f"<p><em>Hacked target:</em> {target}</p><p><em>Description of the event:</em> {description}</p>"
            f"<p><em>Amount of loss:</em> {loss}</p><p><em>Attack method:</em> Private Key Leakage</p>"
            f'<p class="reference"><a href="https://x.com/{HANDLE}/status/1">ref</a></p></li></ul></div></body></html>')


def leaks(value):
    text = json.dumps(value, ensure_ascii=False).lower()
    return [n for n in (NICK.lower(), HANDLE.lower()) if n in text]


class PersonRecordHelpers(unittest.TestCase):
    def test_a_name_with_a_handle_is_a_person(self):
        self.assertEqual(parsers.person_record(RECORD_NAME), (NICK, HANDLE))
        self.assertEqual(parsers.person_record("@" + HANDLE), (HANDLE,))
        self.assertEqual(parsers.person_record(f"{NICK}（@{HANDLE}）"), (NICK, HANDLE))

    def test_a_protocol_is_not_a_person(self):
        for name in ("Wagyu (XMR1)", "Binance CEX", "Stake DAO", "Trezor and Exodus", "Cyber Bridge (v2)", ""):
            self.assertEqual(parsers.person_record(name), (), name)

    def test_scrub_removes_the_name_inside_longer_words(self):
        out = parsers.scrub_names(DESCRIPTION, (NICK, HANDLE))
        self.assertEqual(leaks(out), [])
        self.assertIn("[named person]", out)
        self.assertIn("had his wallet", out)  # the facts stay

    def test_a_short_name_is_only_removed_as_a_whole_word(self):
        self.assertEqual(parsers.scrub_names("Kai lost funds; Kaiko data shows it.", ("Kai",)),
                         "[named person] lost funds; Kaiko data shows it.")


class PersonRecordParsers(unittest.TestCase):
    def test_slowmist_record_keeps_facts_and_loses_the_name(self):
        items, _ = parsers.parse_slowmist(slowmist_page(RECORD_NAME, DESCRIPTION), source("slowmist-hacked"), CTX)
        (item,) = items
        public = {k: v for k, v in item.items() if k != "withheldNames"}
        self.assertEqual(leaks(public), [])
        self.assertEqual(item["withheldNames"], [NICK, HANDLE])
        self.assertIsNone(item["record"]["name"])
        self.assertIsNone(item["referenceUrl"])
        self.assertEqual(item["record"]["amount"], 2570000)
        self.assertIn("[named person]", item["title"])
        self.assertTrue(item["key"].startswith("slowmist:person-2026-11-24-2570000"))

    def test_slowmist_protocol_record_is_unchanged(self):
        items, _ = parsers.parse_slowmist(slowmist_page("Foobar Finance", "Foobar Finance was drained."),
                                          source("slowmist-hacked"), CTX)
        (item,) = items
        self.assertNotIn("withheldNames", item)
        self.assertEqual(item["record"]["name"], "Foobar Finance")
        self.assertEqual(item["key"], "slowmist:Foobar Finance@2026-11-24")
        self.assertTrue(item["url"].endswith("#Foobar%20Finance%402026-11-24"))

    def test_two_person_records_on_one_day_get_different_keys(self):
        page = slowmist_page(RECORD_NAME, DESCRIPTION).replace(
            "</ul>", slowmist_page("Other (@other_person9)", "x").split("<ul>")[1].split("</ul>")[0] + "</ul>")
        items, _ = parsers.parse_slowmist(page, source("slowmist-hacked"), CTX)
        self.assertEqual(len({i["key"] for i in items}), 2)

    def test_defillama_record_keeps_facts_and_loses_the_name(self):
        body = json.dumps([llama("2026-11-24", RECORD_NAME, 2_570_000, description=DESCRIPTION)])
        items, _ = parsers.parse_defillama_hacks(body, source("defillama-hacks"), CTX)
        (item,) = items
        self.assertEqual(leaks({k: v for k, v in item.items() if k != "withheldNames"}), [])
        self.assertIsNone(item["record"]["name"])
        self.assertEqual(item["record"]["amount"], 2570000)


class LinkFragments(unittest.TestCase):
    def test_a_name_in_a_link_fragment_is_seen(self):
        url = f"https://hacked.slowmist.io/#{NICK}%20%28%40{HANDLE}%29%402026-11-24"
        self.assertTrue(safety.url_names_person(url, {NICK}))
        self.assertTrue(safety.url_names_person(url, {HANDLE}))
        self.assertFalse(safety.url_names_person("https://api.llama.fi/hacks#Binance%20CEX%402026-10-29", {NICK}))


class PersonRecordInARun(Scenario):
    def test_the_whole_document_never_spells_the_name(self):
        records = [
            llama("2026-11-24", RECORD_NAME, 2_570_000, "Protocol Logic", "Unknown", description=DESCRIPTION),
            # another record about the same event, under the platform's name, whose text names the person
            llama("2026-11-24", "Foobar Wallet", 2_570_000, "Protocol Logic", "Unknown",
                  description=f"Foobar Wallet disclosed unauthorized transfers. One affected user, {NICK}, reported "
                              "that his wallet had been compromised."),
        ]
        feeds = {"coindesk": [news(f"Foobar Wallet users drained of $2.57 million, {NICK} among them",
                                   f"https://www.coindesk.com/markets/2026/11/24/foobar-wallet-users-drained-{NICK.lower()}",
                                   "2026-11-24", f"{NICK} said his wallet was emptied after the Foobar Wallet breach.")]}
        doc = self.run_radar("2026-11-24", records, feeds)
        self.assertEqual(leaks(doc), [])
        for incident in self.incidents(doc):
            self.assertNotIn("named person", incident["protocol"])
            self.assertNotIn("person", incident["id"])
        # the event itself is still on the radar, under the platform's name
        self.assertTrue(any("Foobar Wallet" in i["protocol"] for i in self.incidents(doc)),
                        [i["title"] for i in self.incidents(doc)])


if __name__ == "__main__":
    unittest.main()
