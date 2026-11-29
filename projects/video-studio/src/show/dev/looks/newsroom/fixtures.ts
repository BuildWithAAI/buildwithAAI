/**
 * Fixture copy for the style frames. Everything here is MADE UP: the dev fixture story of
 * src/show/dev/fixtures/zoo-badger-demo ("FixtureSwap reports $4.2M drain", Example Wire) and invented matching
 * headlines for the other topics. No real outlet, company, person or price. Every still carries the badge below.
 */
import type {Topic} from '../../../studios/newsroom/backdrops/farData';

export const FIXTURE_BADGE = 'DEV FIXTURE · not real news';
export const CHANNEL = 'Zoodger News';
export const DATE_STRAP = 'Saturday, Nov 28 · Weekly brief';

export type Story = {
	/** The topic tag on the lower third. */
	tag: string;
	headline: string;
	source: string;
	/**
	 * Set on developing stories only: the owner's rule is a DEVELOPING label with its "as of" time. `asOfShort` is the
	 * time alone, for the headline strip (this broadcast's own day; the lower third always carries the full one).
	 */
	developing?: {label: string; asOf: string; asOfShort: string};
};

/** The developing flag carries the broadcast day's own "as of" time (the date strap says Saturday, Nov 28). */
export const STORIES: Record<Exclude<Topic, 'neutral'>, Story> = {
	hack: {tag: 'HACK', headline: 'FixtureSwap reports $4.2M drain', source: 'Example Wire', developing: {label: 'DEVELOPING', asOf: 'as of Nov 28, 08:00 UTC', asOfShort: 'as of 08:00 UTC'}},
	courts: {tag: 'COURTS', headline: 'Example Court sets hearing in FixtureCoin case', source: 'Example Wire'},
	launch: {tag: 'UPGRADE', headline: 'FixtureChain sets a date for its v2 upgrade', source: 'Example Wire'},
	opsec: {tag: 'OPSEC TIP', headline: 'Move your 2FA codes off text messages', source: 'Example Security Lab'},
};

export const STORY_ORDER: ReadonlyArray<Exclude<Topic, 'neutral'>> = ['hack', 'courts', 'launch', 'opsec'];

/** A headline about a quarter longer than the longest fixture (a Spanish dub's length): the text-fitting stress case. */
export const LONG_STORY: Story = {tag: 'TRIBUNALES', headline: 'El Tribunal Ejemplo fija la fecha de la audiencia del caso FixtureCoin', source: 'Example Wire'};

/** The fixture loss figures (the dev storyboard's rekt block): two outlets, never averaged. */
export const LOSS = {
	main: {usd: 4_200_000, display: '$4.2M', publisher: 'Example Wire'},
	alt: {usd: 4_500_000, display: '$4.5M', publisher: 'Example Security Lab'},
	sources: ['Example Wire', 'FixtureSwap', 'Example Security Lab'],
} as const;

/** A step of the "how it worked" diagram and the outlet that reported it. */
export type HowStep = {label: string; by: string};
/** The dev storyboard's diagram (scene s03): its four nodes, each with the fixture outlet its narration cites. */
export const HOW = {
	kicker: 'HOW IT WORKED',
	steps: [
		{label: 'Leaked deployer key', by: 'FixtureSwap'},
		{label: 'Pool contract upgraded', by: 'FixtureSwap'},
		{label: 'New address', by: 'Example Security Lab'},
		{label: 'Bridge to another network', by: 'Example Security Lab'},
	],
	sources: ['FixtureSwap', 'Example Security Lab'],
} as const;
