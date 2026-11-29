// Remotion entry point of the "network desk" news look (style frames; separate from the show's own entry).
//   npx remotion bundle src/show/dev/looks/newsroom/index.ts --out-dir=<dir>
//   npx remotion still <dir> NewsroomFrame <out.png> --props='{"frame":"two","topic":"neutral"}'
//       frame: two | anchor | graphic | badger | full      topic: neutral | hack | courts | launch | opsec
//       "stress": true swaps in a long headline (the text-fitting case)
//   npx remotion still <dir> NewsroomShort <out.png> --props='{"topic":"hack"}'
//       "shot": short | shortZoo | shortBadger
// Layout checks: the set moved to src/show/studios/newsroom (problems() in checks.ts; tests/studio-newsroom.test.ts).
import {registerRoot} from 'remotion';
import {NewsroomRoot} from './Root';

registerRoot(NewsroomRoot);
