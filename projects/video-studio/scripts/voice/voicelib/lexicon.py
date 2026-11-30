"""Channel pronunciation lexicon (added 2026-11-24, VCD fix), applied to each written token before G2P.

espeak-ng misreads the channel's core vocabulary: "memecoins" as MEM-ih-coins (mˈɛmɪkˌɔɪnz), "DeFi" as "də fˌaɪ",
"CEX" as "sex", "KOL"/"KOLs" as "call", and "Pump.fun" as "pump. fun" (a sentence break). Each entry maps a written
form (matched case-insensitively, as a whole token without its punctuation) to what Kokoro should say; captions keep
the written form. A {display|spoken} pair in the storyboard still wins for one-off cases.

Spanish and Portuguese entries are spoken respellings for espeak's es (Castilian) and pt-br voices, the same ones the
dub sheets use: machine-made, like every translation, and listed for the native reviewer (scripts/dub glossary).
"""

PRONUNCIATIONS: dict[str, dict[str, str]] = {
    "en": {
        "memecoin": "meme coin",
        "memecoins": "meme coins",
        "defi": "dee fye",
        "cex": "C E X",
        "cexes": "C E X's",
        "kol": "K O L",
        "kols": "K O L's",
        "pump.fun": "Pump dot fun",
        "dexes": "dexes",
        "nfts": "N F T's",
        "ath": "all time high",
        "dyor": "D Y O R",
        "kyc": "K Y C",
        "aml": "Ay M L",
        "degen": "dee jen",
        "degens": "dee jens",
        # 2026-11-29 (weekly pilot, voice producer): espeak keeps the dot inside "rekt.news", Kokoro reads it as a
        # sentence mark, and the take adds a 250 ms sentence pause mid-name (as with Pump.fun);
        # "DefiLlama" came out "dih-fee llama" (the house reading of DeFi is "dee fye"); "SAFU" came out "SAH-foo"
        # (Binance's fund name is said "safe-oo"). "THORChain" was already read "thor chain"; spelling it as two words
        # only lets the word aligner see both words (a coincidental 1:1 token count had shifted six captions).
        "rekt.news": "rekt dot news",
        "defillama": "dee fye llama",
        "defillama's": "dee fye llama's",
        "safu": "say foo",
        "thorchain": "thor chain",
        # 2026-11-29 (weekly pilot r4 voice): espeak already reads "CoinDesk" as two words (kˈɔɪn dˈɛsk); spelling it so
        # keeps the audio the same and stops a coincidental 1:1 token count in s14 ("do not" and "of a" merge, CoinDesk
        # splits twice) that shifted about 30 captions by one word.
        "coindesk": "coin desk",
    },
    # es / pt-br: the dub glossary's single-word respellings (scripts/dub/lib/glossary.ts RESPELL), so a dub that forgets
    # the {term|spoken} markup is still read the same way (espeak es said "memecoins" as me-ME-coins).
    "es": {
        "on-chain": "onchéin",
        "pump.fun": "Pamp punto fan",
        "memecoin": "mimcoin",
        "memecoins": "mimcoins",
        "coingecko": "Coin Guecko",
        "bubblemaps": "Bábol maps",
    },
    "pt-br": {
        "on-chain": "onchêin",
        "pump.fun": "Pâmp ponto fân",
        "memecoin": "mímcoin",
        "memecoins": "mímcoins",
        "coingecko": "Côin Guéco",
        "bubblemaps": "Bâbou maps",
    },
    "it": {
        "pump.fun": "Pamp punto fan",
    },
    "hi": {},
}


def match_case(written: str, spoken: str) -> str:
    """Keep a capital at the start of a sentence: "Memecoins" -> "Meme coins"."""
    if written[:1].isupper() and spoken[:1].islower():
        return spoken[:1].upper() + spoken[1:]
    return spoken
