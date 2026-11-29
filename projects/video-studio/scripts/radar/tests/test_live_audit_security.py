"""Regression tests for the security lanes' errors found by the live audit of 2026-11-28 (blocking items 1 and 2 and
the related minor items). Each test is a case that failed before its fix. Every name here is made up.

  * cross-incident merge: an article whose headline is about ANOTHER organisation's incident ("Quarnex's $1.4 billion
    hack postmortem ...") never joins an incident because its excerpt names that incident's subject, never donates its
    figure or its post-mortem link, and never raises a correction candidate;
  * false confirmed incident: a follow-up ("Post-Hack Withdrawal Suspension Is Over") attaches to the earlier incident
    or stays unclustered and never founds a new one; a headline ending ": Report" is hedged; a regulator story that
    only cites a hack is not an incident report; a date a speaker said something on is not the attack's date;
  * links: a two-letter nickname the headline redacted is withheld from the link's slug too;
  * product articles: a new device from a company never attaches to the company's old incident (and "refundable
    deposits" is not a refund to victims).
"""

import json
import re
import unittest
from unittest import mock

from radarlib import classify, safety

from .test_regressions import Scenario, llama
from .test_review_round3 import news

SEED = "Velmora"          # the exchange whose incident the radar tracks
OTHER = "Quarnex"         # another exchange with its own, older hack
MAKER = "Trovex"          # a wallet maker with an old supply-chain incident
NICK = "QJ"               # a two-letter nickname (made up)
# the redactor knows a few public figures by short tokens; the tests add the made-up one the same way
KNOWN_WITH_NICK = re.compile(safety._KNOWN.pattern.replace("(?:", f"(?:{NICK}|", 1))


def velmora_record(day, amount=900_000_000):
    return llama(day, SEED, amount, "Frontend & Infrastructure", "Key Leaked via Infrastructure", target="CEX",
                 description=f"Attackers drained {SEED}'s hot wallets on that day.")


VELMORA_NEWS = {
    "decrypt": [news(f"{SEED} Hack: Exchange Confirms $900 Million Stolen From Hot Wallets",
                     "https://decrypt.co/1/velmora-hack-confirmed", "2026-11-10",
                     f"The crypto exchange {SEED} said attackers stole $900 million from hot wallets.")],
    "theblock": [news(f"{SEED} says $900 million stolen in hot wallet hack", "https://www.theblock.co/post/1/velmora-hack",
                      "2026-11-10", f"The crypto exchange {SEED} confirmed the theft of $900 million."),
                 # a fresh follow-up keeps the incident in the run's window on both days
                 news(f"{SEED} restores withdrawals after $900 million hack", "https://www.theblock.co/post/2/velmora-withdrawals",
                      "2026-11-27", f"The crypto exchange {SEED} reopened withdrawals on all networks.")],
}


def other_postmortem(day="2026-11-28"):
    return news(f"{OTHER}’s $1.4 billion hack postmortem is ready. You won’t get to see it.",
                f"https://www.coindesk.com/business/2026/11/28/{OTHER.lower()}-s-usd1-4-billion-hack-postmortem", day,
                f"The crypto exchange {OTHER}’s public account still rests on preliminary forensic reports. Its "
                f"technology chief said more detail could help attackers like those who hit {SEED}.")


class CrossIncident(Scenario):
    def run_two_days(self, day2_feeds):
        d1 = self.run_radar("2026-11-27", [velmora_record("2026-11-10")], VELMORA_NEWS, name="day1")
        d1["mode"] = "live"  # history only reads live runs
        feeds = {sid: list(items) for sid, items in VELMORA_NEWS.items()}
        for sid, items in day2_feeds.items():
            feeds.setdefault(sid, []).extend(items)
        d2 = self.run_radar("2026-11-28", [velmora_record("2026-11-10")], feeds,
                            history={"2026-11-27.json": d1}, name="day2")
        return d1, d2

    def test_another_exchanges_postmortem_never_joins_by_an_excerpt_mention(self):
        _, d2 = self.run_two_days({"coindesk": [other_postmortem()]})
        inc = self.only(d2, SEED)[0]
        self.assertFalse([s for s in inc["sources"] if OTHER.lower() in (s.get("url") or "").lower()],
                         "the other exchange's postmortem joined this incident")
        self.assertNotIn(1_400_000_000.0, [e["amountUsd"] for e in inc["reportedLosses"]])
        self.assertNotIn(OTHER.lower(), (inc.get("postMortemUrl") or "").lower())
        self.assertEqual(d2["corrections"], [], "a figure of another incident raised a correction candidate")
        # repair round 5: listed in unclustered by outlet and reason only, the headline withheld
        self.assertTrue([u for u in d2["unclustered"] if u["sourceId"] == "coindesk" and u.get("wordsWithheld")])
        self.assertNotIn(OTHER, json.dumps(d2["unclustered"], ensure_ascii=False))

    def test_a_headline_naming_both_still_donates_no_figure(self):
        both = news(f"{OTHER}’s $1.4 billion hack postmortem says {SEED} attackers used the same playbook",
                    "https://cointelegraph.com/news/quarnex-postmortem-playbook", "2026-11-28",
                    f"The report on the crypto exchange {OTHER}’s 2025 theft compares it with the {SEED} hack.")
        _, d2 = self.run_two_days({"cointelegraph": [both]})
        for inc in self.incidents(d2):
            if inc["protocol"] == SEED:
                self.assertNotIn(1_400_000_000.0, [e["amountUsd"] for e in inc["reportedLosses"]])
                self.assertNotIn("quarnex", (inc.get("postMortemUrl") or "").lower())
        self.assertFalse([c for c in d2["corrections"] if any("1,400,000,000" in ch for ch in c["changes"])])

    def test_headline_owner(self):
        self.assertEqual(classify.headline_owner(f"{OTHER}’s $1.4 billion hack postmortem is ready."), OTHER)
        self.assertEqual(classify.headline_owner(f"{OTHER}'s exploit: what we know"), OTHER)
        self.assertIsNone(classify.headline_owner(f"South Korea’s {SEED} hack: what we know"))
        self.assertIsNone(classify.headline_owner(f"{SEED} completes withdrawal recovery after hack"))


class FollowUpsFoundNoIncident(Scenario):
    """The October incident plus two unrelated articles of late November: no second incident, nothing confirmed by them."""

    def run_day(self, feeds):
        return self.run_radar("2026-11-28", [velmora_record("2026-10-29", 6_300_000_000)], feeds)

    def test_post_hack_follow_up_and_regulator_story_found_no_new_confirmed_incident(self):
        feeds = {
            "decrypt": [news(f"UK Regulator Cites {SEED} Hack as It Plans Tougher DeFi Rules Than US and EU: Report",
                             "https://decrypt.co/2/uk-regulator-cites-velmora-hack", "2026-11-26",
                             "The FCA plans to require DeFi platforms to be authorized.")],
            "thedefiant": [news(f"{SEED} Says Post-Hack Withdrawal Suspension Is Over",
                                "https://thedefiant.io/news/cefi/velmora-post-hack-withdrawals", "2026-11-26",
                                "Withdrawals are open on nearly all networks, the exchange says.")],
        }
        doc = self.run_day(feeds)
        for inc in self.incidents(doc):
            if SEED.lower() in inc["title"].lower():
                self.assertEqual(inc["dateUtc"], "2026-10-29", f"a follow-up founded a new incident: {inc['id']}")
        october = [i for i in self.incidents(doc) if i["dateUtc"] == "2026-10-29"]
        self.assertEqual(len(october), 1)
        urls = [s.get("url") for s in october[0]["sources"]]
        self.assertIn("https://thedefiant.io/news/cefi/velmora-post-hack-withdrawals", urls)
        self.assertNotIn("https://decrypt.co/2/uk-regulator-cites-velmora-hack", urls)

    def test_a_speakers_date_is_not_the_attacks_date(self):
        feeds = {"cryptonews": [news(f"Founder says {SEED} lost focus on security before $6.3B hack",
                                     "https://crypto.news/founder-says-velmora-lost-focus/", "2026-11-28",
                                     f"The founder said on Nov. 28 that the crypto exchange {SEED}'s leadership paid "
                                     "too little attention to security before an October breach.")]}
        doc = self.run_day(feeds)
        dates = {i["dateUtc"] for i in self.incidents(doc) if SEED.lower() in i["title"].lower()}
        self.assertFalse(dates - {"2026-10-29"}, "a speaker's date became the incident's date")
        # the item attached to the October incident (a tier-C item never makes it a candidate on its own)
        self.assertEqual(doc["counts"]["incidentsBuilt"], 1)
        self.assertEqual(doc["unclustered"], [])

    def test_rules(self):
        self.assertEqual(classify.post_incident(f"{SEED} Says Post-Hack Withdrawal Suspension Is Over"), "post-hack")
        self.assertTrue(classify.post_incident(f"{SEED} completes withdrawal recovery four weeks after $6.3B hack"))
        self.assertTrue(classify.post_incident(f"{SEED} reopens deposits after the hack"))
        # its own attack before the back-reference: a new incident, not a follow-up
        self.assertIsNone(classify.post_incident(f"{SEED} exploited for $2M weeks after {OTHER} hack"))
        self.assertEqual(classify.follow_up(f"{SEED} Says Post-Hack Withdrawal Suspension Is Over"), "post-hack")
        self.assertTrue(classify.rule_story(f"UK Regulator Cites {SEED} Hack as It Plans Tougher DeFi Rules"))
        self.assertTrue(classify.rule_story(f"SEC cites {SEED} breach in new custody rule proposal"))
        self.assertIsNone(classify.rule_story(f"{SEED} hacked for $5 million, regulator says"))
        item = {"title": f"UK Regulator Cites {SEED} Hack as It Plans Tougher DeFi Rules Than US and EU: Report",
                "excerpt": "The FCA plans to require DeFi platforms to be authorized.", "url": "https://decrypt.co/2/x"}
        found = classify.assess(item, {"id": "decrypt", "tier": "B"})
        self.assertTrue(found["security"])
        self.assertFalse(found["incident"])

    def test_report_tail_is_a_hedge(self):
        for title in (f"UK Regulator Cites {SEED} Hack as It Plans Tougher DeFi Rules: Report. Lead text.",
                      f"{SEED} hacked for $5 million - report. Lead text.",
                      f"{SEED} hacked for $5 million, report says"):
            with self.subTest(title=title):
                self.assertEqual(safety.strong_hedge(title), "report")
        for title in (f"Chainalysis report: {SEED} hack traced. Lead.", f"{SEED} publishes incident report. Lead.",
                      f"{SEED} Hack Flows Top $600M: Reuters. Lead."):
            with self.subTest(title=title):
                self.assertIsNone(safety.strong_hedge(title))


@mock.patch.object(safety, "_KNOWN", KNOWN_WITH_NICK)
class NicknameInSlug(Scenario):
    URL = f"https://crypto.news/{NICK.lower()}-says-{SEED.lower()}-lost-focus-on-security-before-hack/"

    def test_two_letter_name_redacted_in_the_headline_is_withheld_from_the_link(self):
        title = f"{NICK} says {SEED} lost focus on security before $6.3B hack"
        found = []
        redacted, _ = safety.redact_people(title, set(), found=found)
        self.assertTrue(redacted.startswith(safety.PERSON))
        names = [n for n, _ in found]
        self.assertFalse(safety.url_names_person(self.URL, set(names)))  # the old rule skips names under 3 letters
        self.assertTrue(safety.url_slug_leads_with_name(self.URL, redacted, names))
        # not over-withheld: a slug that starts with an organisation, or a headline without a redacted name
        self.assertFalse(safety.url_slug_leads_with_name(
            f"https://crypto.news/{SEED.lower()}-founder-lost-focus/", redacted, ["Kemble"], frozenset({SEED.lower()})))
        self.assertFalse(safety.url_slug_leads_with_name(self.URL, f"{SEED} lost focus on security", []))

    def test_pipeline_withholds_the_link(self):
        feeds = {"cryptonews": [news(f"{NICK} says {SEED} lost focus on security before $6.3B hack", self.URL,
                                     "2026-11-28", f"{SEED}'s leadership paid too little attention to security "
                                     "before an October breach, the founder of the crypto exchange said.")],
                 "theblock": [news(f"{SEED} restores withdrawals four weeks after $6.3 billion hack",
                                   "https://www.theblock.co/post/3/velmora-withdrawals", "2026-11-27",
                                   f"The crypto exchange {SEED} reopened withdrawals on all networks.")]}
        doc = self.run_radar("2026-11-28", [velmora_record("2026-10-29", 6_300_000_000)], feeds)
        text = str(doc).lower()
        self.assertNotIn(f"/{NICK.lower()}-says", text)
        refs = [s for i in self.incidents(doc) for s in i["sources"] if s.get("urlWithheld")]
        refs += [u for u in doc["unclustered"] if u.get("urlWithheld")]
        # since repair round 2 a person speaking is held for the owner, link withheld (urlRef only)
        refs += [r for r in doc["ownerReview"] if r.get("urlRef") and "url" not in r]
        self.assertTrue(refs, "the link that spells the nickname was not withheld")


class ProductArticle(Scenario):
    def test_a_product_article_never_joins_the_makers_old_incident(self):
        record = llama("2026-10-09", f"{MAKER} (Supply Chain)", 93_000_000, "Frontend & Infrastructure",
                       "Supply Chain Attack", target="Wallet",
                       description=f"Attackers tampered with {MAKER} hardware wallets sold by a reseller.")
        feeds = {"thedefiant": [news(f"{MAKER} Atom Pairs Android Apps With a Crypto Signer",
                                     f"https://thedefiant.io/news/security/{MAKER.lower()}-atom-pairs-android-apps",
                                     "2026-11-26", f"{MAKER} lists the Founders Edition at $849 and is taking "
                                     "refundable $100 deposits. Its terms estimate delivery in summer 2027.")]}
        doc = self.run_radar("2026-11-28", [record], feeds)
        for inc in self.incidents(doc):
            self.assertNotIn(MAKER.lower(), inc["protocol"].lower(),
                             "the old incident became this week's news through a product article")
        self.assertIsNone(classify.follow_up("taking refundable $100 deposits"))
        self.assertEqual(classify.follow_up("the exchange will refund affected users"), "refund")
        self.assertTrue(classify.product_news(f"{MAKER} Atom Pairs Android Apps With a Crypto Signer"))
        self.assertIsNone(classify.product_news(f"{MAKER} pauses withdrawals after the breach"))


if __name__ == "__main__":
    unittest.main()
