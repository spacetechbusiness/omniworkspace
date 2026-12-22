import { fileURLToPath } from 'node:url';
import { createApp, findWebDir } from './app.js';

const port = Number(process.env.PORT || 8787);

// The full app on the same service: WEB_DIR, else the Render build (npm run build:render),
// else a default build. Without one, the service is the API alone.
const web = (dir) => fileURLToPath(new URL(`../../web/${dir}/`, import.meta.url));
const webDir = process.env.WEB_DIR === 'none' ? null : findWebDir([process.env.WEB_DIR, web('dist-render'), web('dist')]);

const app = createApp({ webDir });
const server = app.listen(port, () => console.log(`omniworkspace listening on :${port}${webDir ? ` (web app from ${webDir})` : ' (API only: no built web app found)'}`));

const stop = () => server.close(() => process.exit(0));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
