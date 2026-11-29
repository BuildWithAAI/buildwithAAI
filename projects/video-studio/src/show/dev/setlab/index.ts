// Remotion entry point of the SET LAB (dev tool; separate from the show's own entry). See README.md here.
//   npx remotion still src/show/dev/setlab/index.ts SetLab out.png --props='{"design":"a","camera":"wide"}'
//   npx remotion render src/show/dev/setlab/index.ts SetLab out.mp4 --concurrency 2 --props='{"design":"a","camera":"wide","clip":true}'
import {registerRoot} from 'remotion';
import {SetLabRoot} from './Root';

registerRoot(SetLabRoot);
