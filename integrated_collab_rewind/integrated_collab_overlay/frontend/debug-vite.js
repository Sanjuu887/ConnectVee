process.on('unhandledRejection', (reason, promise) => {
  console.log('UNHANDLED REJECTION DETAIL:');
  if (reason) {
    console.log("MESSAGE:", reason.message);
    console.log("STACK:", reason.stack);
    if (reason.errors) {
      console.log("ERRORS ITERATION:");
      for (const e of reason.errors) {
        console.log("--- error item ---");
        console.log("msg:", e.message);
        console.log("text:", e.text);
        console.log("location:", e.location);
        console.log("detail:", e.detail);
        if (e.detail?.stack) {
          console.log("detail stack:", e.detail.stack);
        }
      }
    }
  }
  process.exit(1);
});

import { createServer } from 'vite';

async function run() {
  const server = await createServer({
    configFile: './vite.config.js',
    server: {
      port: 5174,
      host: '0.0.0.0'
    }
  });
  await server.listen();
}

run();
