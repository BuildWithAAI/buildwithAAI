/**
 * Fixture copy for the style frames. EVERYTHING here is made up: the outlets ("Example Wire", "Example Security Lab"),
 * the companies ("FixtureSwap", "FixtureCoin", "FixtureChain") and every headline. The hack story is the dev fixture
 * of src/show/dev/fixtures/zoo-badger-demo/storyboard.json; the other three headlines are invented to match it.
 * Every still carries the badge DEV_BADGE. The channel's name is the branding kit's (CHANNEL_IDENTITY).
 */
import {CHANNEL_IDENTITY} from '../../../../branding/tokens';
import type {DiagramKind} from '../../../types';
import type {IconName} from './icons';
import type {Topic} from './tokens';

export const CHANNEL: string = CHANNEL_IDENTITY['zoora-security'].name;
export const DEV_BADGE = 'DEV FIXTURE · not real news';
export const DATE_STRAP = 'Saturday, Nov 28 · Weekly brief';
/** The date alone, for the Short's masthead under the channel name. */
export const DATE_SHORT = 'Saturday, Nov 28';
export const AS_OF = 'as of Nov 28, 08:00 UTC';

export type Story = {
	topic: Exclude<Topic, 'neutral'>;
	/** The topic tab of the lower third and the chip in the status strip. */
	tab: string;
	chip: string;
	/** The headline as one string: the lower third fits it (one line, else two, else smaller). */
	headline: string;
	/** Optional editor's line breaks for the two-line setting (the fitter only shrinks them). */
	lines?: string[];
	source: string;
	developing: boolean;
	/** The lower third's icon. */
	icon: IconName;
};

export const STORIES: Record<Story['topic'], Story> = {
	hack: {topic: 'hack', tab: 'HACK', chip: 'HACK', headline: 'FixtureSwap reports $4.2M drain', source: 'Example Wire', developing: true, icon: 'lockOpen'},
	courts: {topic: 'courts', tab: 'COURTS', chip: 'COURTS', headline: 'Example Court sets hearing in FixtureCoin case', lines: ['Example Court sets hearing', 'in FixtureCoin case'], source: 'Example Wire', developing: false, icon: 'gavel'},
	launch: {topic: 'launch', tab: 'LAUNCH', chip: 'LAUNCH', headline: 'FixtureChain sets a date for its v2 upgrade', lines: ['FixtureChain sets a date', 'for its v2 upgrade'], source: 'Example Wire', developing: false, icon: 'blocks'},
	opsec: {topic: 'opsec', tab: 'OPSEC TIP', chip: 'OPSEC', headline: 'Keep your recovery phrase off your phone', lines: ['Keep your recovery phrase', 'off your phone'], source: 'Example Security Lab', developing: false, icon: 'shield'},
};

/** The hack headline's break in the Short (two lines in the narrow frame). */
export const HACK_SHORT_LINES = ['FixtureSwap reports', '$4.2M drain'];

/**
 * A test story (not a deliverable): a headline and a source that are too long for one line, to prove that the lower
 * third wraps and shrinks inside its width and that the status strip shortens the headline, never the source.
 */
export const STRESS: Story = {
	topic: 'courts',
	tab: 'COURTS',
	chip: 'COURTS',
	headline: 'Example Appeals Court agrees to hear FixtureCoin holders in the reserve case',
	source: 'Example Wire · Example Court Reporter',
	developing: true,
	icon: 'gavel',
};

/** The broadcast's running order: the status strip shows where we are and what is next. */
export const RUNDOWN: Array<Story['topic']> = ['hack', 'courts', 'launch', 'opsec'];

/**
 * What the small monitors show for each topic: nine supporting motifs. The left column takes the first three (the
 * anchor shot's), the right columns the next six, the crown row the last three and the first three.
 */
export const MOTIFS: Record<Topic, IconName[]> = {
	neutral: ['shield', 'nodes', 'lockClosed', 'key', 'signal', 'checklist', 'wallet', 'contract', 'phone'],
	hack: ['lockOpen', 'alert', 'key', 'funds', 'contract', 'wallet', 'bridge', 'site', 'nodes'],
	courts: ['gavel', 'scales', 'contract', 'calendar', 'exchange', 'approval', 'checklist', 'message', 'signal'],
	launch: ['blocks', 'nodes', 'plugin', 'calendar', 'checklist', 'agent', 'contract', 'signal', 'bridge'],
	opsec: ['shield', 'lockClosed', 'key', 'phone', 'checklist', 'message', 'wallet', 'site', 'alert'],
};

/** "How it worked" for the hack story (the fixture's own nodes, links and icons; a concept, never a how-to). */
export const HOW_IT_WORKED: {title: string; note: string; nodes: Array<{label: string; icon: DiagramKind; link?: string}>; sources: string[]} = {
	title: 'How it worked',
	note: 'Simplified concept',
	nodes: [
		{label: 'Leaked deployer key', icon: 'key', link: 'used to upgrade'},
		{label: 'Pool contract upgraded', icon: 'contract', link: 'funds out'},
		{label: 'New address', icon: 'wallet', link: 'bridged'},
		{label: 'Bridge to another network', icon: 'bridge'},
	],
	sources: ['FixtureSwap', 'Example Security Lab'],
};

/** A sample caption page for the Short's caption proof (the show's own caption plate, src/show/captions). */
export const CAPTION_SAMPLE = 'FixtureSwap says attackers drained $4.2M';
