// Remotion entry point of the SHOW OVERLAY (dev tool; separate from the show's own entry). See README.md here.
// Use render.ts (it copies the clips into a temporary public folder); by hand the clips must already be in public/.
import {registerRoot} from 'remotion';
import {OverlayRoot} from './Root';

registerRoot(OverlayRoot);
