"""Regression tests for repair round 5 (2026-11-29: remove or narrow, never a new mechanism).

Each case failed on the round-4 code (see the round's report for how that was shown). Every person, handle, company and
outlet a case invents is made up (Zentrix, Quorrin, Vexley, Sampleland ...).
"""

import datetime as dt
import json
import os

from radarlib import cluster, general, pipeline, render

from .test_regressions import BYID, REAL, Scenario, llama, rss
from .test_verifier_fixes import PERSON_HANDLE, PERSON_NICK, PersonScenario, leaks, slowmist_case, slowmist_page


# ---------------------------------------------------------------- B1: a passing mention never joins a person's loss

PASSING_MENTIONS = (
    f"Trader {PERSON_NICK}'s own wallet key leaked from a cloud backup; the attacker swapped the tokens using Zentrix.",
    f"Trader {PERSON_NICK}'s seed phrase was stolen by malware; stolen funds were bridged via Zentrix to another chain.",
    f"Trader {PERSON_NICK}'s key leaked from a note app; the attacker then dumped the tokens through the Zentrix app.",
)


class APassingMentionOfTheOrganisationNeverJoins(PersonScenario):
    def run_case(self, description):
        rec = llama("2026-11-24", "Zentrix", 1_000_000, "Private Key Compromised", "Unknown",
                    description="Zentrix said its hot wallet was compromised.")
        rec["chain"] = ["Ethereum"]
        case = slowmist_case(f"{PERSON_NICK} (@{PERSON_HANDLE})", description, day="2026-11-25", loss="$400,000",
                             method="Private Key Leakage")
        return self.run_with_slowmist("2026-11-26", [rec], slowmist_page(case))

    def test_the_three_passing_mentions_stay_apart_and_are_held(self):
        for description in PASSING_MENTIONS:
            with self.subTest(description=description[-60:]):
                doc, markdown = self.run_case(description)
                (zentrix,) = doc["top"] + doc["alsoSeen"]
                self.assertEqual([s["id"] for s in zentrix["sources"]], ["defillama-hacks"])
                self.assertEqual([(e["by"], e["amountUsd"]) for e in zentrix["reportedLosses"]],
                                 [("defillama-hacks", 1_000_000.0)])
                self.assertFalse(any("different figures" in n for n in zentrix["notes"]), zentrix["notes"])
                self.assertEqual([(r["sourceId"], r["held"]) for r in doc["ownerReview"]],
                                 [("slowmist-hacked", "person-subject")])
                self.assertEqual(leaks(doc), [])
                self.assertEqual(leaks(markdown), [])
                import shutil
                shutil.rmtree(os.path.join(self.tmp, "run"))

    def test_only_the_persons_own_account_names_the_platform(self):
        surfaces = ["Zentrix"]
        for text in ("the attacker swapped the tokens on the Zentrix app",
                     "stolen funds were sent to an Zentrix wallet controlled by the attacker",
                     "the attacker laundered funds through Zentrix",
                     "the attacker swapped the tokens using Zentrix",
                     "stolen funds were bridged via Zentrix to another chain",
                     "Zentrix said its Zentrix wallet was compromised",
                     "the Zentrix account was used to move funds",
                     "tokens were held in a wallet on Zentrix"):
            self.assertFalse(cluster._names_platform(surfaces, text), text)
        for text in ("had his wallet compromised through his Zentrix profile",
                     "suspected unauthorized access to their Zentrix profile",
                     "her Zentrix's account was accessed"):
            self.assertTrue(cluster._names_platform(surfaces, text), text)


# ---------------------------------------------------------------- B2: unclustered and listed leads carry no words

NAMES = ("quorrin", "vexley")


class UnclusteredAndListedLeadsCarryNoWords(Scenario):
    def run_with_cache(self, run_date, feeds, name):
        root = os.path.join(self.tmp, name)
        fixtures = os.path.join(root, "fixtures")
        os.makedirs(fixtures)
        sources = []
        for sid, items in feeds.items():
            with open(os.path.join(fixtures, f"{sid}.xml"), "w", encoding="utf-8") as fh:
                fh.write(rss(items))
            sources.append(dict(BYID[sid], fixture=f"{sid}.xml"))
        sources_path = os.path.join(root, "sources.json")
        with open(sources_path, "w", encoding="utf-8") as fh:
            json.dump(dict(REAL, sources=sources), fh)
        cache = os.path.join(root, "cache")
        doc, json_path, md_path = pipeline.run_collect(
            dt.date.fromisoformat(run_date), offline=True, out_dir=os.path.join(root, "out"), cache_dir=cache,
            sources_path=sources_path, fixtures_dir=fixtures, history_dir=None, log=lambda msg: None)
        with open(json_path, encoding="utf-8") as fh:
            committed = fh.read()
        with open(md_path, encoding="utf-8") as fh:
            markdown = fh.read()
        links_path = os.path.join(cache, "withheld-links", f"{run_date}.json")
        links = {}
        if os.path.exists(links_path):
            with open(links_path, encoding="utf-8") as fh:
                links = json.load(fh)
        return doc, committed, markdown, links

    def assert_no_name(self, committed, markdown):
        for name in NAMES:
            self.assertEqual(committed.lower().count(name), 0, name)
            self.assertEqual(markdown.lower().count(name), 0, name)

    def test_a_victims_name_later_in_a_listed_headline(self):
        url = "https://example.net/scammers-clone-voice-of-quorrin-vexley"
        doc, committed, markdown, links = self.run_with_cache("2026-11-26", {"aiid": [dict(
            title="Scammers Clone Voice of Quorrin Vexley to Steal $40,000", url=url,
            pub="Wed, 25 Nov 2026 10:00:00 GMT", desc="A cloned voice asked for a transfer.")]}, "voice")
        self.assert_no_name(committed, markdown)
        self.assertNotIn("example.net", committed)
        self.assertIn(url, links.values())

    def test_a_victims_account_in_a_news_headline(self):
        url = "https://thedefiant.io/news/hacks/drainer-empties-quorrin-account"
        doc, committed, markdown, links = self.run_with_cache("2026-11-26", {"thedefiant": [dict(
            title="Wallet Drainer Empties Quorrin's Account of $40,000", url=url,
            pub="Wed, 25 Nov 2026 10:00:00 GMT", desc="The victim signed a malicious permit.")]}, "drainer")
        self.assert_no_name(committed, markdown)
        self.assertNotIn("drainer-empties", committed)
        self.assertTrue(doc["unclustered"])   # the round-4 file listed it here, name in title and slug
        for entry in doc["unclustered"]:
            self.assertFalse({"title", "excerpt", "url"} & set(entry), entry)
            self.assertIn(entry["urlRef"], links)
            self.assertEqual(links[entry["urlRef"]], url)

    def test_a_listed_lead_named_after_a_person(self):
        url = "https://example.net/deepfake-of-quorrin-giveaway"
        doc, committed, markdown, links = self.run_with_cache("2026-11-26", {"aiid": [dict(
            title="Deepfake of Quorrin Used in Crypto Giveaway Scam", url=url,
            pub="Wed, 25 Nov 2026 10:00:00 GMT", desc="A deepfake video promoted a fake giveaway.")]}, "deepfake")
        self.assert_no_name(committed, markdown)
        self.assertNotIn("deepfake-of", committed)
        self.assertTrue(doc["listedOnly"])    # the round-4 file listed it here, name in the source link
        for entry in doc["listedOnly"]:
            self.assertTrue(entry["wordsWithheld"])
            self.assertRegex(entry["id"], r"^listed-2026-11-\d\d-\d+$")
            self.assertFalse({"title", "protocol", "incidentRefs"} & set(entry), entry)
            for source in entry["sources"]:
                self.assertNotIn("url", source)
                self.assertEqual(links[source["urlRef"]], url)

    def test_a_known_subjects_listed_lead_keeps_its_words(self):
        # over-caution stays narrow: a subject the pipeline knows keeps its title and links
        doc, committed, _, _ = self.run_with_cache("2026-11-26", {"aiid": [dict(
            title="OpenAI Chatbot Used in Crypto Phishing Campaign", url="https://example.net/openai-chatbot-phishing",
            pub="Wed, 25 Nov 2026 10:00:00 GMT", desc="Attackers used the chatbot to write phishing messages.")]}, "known")
        self.assertTrue(doc["listedOnly"] or doc["unclustered"] or doc["top"] + doc["alsoSeen"])
        for entry in doc["listedOnly"]:
            self.assertIn("title", entry)


# ---------------------------------------------------------------- minors

class MinorsRound5(Scenario):
    def test_a_delay_reads_considered_never_proposed(self):
        for title in ("Sampleland regulator delays review of crypto rules", "Sampleland weighs crypto rules, delays decision",
                      "Sampleland postpones crypto tax vote"):
            self.assertEqual(general.stage_of("regulation", title)[0], "considered", title)

    def test_a_withheld_link_states_its_own_reason(self):
        self.assertIn("it names a person", render.source_link({"title": "x", "urlWithheld": "names a person",
                                                               "publisher": "Wire"}))
        self.assertNotIn("names a person", render.source_link({"title": "x", "urlWithheld": "round-up",
                                                               "publisher": "Wire"}))

    def test_the_radar_note_gives_no_count_of_figures(self):
        records = [llama("2026-11-23", "Zentrix", 10_393_057, "Protocol Logic", "Unknown"),
                   llama("2026-11-23", "Zentrix", 15_000_000, "Protocol Logic", "Unknown")]
        records[1]["name"] = "Zentrix"
        doc = self.run_radar("2026-11-24", records[:1], {"thedefiant": [dict(
            title="Zentrix drained of $15 million in exploit", url="https://thedefiant.io/news/hacks/zentrix-15m",
            pub="Tue, 24 Nov 2026 08:00:00 GMT", desc="Zentrix said an attacker drained $15 million.")]})
        notes = [n for inc in doc["top"] + doc["alsoSeen"] for n in inc["notes"] if "different figures" in n]
        self.assertTrue(notes)
        for note in notes:
            self.assertNotIn("distinct", note)
