// Remotion entry point of SHORTKIT (dev tool; separate from the show's own entry). See README.md here.
// Render it through makeShort.ts: it copies the clips, narration and sound files into a temporary public folder.
import {registerRoot} from 'remotion';
import {KitRoot} from './Root';

registerRoot(KitRoot);
