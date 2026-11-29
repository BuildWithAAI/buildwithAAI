/**
 * Fixture copy for the style frames. Everything here is made up: FixtureSwap and its figures come from the dev fixture
 * storyboard (src/show/dev/fixtures/zoo-badger-demo/storyboard.json, source "Example Wire"); the other stories are
 * invented to match it. No real outlet, company, person, court, network or price. Every still carries the badge
 * "DEV FIXTURE · not real news".
 *
 * The `neutral` story stands for every story whose topic has no picture of its own yet (here: company and industry
 * news): it airs on the NEUTRAL backdrop with its own topic tab.
 */
import type {DiagramKind} from '../../../types';
import type {TopicId} from '../../../studios/virtualset/backdrops';

export const CHANNEL_NAME = 'Zoodger News';
export const DEV_BADGE = 'DEV FIXTURE · not real news';
export const DATE_STRAP = 'Saturday, Nov 28 · Weekly brief';
export const AS_OF = 'as of Nov 28, 08:00 UTC';

export type Story = {
	topic: TopicId;
	/** The kicker tab over the headline: the topic in one or two words (set in capitals; it never contains a name). */
	kicker: string;
	/** Headline lines for the landscape lower third (one or two) and for the Short (two, so they stay large on a phone). */
	headline: string[];
	headlineShort: string[];
	source: string;
	developing: boolean;
};

export const STORIES: Record<TopicId, Story> = {
	neutral: {
		topic: 'neutral',
		kicker: 'INDUSTRY',
		headline: ['FixtureLabs opens a public', 'bug bounty programme'],
		headlineShort: ['FixtureLabs opens', 'a public bug bounty'],
		source: 'Example Wire',
		developing: false,
	},
	hack: {
		topic: 'hack',
		kicker: 'HACK',
		headline: ['FixtureSwap reports $4.2M drain'],
		headlineShort: ['FixtureSwap reports', '$4.2M drain'],
		source: 'Example Wire',
		developing: true,
	},
	courts: {
		topic: 'courts',
		kicker: 'COURTS',
		headline: ['Example Court sets hearing', 'in FixtureCoin case'],
		headlineShort: ['Example Court sets', 'FixtureCoin hearing'],
		source: 'Example Wire',
		developing: false,
	},
	launch: {
		topic: 'launch',
		kicker: 'UPGRADE',
		headline: ['FixtureChain sets a date', 'for its v2 network upgrade'],
		headlineShort: ['FixtureChain sets', 'v2 upgrade date'],
		source: 'Example Wire',
		developing: false,
	},
	opsec: {
		topic: 'opsec',
		kicker: 'OPSEC TIP',
		headline: ['Set a carrier PIN', 'to block SIM swaps'],
		headlineShort: ['Set a carrier PIN', 'to block SIM swaps'],
		source: 'Example Security Lab',
		developing: false,
	},
};

/** The "how it worked" wall graphic: the fixture storyboard's scene s03 (concept-level nodes, no code, no addresses). */
export const HOW_IT_WORKED: {title: string; note: string; kinds: DiagramKind[]; nodes: string[][]; links: string[][]; source: string} = {
	title: 'How it worked',
	note: 'Simplified concept',
	kinds: ['key', 'contract', 'wallet', 'bridge'],
	nodes: [
		['Leaked', 'deployer key'],
		['Pool contract', 'upgraded'],
		['New', 'address'],
		['Bridge to', 'another', 'network'],
	],
	// the storyboard's link labels ("used to upgrade", "funds out", "bridged"), broken to sit on top of their arrows
	links: [['used to', 'upgrade'], ['funds', 'out'], ['bridged']],
	source: 'FixtureSwap · Example Security Lab',
};

/** A caption page in the show's style (words from the fixture narration), only to show the caption lanes in use. */
export const CAPTION_FIXTURE = {lines: ['the figures may change'], spoken: 'figures'} as const;
