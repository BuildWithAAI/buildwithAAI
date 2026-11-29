"""Public copy, eighth verification (verify8), radar half.

  blocking (D1 forms): the tie reads the ordinary variants of D1's own four forms. A word or three between the subject
      and its verb ("<S> has lost ... his", "<S> later said he", "<S> reportedly lost his"), a clause between them
      ("<S>, who goes by ... online, said he", "<S> (...) said he"); an appositive with no article, any short modifier
      or parentheses ("<S>, crypto trader and influencer,", "<S>, an early bitcoin investor", "<S> (a crypto trader)",
      "<S>, a father of two"); more person nouns (podcaster, artist ...); more owned things ("<S>'s mother", "<S>'s
      phone", "<S>'s private key", "<S>'s Coinbase account", three closed-list modifiers), "<S>, whose seed phrase",
      "<S> and his wife"; a first-person quote in the speech form ('"I lost my savings," <S> said'); a naming cue
      before the subject ("..., known as <S>,"). "staff" unties only as the organisation's own ("its staff").
  a redaction placeholder in a text is read as the subject by the ONE helper (vet.tied_person_signal), so the live
      members, the stored rows and the news lane read the same texts; the news lane no longer reads raw_title and
      raw_excerpt (the placeholder reading covers them).
  test strength: the news lane's carried omission, carried texts and live placeholder reading, a stored fact quote,
      "loses", the left and right word boundaries of the subject.

Every name here is made up (Zentrix, Harbrook Exchange, Brindle, Thornet, Quorrin Vexley ...). Brindle and Thornet are
one-token protocols of a copy of the allowlist (ALLOW6) used as a person's nickname.
"""

import copy
import json
import os
import unittest

from radarlib import publish, vet

from .test_public_copy_r4 import CD, item, rows_of
from .test_public_copy_r3 import rec
from .test_public_copy_r6 import ALLOW6, R1, R2, _AllowlistPatched, member, org_member, stored, with_org
from .test_public_copy_r7 import BUSINESS, POLICY, NewsLane, news_item

# (subject, text): verify8's N-shapes and the code verifier's shapes, each a person row
TIED8 = {
    "N01-has-lost": ("Brindle", "Brindle has lost $2 million from his wallet."),
    "N02-later-said": ("Brindle", "Brindle later said he lost $2 million."),
    "N03-on-tuesday-said": ("Thornet", "Thornet on Tuesday said he lost the funds."),
    "N04-whose": ("Brindle", "Brindle, whose seed phrase leaked, lost $2 million."),
    "N05-parentheses": ("Brindle", "Brindle (a crypto trader) lost $2 million."),
    "N06-no-article": ("Thornet", "Thornet, crypto trader and influencer, lost $2 million."),
    "N07-podcaster": ("Brindle", "Brindle, a crypto podcaster, lost $2 million."),
    "N08-father-of-two": ("Brindle", "Brindle, a father of two, lost his savings."),
    "N09-mother": ("Thornet", "Thornet's mother said the family lost $2 million."),
    "N10-phone": ("Brindle", "Brindle's phone was hacked and the funds were drained."),
    "N11-brand-account": ("Brindle", "Brindle's Coinbase account was drained."),
    "N12-support-staff": ("Thornet", "Thornet told support staff he lost $2 million."),
    "N13-and-his-wife": ("Brindle", "Brindle and his wife lost $2 million."),
    "N14-first-person-quote": ("Brindle", '"My wallet was drained and I lost my savings," Brindle said.'),
    "N15-wrote-I": ("Thornet", "Thornet wrote on X: I lost my life savings."),
    "N16-early-investor": ("Brindle", "Brindle, an early bitcoin investor, lost $2 million."),
    "N17-place-based": ("Brindle", "Brindle, a Texas-based trader, lost $2 million."),
    "N18-former-trader": ("Thornet", "Thornet, a former trader, lost $2 million."),
    "N19-three-modifiers": ("Brindle", "Brindle's personal crypto trading account was emptied."),
    "N20-title-says-he": ("Brindle", "Brindle, a pseudonymous trader, says he lost $2 million to drainer"),
    "N21-has-lost-he-said": ("Thornet", "Thornet has lost his savings, he said."),
    "N22-artist": ("Brindle", "Brindle, an NFT artist, lost $2 million."),
    "N23-self-described": ("Brindle", "Brindle, a self-described whale, lost $2 million."),
    "N24-reportedly-lost-his": ("Thornet", "Thornet reportedly lost his savings."),
    "quote-said": ("Brindle", '"I lost my life savings," Brindle said.'),
    "quote-wrote": ("Brindle", '"My wallet is empty," Brindle wrote on X.'),
    "said-colon-quote": ("Thornet", 'Thornet said: "I lost my life savings."'),
    "private-key": ("Brindle", "Brindle's private key was leaked before the drain."),
    "own-private-keys": ("Thornet", "Thornet's own private keys were stolen."),
    "metamask": ("Brindle", "Brindle's MetaMask was drained."),
    "2fa-codes": ("Brindle", "Brindle's 2FA codes were stolen."),
    "loses-his": ("Thornet", "Thornet loses his savings to a drainer."),
    "clause-then-said": ("Brindle", "Brindle, who goes by Quorrin Vexley online, said he lost his savings."),
    "parenthesis-then-said": ("Brindle", "Brindle (Quorrin Vexley) said he lost his savings."),
    "known-as": ("Brindle", "Quorrin Vexley, known as Brindle, said the funds were gone."),
    "aka": ("Thornet", "Quorrin Vexley, aka Thornet, lost the funds."),
}
# (subject, text): an allowlisted organisation's ordinary coverage, never a person row
UNTIED8 = {
    "K1-ceo-quoted": ("Zentrix", 'Zentrix said its CEO would cover losses. "We are on it," he said.'),
    "K2-user-lost": ("Zentrix", "A user lost his funds on Zentrix."),
    "K3-hot-wallet": ("Zentrix", "Zentrix's hot wallet drained of $5 million."),
    "its-staff": ("Zentrix", "Zentrix said its staff told him the bug was fixed."),
    "a-user-said-he": ("Zentrix", "A Zentrix user said he lost his funds."),
    "ceo-quote": ("Zentrix", '"I am confident," Zentrix CEO Quorrin Vexley said.'),
    "founder-lost-his": ("Zentrix", "Zentrix's founder lost his keys."),
    "whose-ceo-said": ("Zentrix", "Zentrix, whose CEO resigned, said he would stay as an adviser."),
    "brand-product-wallet": ("Zentrix", "Zentrix's Web3 wallet users were targeted."),
    "official-account": ("Zentrix", "Zentrix's official X account posted a warning."),
    "user-funds": ("Zentrix", "Zentrix's user funds are safe."),
    "customer-accounts": ("Zentrix", "Zentrix's customer accounts were frozen."),
    "largest-by-users": ("Zentrix", "Zentrix, the world's largest exchange by users, said it paused."),
    "used-by-traders": ("Zentrix", "Zentrix, a platform used by millions of traders, said withdrawals resume."),
    "developer-of": ("Zentrix", "Zentrix, the developer of the protocol, said the bug was fixed."),
    "users-their": ("Zentrix", "Zentrix users lost their funds."),
    "exchange-apposition": ("Zentrix", "Zentrix, a crypto exchange, drained of $3 million."),
    "formerly-known-as": ("Zentrix", "Harbrook Exchange, formerly known as Zentrix, paused deposits."),
    "left-boundary": ("Brindle", "Xbrindle, a crypto trader, lost $2 million."),
    "right-boundary": ("Brindle", "Brindlex, a crypto trader, lost $2 million."),
    "hyphen-right-boundary": ("Brindle", "Brindle-backed investors, the filing says, lost funds."),
    "popular-with-traders": ("Zentrix", "Zentrix, popular with traders, said withdrawals resume."),
    "built-for-developers": ("Zentrix", "Zentrix, built for developers, paused deposits."),
}


class TheVariantsOfD1sForms(unittest.TestCase):
    def test_every_variant_ties_in_both_paths(self):
        for label, (subject, text) in TIED8.items():
            with self.subTest(case=label):
                self.assertTrue(vet.vet_name(subject, ALLOW6))
                self.assertTrue(vet.tied_person_signal([text], subject, ALLOW6))
                self.assertEqual(vet.person_row({"protocol": subject}, [member(f"{subject} drained", text)], ALLOW6),
                                 "personRecord")
                self.assertEqual(publish.stored_person_row(stored(subject, f"{subject} drained", text), ALLOW6),
                                 "personRecord")

    def test_an_organisations_coverage_does_not(self):
        for label, (subject, text) in UNTIED8.items():
            with self.subTest(case=label):
                self.assertFalse(vet.tied_person_signal([text], subject, ALLOW6))
                self.assertIsNone(vet.person_row({"protocol": subject}, [org_member(subject), member(f"{subject} drained", text)],
                                                 ALLOW6))
                self.assertIsNone(publish.stored_person_row(with_org(stored(subject, f"{subject} drained", text)), ALLOW6))

    def test_a_placeholder_is_the_subject_in_the_one_helper(self):
        text = "[named person] has lost $2 million from his wallet."
        self.assertTrue(vet.tied_person_signal([text], "Brindle", ALLOW6))
        self.assertEqual(vet.person_row({"protocol": "Brindle"}, [member("Brindle drained", text)], ALLOW6),
                         "personRecord")
        self.assertFalse(vet.tied_person_signal(["[named person] lost funds on the protocol."], "Brindle", ALLOW6))

    def test_a_stored_fact_quote_ties_a_news_story(self):
        story = {"actors": ["Brindle"], "sources": [{"title": "Brindle raises $40 million", "excerpt": ""}],
                 "facts": [{"quote": "Brindle told followers he lost his savings."}]}
        self.assertTrue(publish._story_tied(story, ALLOW6))
        self.assertFalse(publish._story_tied(dict(story, facts=[{"quote": "Brindle raised $40 million."}]), ALLOW6))


class EndToEnd(_AllowlistPatched):
    def test_the_variants_are_omitted_from_a_run(self):
        for label, excerpt in (("has-lost", "Brindle has lost $2 million from his wallet."),
                               ("quote", '"My wallet was drained and I lost my savings," Brindle said.'),
                               ("brand", "Brindle's Coinbase account was drained."),
                               ("parens", "Brindle (a crypto trader) lost $2 million.")):
            with self.subTest(case=label):
                full, public, text = self.run_radar(R1, name=label, feeds={"coindesk": [item(
                    "Brindle drained of $2 million", CD + label, excerpt)]})
                self.assertEqual(rows_of(public), [])
                self.assertEqual(public["counts"]["publicOmitted"]["personRecord"], 1)
                self.assertNotIn("brindle", text.lower())
                self.assertEqual(publish.validate_public(public, self.config), [])

    def test_the_counter_cases_stay_public(self):
        for label, excerpt in (("its-staff", "Zentrix said its staff told him the bug was fixed."),
                               ("a-user", "A Zentrix user said he lost his funds.")):
            with self.subTest(case=label):
                # D6: Zentrix's own structured organisation record backs the name
                _full, public, _text = self.run_radar(R1, name=label, records=[rec("Zentrix", "The exchange paused withdrawals.", target="CEX")],
                                                      feeds={"coindesk": [item("Zentrix exploited for $5 million", CD + label, excerpt)]})
                self.assertEqual([r.get("subject") for r in rows_of(public)], ["Zentrix"])


class NewsLaneRules(NewsLane):
    """Each news-lane D1 rule alone: the live placeholder reading, a carried member's text, a carried omission."""

    def full_stories(self, full):
        g = full.get("general") or {}
        return (g.get("stories") or []) + (g.get("singles") or [])

    def write_history(self, full, name, strip_marks=False):
        doc = copy.deepcopy(full)
        if strip_marks:
            for s in self.full_stories(doc):
                s.pop("publicOmit", None)
        folder = os.path.join(self.tmp, name)
        os.makedirs(folder)
        with open(os.path.join(folder, f"{R1}.json"), "w", encoding="utf-8") as fh:
            json.dump(dict(doc, mode="live"), fh)
        return folder

    def test_the_live_run_reads_a_placeholder_as_the_actor(self):
        # the redaction replaced the actor in the item's text: the live story is marked, not only the re-projection
        full, public, text = self.run_radar(R1, name="ph", feeds={"coindesk": [news_item(
            "Brindle sued over token sale", POLICY + "ph", "Brindle told followers he lost his savings.")]})
        self.assertIn("[named person]", json.dumps(full["general"]))
        self.assertEqual([s.get("publicOmit") for s in self.full_stories(full)], ["personRecord"])
        self.assertEqual(self.stories(public), [])
        self.assertNotIn("brindle", text.lower())

    def test_a_tie_only_in_a_carried_members_text(self):
        full1, _p, _t = self.run_radar(R1, name="c1", feeds={"coindesk": [news_item(
            "Brindle raises $40 million in funding round", BUSINESS + "c1", "Brindle told followers he lost his savings.")]})
        self.assertEqual([s.get("publicOmit") for s in self.full_stories(full1)], ["personRecord"])
        folder = self.write_history(full1, "c1-live", strip_marks=True)    # the text is the only evidence left
        later = dict(news_item("Brindle raises $40 million in funding round, filing shows", BUSINESS + "c2",
                               "Brindle raised $40 million."), day="2026-11-26")    # another ref: day one's is carried
        full2, public2, text2 = self.run_radar(R2, name="c2", history_dirs=[folder], feeds={"coindesk": [later]})
        self.assertTrue(any(src.get("carried") for s in self.full_stories(full2) for src in s.get("sources") or ()))
        stories = self.full_stories(full2)
        self.assertTrue(stories)
        self.assertEqual({s.get("publicOmit") for s in stories}, {"personRecord"})
        self.assertEqual(self.stories(public2), [])
        self.assertNotIn("brindle", text2.lower())

    def test_a_carried_omission_needs_no_text(self):
        full1, _p, _t = self.run_radar(R1, name="o1", feeds={"coindesk": [news_item(
            "Brindle raises $40 million in funding round", BUSINESS + "o1", "Brindle told followers he lost his savings.")]})
        for s in self.full_stories(full1):
            self.assertEqual(s.get("publicOmit"), "personRecord")
            for src in s.get("sources") or ():
                src["excerpt"] = "Brindle raised $40 million."     # the mark is the only evidence left
            s["facts"] = []
        folder = self.write_history(full1, "o1-live")
        full2, public2, text2 = self.run_radar(R2, name="o2", history_dirs=[folder], feeds={"coindesk": [news_item(
            "Brindle raises $40 million in funding round, filing shows", BUSINESS + "o2", "Brindle raised $40 million.")]})
        stories = self.full_stories(full2)
        self.assertTrue(stories)
        self.assertEqual({s.get("publicOmit") for s in stories}, {"personRecord"})
        self.assertEqual(self.stories(public2), [])
        self.assertNotIn("brindle", text2.lower())


if __name__ == "__main__":
    unittest.main()
