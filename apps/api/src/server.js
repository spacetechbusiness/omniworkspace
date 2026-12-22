import { createApp } from './app.js';

const port = Number(process.env.PORT || 8787);
const app = createApp();
const server = app.listen(port, () => console.log(`omniworkspace-api listening on :${port}`));

const stop = () => server.close(() => process.exit(0));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
