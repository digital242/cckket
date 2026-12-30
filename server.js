import { config } from './server/config.js';
import { migrate, pool } from './server/db.js';
import { createApp } from './server/app.js';
import { sweepPayments } from './server/payments.js';
import { cleanUp } from './server/security.js';

await migrate();
if (process.env.SEED_SAMPLES === 'yes') console.log(await (await import('./server/seed.js')).seed());
const server = createApp().listen(config.port, () => console.log(`Listening on ${config.port}. Payments: ${config.payProvider}. e-KYC: ${config.kycProvider}.`));
// Catches payments whose webhook never arrived.
const timer = setInterval(() => { sweepPayments().catch((e) => console.error('sweep', e.message)); cleanUp().catch((e) => console.error('cleanup', e.message)); }, 5 * 60e3);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { clearInterval(timer); server.close(() => pool.end().then(() => process.exit(0))); setTimeout(() => process.exit(0), 8000).unref(); });
