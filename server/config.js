const e = process.env, prod = e.NODE_ENV === 'production';
export const FEE = 350;
export const config = {
  prod, port: +(e.PORT || 3000), baseUrl: (e.BASE_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  db: { host: e.DB_HOST || '127.0.0.1', port: +(e.DB_PORT || 3306), database: e.DB_NAME || 'kcc', user: e.DB_USER || 'kcc', password: e.DB_PASSWORD || '' },
  appKey: e.APP_KEY || '', setupToken: e.SETUP_TOKEN || '',
  payProvider: e.PAY_PROVIDER || 'test', kycProvider: e.KYC_PROVIDER || 'test',
  cashfree: {
    live: e.CASHFREE_ENV === 'production',
    host: e.CASHFREE_HOST || (e.CASHFREE_ENV === 'production' ? 'https://api.cashfree.com' : 'https://sandbox.cashfree.com'),
    pg: [e.CASHFREE_PG_ID, e.CASHFREE_PG_SECRET], kyc: [e.CASHFREE_KYC_ID, e.CASHFREE_KYC_SECRET],
  },
  trustProxy: +(e.TRUST_PROXY ?? 1),
};
const problems = [];
const known = ['test', 'cashfree'];
if (!/^[0-9a-f]{64}$/i.test(config.appKey)) problems.push('APP_KEY must be 64 hex characters (openssl rand -hex 32).');
if (config.setupToken && config.setupToken.length < 24) problems.push('SETUP_TOKEN must be at least 24 characters.');
if (!known.includes(config.payProvider) || !known.includes(config.kycProvider)) problems.push('PAY_PROVIDER and KYC_PROVIDER must be "test" or "cashfree".');
if (config.payProvider === 'cashfree' && !config.cashfree.pg.every(Boolean)) problems.push('CASHFREE_PG_ID and CASHFREE_PG_SECRET are missing.');
if (config.kycProvider === 'cashfree' && !config.cashfree.kyc.every(Boolean)) problems.push('CASHFREE_KYC_ID and CASHFREE_KYC_SECRET are missing.');
if (prod && !config.baseUrl.startsWith('https://')) problems.push('BASE_URL must start with https:// in production.');
if (prod && e.ALLOW_TEST_PROVIDERS !== 'yes' && (config.payProvider === 'test' || config.kycProvider === 'test' || !config.cashfree.live)) problems.push('Test or sandbox providers are switched on in production. Use live Cashfree, or set ALLOW_TEST_PROVIDERS=yes for a preview site.');
if (problems.length) { console.error('Cannot start:\n- ' + problems.join('\n- ')); process.exit(1); }
