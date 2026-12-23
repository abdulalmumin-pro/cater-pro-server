require('dotenv').config();
const { MongoClient, ObjectId } = require('mongodb');

const CLIENT = 'http://localhost:3000';
const API = (process.env.QA_API_BASE || 'http://localhost:8000') + '/api';
const ts = Date.now();
const PASSWORD = 'QaPassw0rd!123';
const emails = {
  customer: `qa.customer.${ts}@example.com`,
  other: `qa.other.${ts}@example.com`,
  manager: `qa.manager.${ts}@example.com`,
  admin: `qa.admin.${ts}@example.com`,
  createdManager: `qa.created.manager.${ts}@example.com`,
};
const ids = { users: [], managers: [], packages: [], bookings: [], payments: [], reviews: [] };
const results = [];
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`);
}
function short(v) {
  if (v === undefined) return 'undefined';
  if (typeof v === 'string') return v.length > 220 ? v.slice(0, 220) + '...' : v;
  try { const s = JSON.stringify(v); return s.length > 300 ? s.slice(0, 300) + '...' : s; } catch { return String(v); }
}
async function http(url, opts = {}) {
  const headers = { Origin: CLIENT, ...(opts.headers || {}) };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.cookie) headers.Cookie = opts.cookie;
  let body;
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let res;
  try {
    res = await fetch(url, { method: opts.method || 'GET', headers, body, redirect: 'manual' });
  } catch (e) {
    return { status: 0, body: { error: String(e) }, cookies: [], text: String(e) };
  }
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  return { status: res.status, body: json ?? text, cookies: setCookies, text };
}
function cookieHeaderFrom(res) {
  return res.cookies.map(c => c.split(';')[0]).filter(Boolean).join('; ');
}
async function signUp(email, name) {
  const r = await http(`${CLIENT}/api/auth/sign-up/email`, {
    method: 'POST',
    body: { name, email, password: PASSWORD },
  });
  return { r, cookie: cookieHeaderFrom(r), user: r.body && r.body.user };
}
async function signIn(email) {
  const r = await http(`${CLIENT}/api/auth/sign-in/email`, {
    method: 'POST',
    body: { email, password: PASSWORD },
  });
  return { r, cookie: cookieHeaderFrom(r), user: r.body && r.body.user };
}
async function getToken(cookie) {
  const r = await http(`${CLIENT}/api/auth/token`, { cookie });
  return { r, token: r.body && r.body.token };
}
function userFilter(id) {
  if (!id || typeof id !== 'string') throw new Error('userFilter requires a user id');
  const or = [{ id }, { _id: id }];
  if (/^[a-f\d]{24}$/i.test(id)) or.push({ _id: new ObjectId(id) });
  return { $or: or };
}
function orOrNever(conditions) {
  return conditions.length ? { $or: conditions } : { _id: { $in: [] } };
}

(async () => {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const appDb = client.db(process.env.MONGODB_APP_DB || undefined);
  const authDb = client.db(process.env.MONGODB_DB || 'caterpro');
  const usersCol = authDb.collection('user');
  const sessionsCol = authDb.collection('session');
  const accountsCol = authDb.collection('account');

  let roles = {};
  try {
    // ---------- Sign up / auth ----------
    const c1 = await signUp(emails.customer, 'QA Customer');
    check('signup customer returns 200/201', [200, 201].includes(c1.r.status), `status=${c1.r.status}`);
    check('signup sets session cookie', c1.cookie.includes('better-auth.session_token') || c1.cookie.length > 0, `cookies=${c1.r.cookies.length}`);
    const c1Id = c1.user && (c1.user.id || c1.user._id);
    check('signup user has id', Boolean(c1Id), `id=${short(c1Id)}`);
    if (c1Id) ids.users.push(c1Id);
    check('default role is customer', c1.user && c1.user.role === 'customer', `role=${short(c1.user && c1.user.role)}`);

    const dup = await signUp(emails.customer, 'QA Customer Dup');
    check('duplicate email signup rejected (4xx)', dup.r.status >= 400 && dup.r.status < 500, `status=${dup.r.status} body=${short(dup.r.body)}`);

    const badLogin = await http(`${CLIENT}/api/auth/sign-in/email`, { method: 'POST', body: { email: emails.customer, password: 'WrongPassword!' } });
    check('wrong password rejected (4xx)', badLogin.status >= 400 && badLogin.status < 500, `status=${badLogin.status}`);

    const login = await signIn(emails.customer);
    check('sign-in customer works', login.r.status === 200 && login.cookie.length > 0, `status=${login.r.status}`);
    const c1Cookie = login.cookie || c1.cookie;
    const c1Token = (await getToken(c1Cookie)).token;
    check('Better Auth JWT token issued for customer', typeof c1Token === 'string' && c1Token.split('.').length === 3);

    const o = await signUp(emails.other, 'QA Other Customer');
    const oId = o.user && (o.user.id || o.user._id);
    if (oId) ids.users.push(oId);
    const oToken = (await getToken(o.cookie)).token;
    const oCookie = o.cookie;
    check('second customer created', Boolean(oId && oToken));

    const m = await signUp(emails.manager, 'QA Manager');
    const mId = m.user && (m.user.id || m.user._id);
    if (mId) ids.users.push(mId);
    const mCookie = m.cookie;
    const mOldToken = (await getToken(mCookie)).token;
    check('manager-auth user created', Boolean(mId && mCookie));

    const a = await signUp(emails.admin, 'QA Admin');
    const aId = a.user && (a.user.id || a.user._id);
    if (aId) ids.users.push(aId);
    const aCookie = a.cookie;
    check('admin-auth user created', Boolean(aId && aCookie));

    // Promote manager and admin directly in auth DB (tests live role enforcement)
    await usersCol.updateOne(userFilter(mId), { $set: { role: 'manager', updatedAt: new Date() } });
    await usersCol.updateOne(userFilter(aId), { $set: { role: 'admin', updatedAt: new Date() } });
    roles = { c1Id, oId, mId, aId };

    const managerDoc = {
      _id: new ObjectId(),
      userId: mId,
      id: mId,
      name: 'QA Manager',
      email: emails.manager,
      phone: '+8801700000000',
      image: '',
      businessName: 'QA Catering Co',
      businessDescription: 'Automated QA test catering business.',
      address: 'Dhaka, Bangladesh',
      city: 'Dhaka',
      area: 'Gulshan',
      website: '',
      role: 'manager',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await appDb.collection('managers').insertOne(managerDoc);
    ids.managers.push(managerDoc._id);

    const mLogin = await signIn(emails.manager);
    const mToken = (await getToken(mLogin.cookie || mCookie)).token;
    const mFreshCookie = mLogin.cookie || mCookie;
    const aLogin = await signIn(emails.admin);
    const aToken = (await getToken(aLogin.cookie || aCookie)).token;
    const aFreshCookie = aLogin.cookie || aCookie;
    check('role promotion yields usable manager/admin tokens', Boolean(mToken && aToken), `m=${mLogin.r.status} a=${aLogin.r.status}`);

    // Live role change: token minted BEFORE promotion should now resolve manager role.
    const liveRole = await http(`${API}/manager/stats`, { token: mOldToken });
    check('live role change effective for existing token (manager stats 200)', liveRole.status === 200, `status=${liveRole.status}`);

    // ---------- Public catalog ----------
    const all = await http(`${API}/packages?limit=5&page=1`);
    check('packages list 200 with pagination metadata', all.status === 200 && all.body.success === true && Array.isArray(all.body.data) && all.body.data.length === 5 && typeof all.body.total === 'number', `status=${all.status} total=${all.body.total} totalPages=${all.body.totalPages}`);
    const total = all.body.total;

    const search = await http(`${API}/packages?search=Wedding&limit=50`);
    const searchItems = search.body.data || [];
    check('packages search by name (Wedding)', search.status === 200 && searchItems.length > 0 && searchItems.every(p => /wedding/i.test(p.name)), `count=${searchItems.length}`);

    const cats = await http(`${API}/categories`);
    const catList = cats.body.data || [];
    check('categories list 200 (non-empty)', cats.status === 200 && catList.length > 0, `count=${catList.length}`);
    const catId = catList[0] && (catList[0]._id || catList[0].id);

    const catFilter = await http(`${API}/packages?category=${encodeURIComponent(catId)}&limit=50`);
    const catItems = catFilter.body.data || [];
    check('packages filter by category', catFilter.status === 200 && catItems.length > 0 && catItems.every(p => String(p.categoryId) === String(catId) || (p.category && String(p.category._id || p.category.id) === String(catId))), `count=${catItems.length}`);

    const range = await http(`${API}/packages?minPrice=1000&maxPrice=1500&limit=50`);
    const rangeItems = range.body.data || [];
    check('packages filter by price range', range.status === 200 && rangeItems.length > 0 && rangeItems.every(p => p.pricePerPerson >= 1000 && p.pricePerPerson <= 1500), `count=${rangeItems.length}`);

    const asc = await http(`${API}/packages?sort=price_asc&limit=50`);
    const ascPrices = (asc.body.data || []).map(p => p.pricePerPerson);
    check('packages sort price_asc', asc.status === 200 && ascPrices.length > 1 && ascPrices.every((v, i) => i === 0 || ascPrices[i - 1] <= v), `prices=${ascPrices.slice(0, 5).join(',')}`);
    const desc = await http(`${API}/packages?sort=price_desc&limit=50`);
    const descPrices = (desc.body.data || []).map(p => p.pricePerPerson);
    check('packages sort price_desc', desc.status === 200 && descPrices.length > 1 && descPrices.every((v, i) => i === 0 || descPrices[i - 1] >= v), `prices=${descPrices.slice(0, 5).join(',')}`);

    const page2 = await http(`${API}/packages?page=2&limit=5`);
    check('packages pagination page 2', page2.status === 200 && page2.body.page === 2 && page2.body.data.length === Math.min(5, Math.max(0, total - 5)), `page=${page2.body.page} count=${(page2.body.data || []).length}`);

    const badRange = await http(`${API}/packages?minPrice=2000&maxPrice=1000`);
    check('packages invalid price range rejected (400)', badRange.status === 400, `status=${badRange.status}`);

    const featured = await http(`${API}/packages/featured`);
    check('featured packages endpoint 200', featured.status === 200 && Array.isArray(featured.body.data), `count=${(featured.body.data || []).length}`);

    const firstPkgId = (all.body.data[0]._id || all.body.data[0].id);
    const pkgDetail = await http(`${API}/packages/${firstPkgId}`);
    check('package detail endpoint 200 with manager/menu info', pkgDetail.status === 200 && pkgDetail.body.data && Array.isArray(pkgDetail.body.data.menuItems) && pkgDetail.body.data.manager !== undefined, `keys=${Object.keys(pkgDetail.body.data || {}).join(',')}`);
    const pkgReviews = await http(`${API}/packages/${firstPkgId}/reviews`);
    check('package reviews endpoint 200', pkgReviews.status === 200, `status=${pkgReviews.status}`);

    // ---------- Profile ----------
    const profGet = await http(`${API}/profile`, { token: c1Token });
    check('GET /profile customer 200', profGet.status === 200 && profGet.body.data && profGet.body.data.email === emails.customer, `status=${profGet.status}`);
    const profPatch = await http(`${API}/profile`, { method: 'PATCH', token: c1Token, body: { name: 'QA Customer Updated', phone: '+8801711111111', image: 'https://example.com/avatar.png', role: 'admin', isActive: false } });
    check('PATCH /profile updates name/phone/image', profPatch.status === 200 && profPatch.body.data.name === 'QA Customer Updated' && profPatch.body.data.phone === '+8801711111111', `status=${profPatch.status} body=${short(profPatch.body)}`);
    const dbC1 = await usersCol.findOne(userFilter(c1Id));
    check('profile PATCH cannot escalate role/isActive', dbC1 && dbC1.role === 'customer' && dbC1.isActive !== false, `role=${dbC1 && dbC1.role} active=${dbC1 && dbC1.isActive}`);
    const profBad = await http(`${API}/profile`, { method: 'PATCH', token: c1Token, body: { name: '' } });
    check('PATCH /profile rejects empty name (400)', profBad.status === 400, `status=${profBad.status}`);
    const profEmpty = await http(`${API}/profile`, { method: 'PATCH', token: c1Token, body: {} });
    check('PATCH /profile rejects empty payload (400)', profEmpty.status === 400, `status=${profEmpty.status}`);

    // ---------- RBAC ----------
    const custMgrStats = await http(`${API}/manager/stats`, { token: c1Token });
    check('customer blocked from manager stats (403)', custMgrStats.status === 403, `status=${custMgrStats.status}`);
    const custAdminStats = await http(`${API}/admin/stats`, { token: c1Token });
    check('customer blocked from admin stats (403)', custAdminStats.status === 403, `status=${custAdminStats.status}`);
    const custAdminTx = await http(`${API}/admin/transactions`, { token: c1Token });
    check('customer blocked from admin transactions (403)', custAdminTx.status === 403, `status=${custAdminTx.status}`);
    const nextAdminAsCustomer = await http(`${CLIENT}/api/admin/managers`, { cookie: c1Cookie });
    check('customer blocked from Next /api/admin (403)', nextAdminAsCustomer.status === 403, `status=${nextAdminAsCustomer.status}`);
    const noAuth = await http(`${API}/profile`);
    check('missing token rejected (401)', noAuth.status === 401, `status=${noAuth.status}`);
    const badAuth = await http(`${API}/profile`, { token: 'not-a-jwt' });
    check('invalid token rejected (401)', badAuth.status === 401, `status=${badAuth.status}`);

    await usersCol.updateOne(userFilter(oId), { $set: { isActive: false, updatedAt: new Date() } });
    const inactiveExpress = await http(`${API}/profile`, { token: oToken });
    check('inactive account blocked on Express (403)', inactiveExpress.status === 403, `status=${inactiveExpress.status}`);
    await usersCol.updateOne(userFilter(oId), { $set: { isActive: true, updatedAt: new Date() } });

    await usersCol.updateOne(userFilter(aId), { $set: { isActive: false, updatedAt: new Date() } });
    const inactiveAdminNext = await http(`${CLIENT}/api/admin/managers`, { cookie: aFreshCookie });
    check('inactive admin blocked on Next admin API (403)', inactiveAdminNext.status === 403, `status=${inactiveAdminNext.status}`);
    await usersCol.updateOne(userFilter(aId), { $set: { isActive: true, updatedAt: new Date() } });

    // ---------- AI ----------
    const aiRes = await http(`${API}/ai/chat`, { method: 'POST', body: { messages: [{ role: 'user', content: 'Recommend a wedding catering package under 2000 per person in Dhaka and mention its real price.' }] } });
    const aiText = aiRes.body && (aiRes.body.data && (aiRes.body.data.reply || aiRes.body.data.message || aiRes.body.data.content) || aiRes.body.reply || aiRes.body.message);
    check('AI chat returns 200 with reply', aiRes.status === 200 && typeof aiText === 'string' && aiText.trim().length > 10, `status=${aiRes.status} reply=${short(aiText)}`);
    const aiBad = await http(`${API}/ai/chat`, { method: 'POST', body: {} });
    check('AI chat invalid payload rejected (400)', aiBad.status === 400, `status=${aiBad.status}`);
    const aiLegacy = await http(`${API}/ai/chat`, { method: 'POST', body: { message: 'What packages do you have?' } });
    check('AI chat legacy {message} shape accepted', aiLegacy.status === 200, `status=${aiLegacy.status}`);

    // ---------- Manager package CRUD ----------
    const custCreate = await http(`${API}/packages`, { method: 'POST', token: c1Token, body: { name: 'QA Forbidden Package', categoryId: catId, pricePerPerson: 1000, minGuests: 10 } });
    check('customer blocked from creating package (403)', custCreate.status === 403, `status=${custCreate.status}`);
    const badPkg = await http(`${API}/packages`, { method: 'POST', token: mToken, body: { name: 'QA Bad', categoryId: catId, pricePerPerson: -5, minGuests: 10 } });
    check('package create rejects negative price (400)', badPkg.status === 400, `status=${badPkg.status}`);

    const pkgName = `QA Test Package ${ts}`;
    const createPkg = await http(`${API}/packages`, { method: 'POST', token: mToken, body: { name: pkgName, description: 'QA automated package', categoryId: catId, pricePerPerson: 1200, minGuests: 20, additionalInfo: 'QA info', menuItems: [{ name: 'QA Kacchi', description: 'QA main dish', foodCategory: 'Main Course' }] } });
    const pkg = createPkg.body && createPkg.body.data;
    const pkgId = pkg && (pkg._id || pkg.id);
    if (pkgId) ids.packages.push(String(pkgId));
    check('manager creates package with embedded menu (201)', createPkg.status === 201 && pkgId && pkg.managerId === mId && Array.isArray(pkg.menuItems) && pkg.menuItems.length === 1, `status=${createPkg.status} id=${short(pkgId)} mgrMatch=${pkg && pkg.managerId === mId}`);

    const mine = await http(`${API}/packages/mine`, { token: mToken });
    check('manager /packages/mine includes created package', mine.status === 200 && Array.isArray(mine.body.data) && mine.body.data.some(p => String(p._id || p.id) === String(pkgId)), `count=${(mine.body.data || []).length}`);

    const updatePkg = await http(`${API}/packages/${pkgId}`, { method: 'PUT', token: mToken, body: { name: `${pkgName} Updated`, pricePerPerson: 1300 } });
    check('manager updates package (200)', updatePkg.status === 200 && updatePkg.body.data.pricePerPerson === 1300 && /Updated/.test(updatePkg.body.data.name), `status=${updatePkg.status}`);

    const addItem = await http(`${API}/packages/${pkgId}/menu-items`, { method: 'POST', token: mToken, body: { name: 'QA Dessert', description: 'QA sweet', foodCategory: 'Dessert' } });
    const items = updatePkg.body.data.menuItems || [];
    const newItem = addItem.body && addItem.body.data && (addItem.body.data.menuItems || []).find(i => i.name === 'QA Dessert');
    check('manager adds menu item', addItem.status === 201 && items.length >= 1, `status=${addItem.status}`);
    let delItemStatus = 'skipped';
    if (newItem && (newItem._id || newItem.id)) {
      const delItem = await http(`${API}/packages/${pkgId}/menu-items/${newItem._id || newItem.id}`, { method: 'DELETE', token: mToken });
      delItemStatus = delItem.status;
    }
    check('manager removes menu item', delItemStatus === 200 || delItemStatus === 204, `status=${delItemStatus}`);

    // second package -> safe delete without bookings (permanent)
    const createPkg2 = await http(`${API}/packages`, { method: 'POST', token: mToken, body: { name: `QA Delete Package ${ts}`, categoryId: catId, pricePerPerson: 900, minGuests: 10 } });
    const pkg2Id = createPkg2.body && createPkg2.body.data && (createPkg2.body.data._id || createPkg2.body.data.id);
    if (pkg2Id) ids.packages.push(String(pkg2Id));
    const delPkg2 = await http(`${API}/packages/${pkg2Id}`, { method: 'DELETE', token: mToken });
    const delPkg2Get = await http(`${API}/packages/${pkg2Id}`);
    const delPkg2Db = await appDb.collection('packages').findOne({ _id: new ObjectId(String(pkg2Id)) });
    check('unused package is permanently deleted', [200, 204].includes(delPkg2.status) && delPkg2Get.status === 404 && !delPkg2Db, `delete=${delPkg2.status} get=${delPkg2Get.status} db=${Boolean(delPkg2Db)}`);
    if (!delPkg2Db && pkg2Id) ids.packages = ids.packages.filter(x => x !== String(pkg2Id));

    const qaSearch = await http(`${API}/packages?search=${encodeURIComponent(`QA Test Package ${ts}`)}&limit=50`);
    check('new package searchable on public catalog', qaSearch.status === 200 && (qaSearch.body.data || []).some(p => String(p._id || p.id) === String(pkgId)), `count=${(qaSearch.body.data || []).length}`);

    // ---------- Booking flow ----------
    const future = new Date(Date.now() + 30 * 86400000).toISOString();
    const past = new Date(Date.now() - 86400000).toISOString();
    const bookingPayload = { packageId: pkgId, eventType: 'Wedding', eventDate: future, location: 'QA Test Hall, Dhaka', guestCount: 25, specialInstructions: 'QA booking', totalAmount: 1, status: 'Paid', paymentStatus: 'Paid' };

    const lowGuests = await http(`${API}/bookings`, { method: 'POST', token: c1Token, body: { ...bookingPayload, guestCount: 10 } });
    check('booking below minGuests rejected (400)', lowGuests.status === 400, `status=${lowGuests.status}`);
    const pastDate = await http(`${API}/bookings`, { method: 'POST', token: c1Token, body: { ...bookingPayload, eventDate: past } });
    check('booking past date rejected (400)', pastDate.status === 400, `status=${pastDate.status}`);
    const mgrBook = await http(`${API}/bookings`, { method: 'POST', token: mToken, body: bookingPayload });
    check('manager blocked from customer booking endpoint (403)', mgrBook.status === 403, `status=${mgrBook.status}`);

    const createBookA = await http(`${API}/bookings`, { method: 'POST', token: c1Token, body: bookingPayload });
    const bookA = createBookA.body && createBookA.body.data;
    const bookAId = bookA && (bookA._id || bookA.id);
    if (bookAId) ids.bookings.push(String(bookAId));
    check('customer creates booking; server computes total and ignores tampering', createBookA.status === 201 && bookA && bookA.totalAmount === 1300 * 25 && bookA.status === 'Pending' && bookA.paymentStatus === 'Unpaid' && bookA.packageSnapshot && bookA.packageSnapshot.pricePerPerson === 1300, `status=${createBookA.status} total=${bookA && bookA.totalAmount} statusField=${bookA && bookA.status} pay=${bookA && bookA.paymentStatus}`);

    const myBooks = await http(`${API}/bookings/my`, { token: c1Token });
    check('customer /bookings/my lists new booking', myBooks.status === 200 && Array.isArray(myBooks.body.data) && myBooks.body.data.some(b => String(b._id || b.id) === String(bookAId)), `count=${(myBooks.body.data || []).length}`);
    const otherMy = await http(`${API}/bookings/my`, { token: oToken });
    check('other customer /bookings/my does not include booking', otherMy.status === 200 && !(otherMy.body.data || []).some(b => String(b._id || b.id) === String(bookAId)));
    const otherGet = await http(`${API}/bookings/${bookAId}`, { token: oToken });
    check('other customer cannot view booking (403)', otherGet.status === 403, `status=${otherGet.status}`);
    const mgrGet = await http(`${API}/bookings/${bookAId}`, { token: mToken });
    check('owning manager can view booking with customer contact', mgrGet.status === 200 && mgrGet.body.data && mgrGet.body.data.customerName === 'QA Customer Updated' && mgrGet.body.data.customerEmail === emails.customer, `status=${mgrGet.status} name=${short(mgrGet.body.data && mgrGet.body.data.customerName)} email=${short(mgrGet.body.data && mgrGet.body.data.customerEmail)}`);
    const adminGet = await http(`${API}/bookings/${bookAId}`, { token: aToken });
    check('admin can view any booking', adminGet.status === 200, `status=${adminGet.status}`);

    // Cancel flow for booking A
    const cancelA = await http(`${API}/bookings/${bookAId}/cancel`, { method: 'PATCH', token: c1Token });
    check('customer cancels Pending booking', cancelA.status === 200 && cancelA.body.data && cancelA.body.data.status === 'Cancelled', `status=${cancelA.status} state=${cancelA.body.data && cancelA.body.data.status}`);
    const cancelA2 = await http(`${API}/bookings/${bookAId}/cancel`, { method: 'PATCH', token: c1Token });
    check('second cancel rejected (400)', cancelA2.status === 400, `status=${cancelA2.status}`);
    const otherCancel = await http(`${API}/bookings/${bookAId}/cancel`, { method: 'PATCH', token: oToken });
    check('other customer cannot cancel booking (403)', otherCancel.status === 403, `status=${otherCancel.status}`);

    // Booking B: full workflow + completed-unpaid
    const createBookB = await http(`${API}/bookings`, { method: 'POST', token: c1Token, body: bookingPayload });
    const bookB = createBookB.body && createBookB.body.data;
    const bookBId = bookB && (bookB._id || bookB.id);
    if (bookBId) ids.bookings.push(String(bookBId));
    check('second booking created', createBookB.status === 201 && Boolean(bookBId), `status=${createBookB.status}`);

    const mgrList = await http(`${API}/manager/bookings`, { token: mToken });
    const listedB = (mgrList.body.data || []).find(b => String(b._id || b.id) === String(bookBId));
    check('manager bookings list includes booking with customer contact', mgrList.status === 200 && listedB && listedB.customerName === 'QA Customer Updated' && listedB.customerEmail === emails.customer, `status=${mgrList.status} found=${Boolean(listedB)}`);

    const acceptByCust = await http(`${API}/manager/bookings/${bookBId}/accept`, { method: 'PATCH', token: c1Token });
    check('customer blocked from accepting booking (403)', acceptByCust.status === 403, `status=${acceptByCust.status}`);
    const acceptB = await http(`${API}/manager/bookings/${bookBId}/accept`, { method: 'PATCH', token: mToken });
    check('manager accepts Pending booking -> Confirmed', acceptB.status === 200 && acceptB.body.data.status === 'Confirmed', `status=${acceptB.status} state=${acceptB.body.data && acceptB.body.data.status}`);
    const cancelConfirmed = await http(`${API}/bookings/${bookBId}/cancel`, { method: 'PATCH', token: c1Token });
    check('customer cannot cancel Confirmed booking (400)', cancelConfirmed.status === 400, `status=${cancelConfirmed.status}`);
    const payConfirmed = await http(`${API}/payments/initiate`, { method: 'POST', token: c1Token, body: { bookingId: bookBId, method: 'sslcommerz' } });
    check('payment blocked before Completed (400)', payConfirmed.status === 400, `status=${payConfirmed.status} body=${short(payConfirmed.body)}`);

    const events = await http(`${API}/manager/events`, { token: mToken });
    check('manager events list includes confirmed booking with customer contact', events.status === 200 && (events.body.data || []).some(b => String(b._id || b.id) === String(bookBId) && b.customerEmail === emails.customer), `count=${(events.body.data || []).length}`);

    const skipComplete = await http(`${API}/manager/events/${bookBId}/progress`, { method: 'PATCH', token: mToken, body: { status: 'Completed' } });
    check('workflow rejects skipping steps Confirmed -> Completed (400)', skipComplete.status === 400, `status=${skipComplete.status}`);
    const prep = await http(`${API}/manager/events/${bookBId}/progress`, { method: 'PATCH', token: mToken, body: { status: 'Preparation' } });
    check('workflow Confirmed -> Preparation', prep.status === 200 && prep.body.data.status === 'Preparation', `status=${prep.status}`);
    const skipInProg = await http(`${API}/manager/events/${bookBId}/progress`, { method: 'PATCH', token: mToken, body: { status: 'Completed' } });
    check('workflow rejects skipping Preparation -> Completed (400)', skipInProg.status === 400, `status=${skipInProg.status}`);
    const inProg = await http(`${API}/manager/events/${bookBId}/progress`, { method: 'PATCH', token: mToken, body: { status: 'In Progress' } });
    check('workflow Preparation -> In Progress', inProg.status === 200 && inProg.body.data.status === 'In Progress', `status=${inProg.status}`);
    const complete = await http(`${API}/manager/events/${bookBId}/progress`, { method: 'PATCH', token: mToken, body: { status: 'Completed' } });
    check('workflow In Progress -> Completed', complete.status === 200 && complete.body.data.status === 'Completed', `status=${complete.status}`);
    const badManualPaid = await http(`${API}/manager/events/${bookBId}/progress`, { method: 'PATCH', token: mToken, body: { status: 'Paid' } });
    check('progress endpoint rejects manual Paid status (400)', badManualPaid.status === 400, `status=${badManualPaid.status}`);

    // Booking C: reject flow
    const createBookC = await http(`${API}/bookings`, { method: 'POST', token: c1Token, body: bookingPayload });
    const bookCId = createBookC.body && createBookC.body.data && (createBookC.body.data._id || createBookC.body.data.id);
    if (bookCId) ids.bookings.push(String(bookCId));
    const rejectC = await http(`${API}/manager/bookings/${bookCId}/reject`, { method: 'PATCH', token: mToken });
    check('manager rejects Pending booking -> Rejected', rejectC.status === 200 && rejectC.body.data.status === 'Rejected', `status=${rejectC.status} state=${rejectC.body.data && rejectC.body.data.status}`);

    // ---------- Notifications ----------
    const custNotifs = await http(`${API}/notifications`, { token: c1Token });
    const notifList = (custNotifs.body && (custNotifs.body.data || custNotifs.body.notifications)) || [];
    const types = new Set(notifList.map(n => n.type));
    check('customer notifications created for accepted/prep/inprogress/completed/cancelled/rejected', custNotifs.status === 200 && ['booking_accepted', 'booking_preparation', 'booking_in_progress', 'booking_completed', 'booking_cancelled', 'booking_rejected'].every(t => types.has(t)), `status=${custNotifs.status} count=${notifList.length} types=${[...types].join(',')}`);
    const unread = notifList.filter(n => !n.isRead && !n.read);
    if (unread.length > 0) {
      const nid = unread[0]._id || unread[0].id;
      const markOne = await http(`${API}/notifications/${nid}/read`, { method: 'PATCH', token: c1Token });
      check('single notification mark-read works', markOne.status === 200, `status=${markOne.status}`);
    } else {
      check('single notification mark-read works', false, 'no unread notification found');
    }
    const readAll = await http(`${API}/notifications/read-all`, { method: 'PATCH', token: c1Token });
    const custNotifs2 = await http(`${API}/notifications`, { token: c1Token });
    const list2 = (custNotifs2.body && (custNotifs2.body.data || custNotifs2.body.notifications)) || [];
    check('notification read-all works', readAll.status === 200 && list2.every(n => n.isRead || n.read), `status=${readAll.status} remainingUnread=${list2.filter(n => !(n.isRead || n.read)).length}`);
    const mgrNotifs = await http(`${API}/notifications`, { token: mToken });
    const mgrNotifList = (mgrNotifs.body && (mgrNotifs.body.data || mgrNotifs.body.notifications)) || [];
    check('manager receives cancellation notification', mgrNotifs.status === 200 && mgrNotifList.some(n => n.type === 'booking_cancelled'), `status=${mgrNotifs.status} count=${mgrNotifList.length}`);

    // ---------- Reviews ----------
    const reviewBadRating = await http(`${API}/reviews`, { method: 'POST', token: c1Token, body: { bookingId: bookBId, rating: 6, comment: 'Too high' } });
    check('review rejects rating 6 (400)', reviewBadRating.status === 400, `status=${reviewBadRating.status}`);
    const reviewNotComplete = await http(`${API}/reviews`, { method: 'POST', token: c1Token, body: { bookingId: bookAId, rating: 5, comment: 'Cannot review cancelled' } });
    check('review rejected for non-Completed booking (400)', reviewNotComplete.status === 400, `status=${reviewNotComplete.status} body=${short(reviewNotComplete.body)}`);
    const reviewOther = await http(`${API}/reviews`, { method: 'POST', token: oToken, body: { bookingId: bookBId, rating: 5, comment: 'Not my booking' } });
    check('other customer cannot review booking (403/400)', [400, 403].includes(reviewOther.status), `status=${reviewOther.status}`);
    const reviewOk = await http(`${API}/reviews`, { method: 'POST', token: c1Token, body: { bookingId: bookBId, rating: 5, comment: 'Great QA event service and food.' } });
    const reviewData = reviewOk.body && reviewOk.body.data;
    const reviewId = reviewData && (reviewData._id || reviewData.id);
    if (reviewId) ids.reviews.push(String(reviewId));
    check('customer reviews Completed booking (201)', [200, 201].includes(reviewOk.status), `status=${reviewOk.status} body=${short(reviewOk.body)}`);
    const reviewDup = await http(`${API}/reviews`, { method: 'POST', token: c1Token, body: { bookingId: bookBId, rating: 4, comment: 'Duplicate review attempt' } });
    check('duplicate review rejected (409)', reviewDup.status === 409, `status=${reviewDup.status}`);
    const pkgReviews2 = await http(`${API}/packages/${pkgId}/reviews`);
    check('submitted review visible on package reviews', pkgReviews2.status === 200 && short(pkgReviews2.body).includes('Great QA event service'), `status=${pkgReviews2.status}`);

    // ---------- Payments ----------
    const payOther = await http(`${API}/payments/initiate`, { method: 'POST', token: oToken, body: { bookingId: bookBId, method: 'sslcommerz' } });
    check('other customer cannot initiate payment for booking (403)', payOther.status === 403, `status=${payOther.status}`);
    const payInit = await http(`${API}/payments/initiate`, { method: 'POST', token: c1Token, body: { bookingId: bookBId, method: 'sslcommerz' } });
    const payInitData = payInit.body && payInit.body.data;
    if (payInitData && (payInitData._id || payInitData.id)) ids.payments.push(String(payInitData._id || payInitData.id));
    check('payment initiate on Completed booking responds', payInit.status === 200 || payInit.status === 503 || payInit.status === 502, `status=${payInit.status} hasGateway=${Boolean(payInitData && payInitData.gatewayUrl)} body=${short(payInit.body)}`);
    console.log('PAYMENT_INIT_DETAIL | ' + short(payInit.body));
    const payVerifyFake = await http(`${API}/payments/verify`, { method: 'POST', token: c1Token, body: { transactionId: 'TXN-fake-qa' } });
    check('verify unknown transaction rejected (404)', payVerifyFake.status === 404, `status=${payVerifyFake.status}`);
    const myPays = await http(`${API}/payments/my`, { token: c1Token });
    check('customer payments list 200', myPays.status === 200 && Array.isArray(myPays.body.data), `status=${myPays.status} count=${(myPays.body.data || []).length}`);
    const mgrPays = await http(`${API}/manager/payments`, { token: mToken });
    check('manager payments list 200', mgrPays.status === 200 && Array.isArray(mgrPays.body.data), `status=${mgrPays.status} count=${(mgrPays.body.data || []).length}`);
    const adminTx = await http(`${API}/admin/transactions`, { token: aToken });
    check('admin transactions list 200', adminTx.status === 200 && Array.isArray(adminTx.body.data), `status=${adminTx.status} count=${(adminTx.body.data || []).length}`);

    // ---------- Stats ----------
    const cStats = await http(`${API}/customer/stats`, { token: c1Token });
    const mStats = await http(`${API}/manager/stats`, { token: mToken });
    const aStats = await http(`${API}/admin/stats`, { token: aToken });
    check('customer stats 200', cStats.status === 200 && cStats.body.success === true, `status=${cStats.status} body=${short(cStats.body)}`);
    check('manager stats 200', mStats.status === 200 && mStats.body.success === true, `status=${mStats.status} body=${short(mStats.body)}`);
    check('admin stats 200', aStats.status === 200 && aStats.body.success === true, `status=${aStats.status} body=${short(aStats.body)}`);

    // ---------- Admin Next APIs ----------
    const admManagers = await http(`${CLIENT}/api/admin/managers`, { cookie: aFreshCookie });
    const admManagersData = (admManagers.body && admManagers.body.data) || [];
    check('admin Next GET /api/admin/managers 200 includes QA manager', admManagers.status === 200 && admManagersData.some(m => m.email === emails.manager), `status=${admManagers.status} count=${admManagersData.length}`);
    const admCustomers = await http(`${CLIENT}/api/admin/customers`, { cookie: aFreshCookie });
    const admCustomersData = (admCustomers.body && admCustomers.body.data) || [];
    check('admin Next GET /api/admin/customers 200 includes QA customer', admCustomers.status === 200 && admCustomersData.some(c => c.email === emails.customer), `status=${admCustomers.status} count=${admCustomersData.length}`);
    const admPackages = await http(`${CLIENT}/api/admin/packages`, { cookie: aFreshCookie });
    const admPackagesData = (admPackages.body && admPackages.body.data) || [];
    check('admin Next GET /api/admin/packages 200 includes QA package', admPackages.status === 200 && admPackagesData.some(p => String(p._id || p.id) === String(pkgId)), `status=${admPackages.status} count=${admPackagesData.length}`);
    const admBookings = await http(`${CLIENT}/api/admin/bookings`, { cookie: aFreshCookie });
    const admBookingsData = (admBookings.body && admBookings.body.data) || [];
    check('admin Next GET /api/admin/bookings 200 includes QA booking', admBookings.status === 200 && admBookingsData.some(b => String(b._id || b.id) === String(bookBId)), `status=${admBookings.status} count=${admBookingsData.length}`);
    const admTx = await http(`${CLIENT}/api/admin/transactions`, { cookie: aFreshCookie });
    check('admin Next GET /api/admin/transactions 200', admTx.status === 200 && admTx.body && admTx.body.success === true, `status=${admTx.status}`);
    const admOverview = await http(`${CLIENT}/api/admin/overview`, { cookie: aFreshCookie });
    check('admin Next GET /api/admin/overview 200', admOverview.status === 200, `status=${admOverview.status}`);

    // Create manager via admin API
    const createMgr = await http(`${CLIENT}/api/admin/managers`, { method: 'POST', cookie: aFreshCookie, body: { name: 'QA Created Manager', email: emails.createdManager, password: PASSWORD, businessName: 'QA Created Catering', phone: '+8801722222222', city: 'Dhaka' } });
    const createdMgrData = createMgr.body && createMgr.body.data;
    const createdMgrUserId = createdMgrData && (createdMgrData.userId || createdMgrData.id);
    if (createdMgrUserId) ids.users.push(String(createdMgrUserId));
    // also capture created auth user id by email during cleanup
    check('admin creates manager account via Next API (201)', [200, 201].includes(createMgr.status) && Boolean(createdMgrData), `status=${createMgr.status} body=${short(createMgr.body)}`);
    const createdAuth = await usersCol.findOne({ email: emails.createdManager });
    if (createdAuth) {
      const cid = String(createdAuth._id);
      if (!ids.users.includes(cid)) ids.users.push(cid);
      check('created manager has manager role and active profile', createdAuth.role === 'manager' && createdAuth.isActive !== false && Boolean(await appDb.collection('managers').findOne({ $or: [{ userId: cid }, { userId: String(createdAuth.id || '') }, { email: emails.createdManager }] })), `role=${createdAuth.role}`);
      const mgrProfile = await appDb.collection('managers').findOne({ $or: [{ userId: cid }, { userId: String(createdAuth.id || '') }, { email: emails.createdManager }] });
      if (mgrProfile) ids.managers.push(mgrProfile._id);
      // deactivate + reactivate via admin PATCH
      const deactivate = await http(`${CLIENT}/api/admin/managers/${cid}`, { method: 'PATCH', cookie: aFreshCookie, body: { isActive: false } });
      const afterDeact = await usersCol.findOne({ email: emails.createdManager });
      check('admin deactivates manager', deactivate.status === 200 && afterDeact && afterDeact.isActive === false, `status=${deactivate.status} active=${afterDeact && afterDeact.isActive}`);
      const reactivate = await http(`${CLIENT}/api/admin/managers/${cid}`, { method: 'PATCH', cookie: aFreshCookie, body: { isActive: true } });
      check('admin reactivates manager', reactivate.status === 200, `status=${reactivate.status}`);
    } else {
      check('created manager has manager role and active profile', false, 'user not found in DB');
    }

    // Change other customer role to manager then back to customer
    const otherId = String((await usersCol.findOne({ email: emails.other }))._id);
    const roleUp = await http(`${CLIENT}/api/admin/customers/${otherId}`, { method: 'PATCH', cookie: aFreshCookie, body: { role: 'manager' } });
    const afterRole = await usersCol.findOne({ email: emails.other });
    check('admin changes customer role to manager', roleUp.status === 200 && afterRole && afterRole.role === 'manager', `status=${roleUp.status} role=${afterRole && afterRole.role}`);
    const roleDown = await http(`${CLIENT}/api/admin/customers/${otherId}`, { method: 'PATCH', cookie: aFreshCookie, body: { role: 'customer' } });
    const afterRoleDown = await usersCol.findOne({ email: emails.other });
    check('admin changes role back to customer', roleDown.status === 200 && afterRoleDown && afterRoleDown.role === 'customer', `status=${roleDown.status} role=${afterRoleDown && afterRoleDown.role}`);

    // Admin package visibility + update
    const admPkgPatch = await http(`${CLIENT}/api/admin/packages/${pkgId}`, { method: 'PATCH', cookie: aFreshCookie, body: { isActive: false, name: `${pkgName} AdminUpdated` } });
    const admPkgAfter = await appDb.collection('packages').findOne({ _id: new ObjectId(String(pkgId)) });
    check('admin updates package visibility/details', admPkgPatch.status === 200 && admPkgAfter && admPkgAfter.isActive === false && /AdminUpdated/.test(admPkgAfter.name), `status=${admPkgPatch.status} active=${admPkgAfter && admPkgAfter.isActive}`);
    const admPkgOn = await http(`${CLIENT}/api/admin/packages/${pkgId}`, { method: 'PATCH', cookie: aFreshCookie, body: { isActive: true } });
    check('admin reactivates package', admPkgOn.status === 200, `status=${admPkgOn.status}`);

    // Safe delete package with bookings via manager? Test manager delete keeps soft-deleted package + history
    const delUsedPkg = await http(`${API}/packages/${pkgId}`, { method: 'DELETE', token: mToken });
    const usedPkgDb = await appDb.collection('packages').findOne({ _id: new ObjectId(String(pkgId)) });
    check('manager delete package with bookings soft-deletes and preserves history', [200, 204].includes(delUsedPkg.status) && usedPkgDb && usedPkgDb.isDeleted === true, `status=${delUsedPkg.status} isDeleted=${usedPkgDb && usedPkgDb.isDeleted} isActive=${usedPkgDb && usedPkgDb.isActive}`);
    const publicAfterDel = await http(`${API}/packages/${pkgId}`);
    check('soft-deleted package hidden from public detail (404)', publicAfterDel.status === 404, `status=${publicAfterDel.status}`);

    // ---------- Next manager profile endpoint ----------
    const mgrProfileGet = await http(`${CLIENT}/api/manager/profile`, { cookie: mFreshCookie });
    check('Next /api/manager/profile GET for manager 200', mgrProfileGet.status === 200, `status=${mgrProfileGet.status} body=${short(mgrProfileGet.body)}`);
    const mgrProfileAsCustomer = await http(`${CLIENT}/api/manager/profile`, { cookie: c1Cookie });
    check('Next /api/manager/profile blocks customer (403)', mgrProfileAsCustomer.status === 403, `status=${mgrProfileAsCustomer.status}`);

    // ---------- Sign out ----------
    const signout = await http(`${CLIENT}/api/auth/sign-out`, { method: 'POST', cookie: c1Cookie, body: {} });
    check('sign-out succeeds and clears session', signout.status === 200, `status=${signout.status}`);
    const afterSignout = await http(`${CLIENT}/api/auth/get-session`, { cookie: c1Cookie });
    const sessBody = afterSignout.body;
    const hasSession = sessBody && typeof sessBody === 'object' && sessBody.session;
    check('session invalid after sign-out', !hasSession, `status=${afterSignout.status} body=${short(sessBody)}`);

  } catch (err) {
    console.error('UNEXPECTED_TEST_ERROR', err);
    check('test harness completed without exceptions', false, String(err && err.message || err));
  } finally {
    // ---------- Cleanup ----------
    try {
      const allUserIds = new Set(ids.users.map(String));
      const createdAuth = await usersCol.find({ email: { $in: Object.values(emails) } }, { projection: { _id: 1, id: 1 } }).toArray();
      for (const u of createdAuth) { allUserIds.add(String(u._id)); if (u.id) allUserIds.add(String(u.id)); }

      const bookingDocs = await appDb.collection('bookings').find({
        $or: [
          { customerId: { $in: [...allUserIds] } },
          { packageId: { $in: ids.packages.filter(x => /^[a-f\d]{24}$/i.test(x)).map(x => new ObjectId(x)) } },
          { 'packageSnapshot.name': { $regex: `QA (Test|Delete) Package ${ts}` } },
        ],
      }, { projection: { _id: 1 } }).toArray();
      const bookingIds = bookingDocs.map(b => b._id);
      const paymentDocs = await appDb.collection('payments').find(orOrNever([
        ...(bookingIds.length ? [{ bookingId: { $in: bookingIds } }] : []),
        ...(allUserIds.size ? [{ customerId: { $in: [...allUserIds] } }, { managerId: { $in: [...allUserIds] } }] : []),
      ]), { projection: { _id: 1 } }).toArray();
      const paymentIds = paymentDocs.map(p => p._id);

      await appDb.collection('reviews').deleteMany(orOrNever([
        ...(bookingIds.length ? [{ bookingId: { $in: bookingIds } }] : []),
        ...(allUserIds.size ? [{ customerId: { $in: [...allUserIds] } }] : []),
        { comment: 'Great QA event service and food.' },
      ]));
      await appDb.collection('notifications').deleteMany({ userId: { $in: [...allUserIds, ...ids.managers.map(String)] } });
      await appDb.collection('payments').deleteMany({ _id: { $in: paymentIds } });
      await appDb.collection('bookings').deleteMany({ _id: { $in: bookingIds } });
      await appDb.collection('packages').deleteMany({ $or: [
        { name: { $regex: `QA (Test|Delete) Package ${ts}` } },
        { managerId: { $in: [...allUserIds] } },
      ] });
      await appDb.collection('managers').deleteMany({ $or: [
        { _id: { $in: ids.managers } },
        { userId: { $in: [...allUserIds] } },
        { email: { $in: [emails.manager, emails.createdManager, emails.other] } },
      ] });
      await sessionsCol.deleteMany({ userId: { $in: [...allUserIds] } });
      await accountsCol.deleteMany({ userId: { $in: [...allUserIds] } });
      await usersCol.deleteMany({ email: { $in: Object.values(emails) } });

      console.log('CLEANUP_DONE', JSON.stringify({ users: allUserIds.size, bookings: bookingIds.length, payments: paymentIds.length }));
      const leftoverUsers = await usersCol.countDocuments({ email: { $in: Object.values(emails) } });
      const leftoverPkgs = await appDb.collection('packages').countDocuments({ name: { $regex: `^QA (Test|Delete) Package ${ts}` } });
      const leftoverManagers = await appDb.collection('managers').countDocuments({ $or: [{ email: { $in: [emails.manager, emails.createdManager] } }, { userId: { $in: [...allUserIds] } }] });
      console.log('CLEANUP_VERIFY', JSON.stringify({ leftoverUsers, leftoverPkgs, leftoverManagers }));
    } catch (cleanupErr) {
      console.error('CLEANUP_ERROR', cleanupErr);
    }
    await client.close();
    const failed = results.filter(r => !r.ok);
    console.log(`SUMMARY total=${results.length} passed=${results.length - failed.length} failed=${failed.length}`);
    if (failed.length) { console.log('FAILED_TESTS'); for (const f of failed) console.log(` - ${f.name} :: ${f.detail}`); }
    process.exit(failed.length ? 2 : 0);
  }
})();
