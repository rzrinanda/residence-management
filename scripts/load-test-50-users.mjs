import { createClient } from '@supabase/supabase-js';

const BASE_URL = process.env.LOAD_TEST_URL || 'http://127.0.0.1:4321';
const USER_COUNT = 50;
const STRESS_WAVES = Math.max(1, Number.parseInt(process.env.STRESS_WAVES || '1', 10) || 1);
const TEST_PASSWORD = 'LoadTest50!Users';
const SUPABASE_URL = process.env.PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const EMAIL_DOMAIN = process.env.AUTH_INTERNAL_EMAIL_DOMAIN || 'gvub-lcs.internal';

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in env');
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx]);
}

function summarizeLatencies(arr) {
  if (!arr.length) return { count: 0, min: 0, avg: 0, p50: 0, p95: 0, max: 0 };
  const sorted = [...arr].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    count: sorted.length,
    min: Math.round(sorted[0]),
    avg: Math.round(sum / sorted.length),
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    max: Math.round(sorted[sorted.length - 1]),
  };
}

function extractCookies(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const jar = new Map();
  for (const line of raw) {
    const firstPart = line.split(';')[0];
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx > 0) {
      const k = firstPart.slice(0, eqIdx).trim();
      const v = firstPart.slice(eqIdx + 1).trim();
      jar.set(k, v);
    }
  }
  return jar;
}

function mergeCookies(jar, res) {
  const next = extractCookies(res);
  for (const [k, v] of next.entries()) {
    if (v === '') jar.delete(k);
    else jar.set(k, v);
  }
}

function cookieHeader(jar) {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

const createdUserIds = [];
const createdHouseIds = [];

async function waitForServer(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/login`, { redirect: 'manual' });
      if (res.status === 200) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server at ${BASE_URL} did not become ready within ${timeoutMs}ms`);
}

async function provisionUsers() {
  console.log(`[setup] Provisioning ${USER_COUNT} temporary test users & houses (block Z99)...`);
  const t0 = performance.now();

  // Create 50 synthetic houses in block Z99 in one batch
  const houseRows = Array.from({ length: USER_COUNT }, (_, i) => ({
    block: 'Z99',
    house_number: i + 1,
    status: 'active',
    occupancy_type: 'owner',
  }));

  const { data: houses, error: hErr } = await admin
    .from('houses')
    .upsert(houseRows, { onConflict: 'block,house_number' })
    .select('id, house_number, display_label');

  if (hErr || !houses) {
    throw new Error(`Failed to provision test houses: ${hErr?.message}`);
  }
  houses.sort((a, b) => a.house_number - b.house_number);
  for (const h of houses) createdHouseIds.push(h.id);

  // Create 50 auth users in batches of 10 to avoid setup throttling
  const users = [];
  for (let batch = 0; batch < USER_COUNT; batch += 10) {
    const slice = Array.from({ length: Math.min(10, USER_COUNT - batch) }, (_, j) => batch + j);
    const created = await Promise.all(
      slice.map(async (idx) => {
        const nik = `999999999999${String(idx + 1).padStart(4, '0')}`;
        const email = `nik.${nik}@${EMAIL_DOMAIN}`;
        const house = houses[idx];
        const { data: authData, error: authErr } = await admin.auth.admin.createUser({
          email,
          password: TEST_PASSWORD,
          email_confirm: true,
        });
        if (authErr || !authData.user) {
          throw new Error(`Failed creating auth user ${idx + 1}: ${authErr?.message}`);
        }
        const uid = authData.user.id;
        createdUserIds.push(uid);

        const { error: pErr } = await admin.from('profiles').upsert({
          id: uid,
          role: 'user',
          nik,
          full_name: `LoadTest Warga ${idx + 1}`,
          phone: `08120000${String(idx + 1).padStart(4, '0')}`,
          kk_number: `999999999999${String(idx + 1).padStart(4, '0')}`,
          is_active: true,
        });
        if (pErr) throw new Error(`Profile upsert failed: ${pErr.message}`);

        await admin.from('houses').update({ head_of_household_id: uid }).eq('id', house.id);
        await admin.from('house_users').upsert({
          house_id: house.id,
          user_id: uid,
          member_role: 'head',
        });

        return { idx: idx + 1, nik, uid, houseId: house.id };
      }),
    );
    users.push(...created);
  }

  console.log(`[setup] Provisioned ${users.length} users in ${Math.round(performance.now() - t0)}ms.`);
  return users;
}

async function cleanup() {
  console.log(`[cleanup] Removing ${createdUserIds.length} temporary users and ${createdHouseIds.length} test houses...`);
  if (createdHouseIds.length > 0) {
    await admin.from('house_users').delete().in('house_id', createdHouseIds);
    await admin.from('houses').delete().in('id', createdHouseIds);
  }
  for (let i = 0; i < createdUserIds.length; i += 10) {
    const batch = createdUserIds.slice(i, i + 10);
    await Promise.all(
      batch.map(async (uid) => {
        await admin.from('profiles').delete().eq('id', uid);
        await admin.auth.admin.deleteUser(uid);
      }),
    );
  }
  console.log('[cleanup] Done.');
}

async function runVirtualUser(user) {
  const jar = new Map();
  const result = {
    idx: user.idx,
    loginOk: false,
    loginStatus: 0,
    loginLocation: '',
    loginMs: 0,
    pages: [],
    logoutOk: false,
    logoutMs: 0,
    error: null,
  };

  try {
    // 1. Concurrent Login
    const form = new FormData();
    form.set('login_type', 'user');
    form.set('nik', user.nik);
    form.set('password', TEST_PASSWORD);

    const tLogin = performance.now();
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { Origin: BASE_URL },
      body: form,
      redirect: 'manual',
    });
    result.loginMs = performance.now() - tLogin;
    result.loginStatus = loginRes.status;
    result.loginLocation = loginRes.headers.get('location') || '';
    mergeCookies(jar, loginRes);
    result.loginOk = loginRes.status === 303 && result.loginLocation === '/';
    result.prewarmedOnLogin = jar.has('gvub_ctx');

    if (!result.loginOk) {
      return result;
    }

    // 2. Browse key resident pages concurrently across STRESS_WAVES waves
    const routes = ['/', '/pembayaran', '/kas', '/kesepakatan', '/logistik', '/profil', '/riwayat', '/pengurus'];
    let ctxCookieSeen = jar.has('gvub_ctx');
    for (let wave = 0; wave < STRESS_WAVES; wave++) {
      for (const route of routes) {
        const tPage = performance.now();
        const res = await fetch(`${BASE_URL}${route}`, {
          method: 'GET',
          headers: { Cookie: cookieHeader(jar) },
          redirect: 'manual',
        });
        const html = await res.text();
        const ms = performance.now() - tPage;
        mergeCookies(jar, res);
        if (jar.has('gvub_ctx')) ctxCookieSeen = true;
        const ok = res.status === 200 && html.includes('GVUB LCS');
        result.pages.push({ route, status: res.status, ms, ok, bytes: html.length });
      }
    }
    result.ctxCookieSeen = ctxCookieSeen;

    // 3. Logout
    const tLogout = performance.now();
    const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Origin: BASE_URL,
        Cookie: cookieHeader(jar),
      },
      redirect: 'manual',
    });
    result.logoutMs = performance.now() - tLogout;
    result.logoutOk = logoutRes.status === 303;
  } catch (err) {
    result.error = err instanceof Error ? err.message : String(err);
  }

  return result;
}

async function main() {
  try {
    await waitForServer();
    const users = await provisionUsers();

    // Warm up 1 anonymous GET /login
    await fetch(`${BASE_URL}/login`);

    console.log(`\n[load-test] Launching ${USER_COUNT} concurrent users simultaneously...`);
    const tBurstStart = performance.now();
    const results = await Promise.all(users.map((u) => runVirtualUser(u)));
    const totalBurstMs = performance.now() - tBurstStart;

    const loginOkCount = results.filter((r) => r.loginOk).length;
    const loginLatencies = results.map((r) => r.loginMs);
    const loginFailures = results.filter((r) => !r.loginOk);

    const routeMap = new Map();
    let totalPageReqs = 0;
    let totalPageOk = 0;
    for (const r of results) {
      for (const p of r.pages) {
        totalPageReqs++;
        if (p.ok) totalPageOk++;
        if (!routeMap.has(p.route)) routeMap.set(p.route, { ok: 0, fail: 0, ms: [] });
        const entry = routeMap.get(p.route);
        if (p.ok) entry.ok++;
        else entry.fail++;
        entry.ms.push(p.ms);
      }
    }

    const logoutOkCount = results.filter((r) => r.logoutOk).length;
    const ctxCookieCount = results.filter((r) => r.ctxCookieSeen).length;
    const prewarmedCount = results.filter((r) => r.loginOk && r.prewarmedOnLogin).length;
    const logoutLatencies = results.filter((r) => r.logoutMs > 0).map((r) => r.logoutMs);
    const totalHttpRequests = USER_COUNT + totalPageReqs + logoutOkCount;

    console.log('\n================ 50 CONCURRENT USERS REPORT ================');
    console.log(`Stress Waves         : ${STRESS_WAVES}`);
    console.log(`Total Burst Duration : ${(totalBurstMs / 1000).toFixed(2)}s`);
    console.log(`Total HTTP Requests  : ${totalHttpRequests}`);
    console.log(`Throughput           : ${(totalHttpRequests / (totalBurstMs / 1000)).toFixed(1)} req/s`);
    console.log(`Session Cache Cookie : ${ctxCookieCount}/${loginOkCount} active users (pre-warmed on login: ${prewarmedCount}/${loginOkCount})`);
    console.log(`\n[1] Login (${USER_COUNT} simultaneous POST /api/auth/login)`);
    console.log(`    Success : ${loginOkCount}/${USER_COUNT} (${((loginOkCount / USER_COUNT) * 100).toFixed(1)}%)`);
    console.log(`    Latency :`, JSON.stringify(summarizeLatencies(loginLatencies)));
    if (loginFailures.length > 0) {
      console.log('    Failures sample:', loginFailures.slice(0, 5).map((f) => ({
        idx: f.idx,
        status: f.loginStatus,
        loc: f.loginLocation,
        err: f.error,
      })));
    }

    console.log(`\n[2] Authenticated App Usage (${totalPageReqs} SSR page requests across 8 routes)`);
    console.log(`    Success : ${totalPageOk}/${totalPageReqs} (${totalPageReqs ? ((totalPageOk / totalPageReqs) * 100).toFixed(1) : 0}%)`);
    for (const [route, stats] of routeMap.entries()) {
      console.log(`    ${route.padEnd(14)} ok=${stats.ok}/${stats.ok + stats.fail}  ${JSON.stringify(summarizeLatencies(stats.ms))}`);
    }

    console.log(`\n[3] Logout (${USER_COUNT} POST /api/auth/logout)`);
    console.log(`    Success : ${logoutOkCount}/${USER_COUNT}`);
    console.log(`    Latency :`, JSON.stringify(summarizeLatencies(logoutLatencies)));
    console.log('============================================================\n');
  } finally {
    await cleanup();
  }
}

main().catch((err) => {
  console.error('[load-test] Fatal error:', err);
  process.exit(1);
});
