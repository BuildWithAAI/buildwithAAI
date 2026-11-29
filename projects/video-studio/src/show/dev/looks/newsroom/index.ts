// Remotion entry point of the "network desk" news look (style frames; separate from the show's own entry).
//   npx remotion bundle src/show/dev/looks/newsroom/index.ts --out-dir=<dir>
//   npx remotion still <dir> NewsroomFrame <out.png> --props='{"frame":"two","topic":"neutral"}'
//       frame: two | anchor | graphic | badger | full      topic: neutral | hack | courts | launch | opsec
//       "stress": true swaps in a long headline (the text-fitting case)
//   npx remotion still <dir> NewsroomShort <out.png> --props='{"topic":"hack"}'
//       "shot": short | shortZoo | shortBadger
// Layout checks (pure, no render):  node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/looks/newsroom/checks.ts
import {registerRoot} from 'remotion';
import {NewsroomRoot} from './Root';

registerRoot(NewsroomRoot);
