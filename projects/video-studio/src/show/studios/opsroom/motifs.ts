/**
 * What the small monitors show for each topic: nine supporting motifs (design data, moved out of the look's fixture
 * file). The left column takes the first three (the anchor shot's), the right columns the next six, the crown row the
 * last three and the first three. Record<TopicId, ...>: a new topic in TOPIC_IDS does not typecheck until it has its
 * nine motifs.
 */
import type {TopicId} from '../../studio/types.ts';
import type {IconName} from './icons';

export const MOTIFS: Record<TopicId, IconName[]> = {
	neutral: ['shield', 'nodes', 'lockClosed', 'key', 'signal', 'checklist', 'wallet', 'contract', 'phone'],
	hack: ['lockOpen', 'alert', 'key', 'funds', 'contract', 'wallet', 'bridge', 'site', 'nodes'],
	courts: ['gavel', 'scales', 'contract', 'calendar', 'exchange', 'approval', 'checklist', 'message', 'signal'],
	launch: ['blocks', 'nodes', 'plugin', 'calendar', 'checklist', 'agent', 'contract', 'signal', 'bridge'],
	opsec: ['shield', 'lockClosed', 'key', 'phone', 'checklist', 'message', 'wallet', 'site', 'alert'],
};
