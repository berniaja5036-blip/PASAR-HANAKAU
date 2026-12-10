import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { randomUUID, webcrypto } from 'node:crypto';
import { createContext, runInContext } from 'node:vm';
import { TextEncoder } from 'node:util';

const migrationDirectory = 'supabase/migrations';
const migrationFiles = readdirSync(migrationDirectory).filter(file => file.endsWith('.sql'));
function readMigration(name) {
  const matches = migrationFiles.filter(file => file.endsWith('_' + name + '.sql'));
  if (matches.length !== 1) {
    console.error('Expected exactly one canonical migration for ' + name + '; found ' + matches.length + '.');
    process.exit(1);
  }
  return readFileSync(migrationDirectory + '/' + matches[0], 'utf8');
}

const html = readFileSync('index.html', 'utf8');
const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
const moduleBlocks = blocks.filter(([, attributes]) =>
  /\btype\s*=\s*["']module["']/i.test(attributes)
);

if (moduleBlocks.length === 0) {
  console.error('No inline JavaScript module found in index.html.');
  process.exit(1);
}

for (let index = 0; index < moduleBlocks.length; index += 1) {
  const result = spawnSync(process.execPath, ['--check', '--input-type=module'], {
    input: moduleBlocks[index][2],
    encoding: 'utf8'
  });

  if (result.status !== 0) {
    console.error('JavaScript module ' + (index + 1) + ' has a syntax error:');
    process.stderr.write(result.stderr || result.stdout || 'Unknown syntax-check error.\n');
    process.exit(result.status || 1);
  }
}


const checkoutFunction = readFileSync('supabase/functions/checkout-with-delivery/index.ts', 'utf8');
if (!checkoutFunction.includes('"Access-Control-Allow-Origin": "https://berniaja5036-blip.github.io"') ||
    checkoutFunction.includes('"Access-Control-Allow-Origin": "*"')) {
  console.error('Checkout Edge Function must restrict CORS to the Pasar Hanakau site.');
  process.exit(1);
}

const pushFunction = readFileSync('supabase/functions/push-notifications/index.ts', 'utf8');
if (!pushFunction.includes('select("role,account_status")') ||
    !pushFunction.includes('profile.account_status !== "active"') ||
    !pushFunction.includes('userProfile?.account_status !== "active"') ||
    !pushFunction.includes('recipientProfile?.account_status !== "active"')) {
  console.error('Push registration, key management, and delivery must reject non-active accounts.');
  process.exit(1);
}


const routeDistanceFunction = readFileSync('supabase/functions/route-distance/index.ts', 'utf8');
const adminFunction = readFileSync('supabase/functions/admin-account-management/index.ts', 'utf8');
const expectedOrigin = '"Access-Control-Allow-Origin": "https://berniaja5036-blip.github.io"';
for (const [name, source] of [
  ['route-distance', routeDistanceFunction],
  ['checkout-with-delivery', checkoutFunction],
  ['push-notifications', pushFunction],
  ['admin-account-management', adminFunction]
]) {
  if (!source.includes(expectedOrigin) || source.includes('"Access-Control-Allow-Origin": "*"')) {
    console.error(name + ' Edge Function must restrict CORS to the Pasar Hanakau site.');
    process.exit(1);
  }
}
if (!checkoutFunction.includes('userClient.auth.getUser()')) {
  console.error('Checkout must validate the caller session before processing.');
  process.exit(1);
}
if (!pushFunction.includes('client.auth.getUser(authToken)') ||
    !pushFunction.includes('supplied !== expectedWebhookToken')) {
  console.error('Push endpoint must validate user sessions and webhook secrets.');
  process.exit(1);
}
if (!adminFunction.includes('caller.auth.getUser(token)') ||
    !adminFunction.includes('adminProfile?.role !== "admin"') ||
    !adminFunction.includes('adminProfile.account_status !== "active"')) {
  console.error('Admin account management must validate session, admin role, and active account status.');
  process.exit(1);
}
if (!checkoutFunction.includes('select("role,account_status")') ||
    !checkoutFunction.includes('profile.account_status !== "active"')) {
  console.error('Checkout must reject non-active buyer accounts before service-role operations.');
  process.exit(1);
}


const activeRlsMigration = readMigration('require_active_account_for_authenticated_rls');
const activeStorageMigration = readMigration('require_active_account_for_storage_access');
const appSource = readFileSync('index.html', 'utf8');
if (!appSource.includes("if(profile.account_status!=='active')")) {
  console.error('The client must fail closed for every non-active account state.');
  process.exit(1);
}
if (!activeRlsMigration.includes('public.current_user_is_active()') ||
    !activeRlsMigration.includes('as restrictive for all to authenticated') ||
    !activeRlsMigration.includes('active_account_read_self')) {
  console.error('Authenticated table access must be restricted to active accounts while allowing self-status lookup.');
  process.exit(1);
}
if (!activeStorageMigration.includes('create policy active_account_required on storage.objects') ||
    !activeStorageMigration.includes('as restrictive')) {
  console.error('Authenticated Storage access must be restricted to active accounts.');
  process.exit(1);
}


const activeRpcMigration = readMigration('enforce_active_status_in_sensitive_definer_rpcs');
for (const rpc of [
  'buyer_confirm_delivery_fee',
  'buyer_confirm_order_received',
  'buyer_report_delivery_fee_dispute',
  'buyer_request_order_cancellation',
  'driver_confirm_delivery_fee',
  'driver_update_delivery_status'
]) {
  if (!activeRpcMigration.includes("'" + rpc + "'")) {
    console.error('Sensitive RPC missing active-account protection: ' + rpc);
    process.exit(1);
  }
}
if (!activeRpcMigration.includes('public.current_user_is_active()') ||
    !activeRpcMigration.includes("account_status=''active''")) {
  console.error('Sensitive RPC migration must also protect service-role checkout for active buyers.');
  process.exit(1);
}


const activeHelperMigration = readMigration('require_active_account_for_security_helpers');
for (const helper of [
  'can_upload_product_image',
  'current_user_can_read_delivery_order',
  'current_user_is_assigned_driver'
]) {
  if (!activeHelperMigration.includes("'" + helper + "'") ||
      !activeHelperMigration.includes('public.current_user_is_active() and exists')) {
    console.error('Exposed security helper missing active-account check: ' + helper);
    process.exit(1);
  }
}

const anonymousWriteMigration = readMigration('revoke_anon_public_table_writes');
if (!anonymousWriteMigration.includes('revoke insert, update, delete on table') ||
    !anonymousWriteMigration.includes('from anon')) {
  console.error('Anonymous users must not receive direct write privileges on public application tables.');
  process.exit(1);
}

const routeFunction = readFileSync('supabase/functions/route-distance/index.ts', 'utf8');
if (!routeFunction.includes('userClient.auth.getUser()') ||
    !routeFunction.includes('profile?.account_status !== "active"')) {
  console.error('Route distance must reject invalid sessions and non-active accounts.');
  process.exit(1);
}

const commissionPeriodMigration = readMigration('fix_commission_period_to_wib');
if (!commissionPeriodMigration.includes("pg_catalog.now() at time zone 'Asia/Jakarta'")) {
  console.error('Seller commission periods must use Asia/Jakarta local time.');
  process.exit(1);
}

const statisticsTimezoneMigration = readMigration('fix_admin_statistics_wib_date_grouping');
if (!statisticsTimezoneMigration.includes("o.created_at at time zone 'Asia/Jakarta'") ||
    !statisticsTimezoneMigration.includes("p_from at time zone 'Asia/Jakarta'") ||
    statisticsTimezoneMigration.includes("greatest(p_from,now()-interval '30 days')")) {
  console.error('Admin daily statistics and commission-paid dates must use the selected WIB date range.');
  process.exit(1);
}

const appSourceForDriverChecks = readFileSync('index.html', 'utf8');
if (!appSourceForDriverChecks.includes("application?.status==='approved'&&!!application.ktp_image_path&&!!application.face_image_path") ||
    !appSourceForDriverChecks.includes("!availability?.eligible||busyElsewhere")) {
  console.error('Admin driver assignment must exclude drivers without approved KTP and face-document paths.');
  process.exit(1);
}

const notificationPrivilegesMigration = readMigration('restrict_notifications_to_read_only_clients');
if (!notificationPrivilegesMigration.includes('revoke update on table public.notifications from authenticated') ||
    !notificationPrivilegesMigration.includes('drop policy if exists notifications_update_own')) {
  console.error('Client notification records must remain read-only.');
  process.exit(1);
}

if (!appSourceForDriverChecks.includes('accepted_terms_version:"2026-11-12"')) {
  console.error('Signup must record the current legal consent version.');
  process.exit(1);
}
const termsVersionMigration = readMigration('align_signup_terms_version_20261112');
if (!termsVersionMigration.includes("v_terms_version <> '2026-11-12'")) {
  console.error('The database signup trigger must require the current legal consent version.');
  process.exit(1);
}

const productRatingMigration = readMigration('202611120034_add_public_rating_summaries');
if (!productRatingMigration.includes('get_public_product_review_summaries') ||
    !productRatingMigration.includes('get_public_driver_rating_summaries') ||
    !productRatingMigration.includes("set search_path = ''") ||
    !productRatingMigration.includes('cardinality(p_product_ids) <= 100') ||
    !productRatingMigration.includes('cardinality(p_driver_ids) <= 100')) {
  console.error('Public rating summaries must expose aggregate-only data with bounded input arrays and a fixed search_path.');
  process.exit(1);
}
if (!appSourceForDriverChecks.includes("get_public_product_review_summaries") ||
    !appSourceForDriverChecks.includes("get_public_driver_rating_summaries") ||
    !appSourceForDriverChecks.includes('Belum ada ulasan') ||
    !appSourceForDriverChecks.includes('Belum ada penilaian')) {
  console.error('Catalog and assigned-driver UI must display public aggregate rating summaries.');
  process.exit(1);
}

const ratingAccessMigration = readMigration('202611120035_limit_rating_summaries_to_signed_in_users');
if (!ratingAccessMigration.includes('from anon') ||
    !ratingAccessMigration.includes('get_public_product_review_summaries') ||
    !ratingAccessMigration.includes('get_public_driver_rating_summaries')) {
  console.error('Rating summary functions must not be executable by anonymous users.');
  process.exit(1);
}


const driverAssignmentGuardMigration = readMigration('guard_driver_assignment_active_profile');
if (!driverAssignmentGuardMigration.includes("p.role = 'driver'") ||
    !driverAssignmentGuardMigration.includes("p.account_status = 'active'") ||
    !driverAssignmentGuardMigration.includes('for update')) {
  console.error('Driver assignment must lock and verify an active driver profile before assigning work.');
  process.exit(1);
}


const driverAssignmentTrimMigration = readMigration('fix_driver_assignment_document_trim');
if (!driverAssignmentTrimMigration.includes('nullif(pg_catalog.btrim') ||
    driverAssignmentTrimMigration.includes('nullif(pg_catalog.trim(')) {
  console.error('Driver document validation must use the valid pg_catalog.btrim function.');
  process.exit(1);
}


const checkoutAttemptMigration = readMigration('checkout_request_idempotency');
const checkoutRetryPreflightMigration = readMigration('checkout_idempotency_retry_preflight');
const checkoutInProgressMigration = readMigration('checkout_idempotency_in_progress_response');
if (!checkoutFunction.includes('get_checkout_idempotent_result_secure') ||
    !checkoutFunction.includes('checkout_cart_idempotent_secure') ||
    !checkoutFunction.includes('idempotency_key') ||
    checkoutFunction.includes('rpc("checkout_cart_secure"')) {
  console.error('Checkout Edge Function must use the protected idempotent server RPC path only.');
  process.exit(1);
}
if (!checkoutAttemptMigration.includes('primary key (buyer_id, idempotency_key)') ||
    !checkoutAttemptMigration.includes('on conflict (buyer_id, idempotency_key) do nothing') ||
    !checkoutAttemptMigration.includes('for update') ||
    !checkoutAttemptMigration.includes('to service_role') ||
    !checkoutAttemptMigration.includes('from public, anon, authenticated, service_role')) {
  console.error('Checkout idempotency must be unique per buyer, serialized, and inaccessible to client roles.');
  process.exit(1);
}
if (!checkoutRetryPreflightMigration.includes("auth.role(), '') <> 'service_role'") ||
    !checkoutRetryPreflightMigration.includes('to service_role') ||
    !checkoutInProgressMigration.includes('_checkout_in_progress')) {
  console.error('Checkout retry preflight must remain service-role-only and detect an in-progress attempt.');
  process.exit(1);
}
if (!appSourceForDriverChecks.includes('async function getCheckoutIdempotencyKey(payload,buyerId=activeBuyerId)') ||
    !appSourceForDriverChecks.includes('function checkoutAttemptStorageKey(buyerId=activeBuyerId)') ||
    !appSourceForDriverChecks.includes('idempotency_key:idempotencyKey') ||
    !appSourceForDriverChecks.includes('clearCheckoutIdempotencyKey(checkoutBuyerId);')) {
  console.error('Buyer checkout must persist a per-account retry key and clear it only after success.');
  process.exit(1);
}

const adminCancellationMigration = readMigration('restore_stock_on_admin_order_cancellation');
if (!adminCancellationMigration.includes('public.is_admin()') ||
    !adminCancellationMigration.includes('for update') ||
    !adminCancellationMigration.includes("v_current_status = 'pending'") ||
    !adminCancellationMigration.includes("v_current_status = 'confirmed'") ||
    !adminCancellationMigration.includes('set stock = p.stock + item_totals.quantity') ||
    !adminCancellationMigration.includes("status = 'failed'")) {
  console.error('Admin cancellation must enforce status transitions and restore reserved stock atomically.');
  process.exit(1);
}

const driverAssignmentMigration = readMigration('fix_driver_assignment_document_trim');
if (!driverAssignmentMigration.includes('public.is_admin()') ||
    !driverAssignmentMigration.includes("p.role = 'driver'") ||
    !driverAssignmentMigration.includes("p.account_status = 'active'") ||
    !driverAssignmentMigration.includes("dp.approval_status = 'approved'") ||
    !driverAssignmentMigration.includes("so.bucket_id = 'driver-private-documents'") ||
    !driverAssignmentMigration.includes("v_order_status <> 'ready_for_pickup'") ||
    !driverAssignmentMigration.includes("d.status in ('assigned','picked_up')")) {
  console.error('Admin dispatch must require an active, approved, documented, and available driver.');
  process.exit(1);
}

const driverProfileScopeMigration = readMigration('scope_driver_profile_visibility_to_related_orders');
const driverProfilePolicy = driverProfileScopeMigration.match(/create policy driver_profiles_read_scoped[\s\S]*?using\s*\(([\s\S]*?)^\);/im);
if (!driverProfilePolicy ||
    !driverProfilePolicy[1].includes('id = (select auth.uid())') ||
    !driverProfilePolicy[1].includes('(select public.is_admin())') ||
    !driverProfilePolicy[1].includes('d.driver_id = driver_profiles.id') ||
    !driverProfilePolicy[1].includes('public.current_user_can_read_delivery_order(d.order_id)')) {
  console.error('Driver profile reads must be limited to the driver, admin, and users who can access an associated order.');
  process.exit(1);
}

const driverReviewTrimMigration = readMigration('fix_driver_application_review_trim_function').toLowerCase();
if (!driverReviewTrimMigration.includes('create or replace function public.admin_review_driver_application') ||
    !driverReviewTrimMigration.includes('pg_catalog.btrim(v_app.ktp_image_path)') ||
    !driverReviewTrimMigration.includes('pg_catalog.btrim(v_app.face_image_path)') ||
    !driverReviewTrimMigration.includes("so.bucket_id = 'driver-private-documents'") ||
    !driverReviewTrimMigration.includes('public.is_admin()') ||
    driverReviewTrimMigration.includes('pg_catalog.trim(')) {
  console.error('Driver application approval must safely trim and verify both stored identity-document paths.');
  process.exit(1);
}


console.log('JavaScript syntax and marketplace security regression checks passed (' + moduleBlocks.length + ' inline module).');


const codOnlyMigration = readMigration('disable_legacy_buyer_order_transfer');
if (html.includes('order_payment_submissions') ||
    html.includes('renderAdminOrderPayment') ||
    html.includes('data-review-order-payment') ||
    !html.includes('Pembayaran pesanan menggunakan COD: bayar tunai saat barang diterima.')) {
  console.error('Buyer orders must use COD only; legacy buyer bank-transfer UI must not be present.');
  process.exit(1);
}
if (!codOnlyMigration.includes('drop policy if exists order_payment_submissions_buyer_insert') ||
    !codOnlyMigration.includes('drop policy if exists order_payment_submissions_buyer_resubmit')) {
  console.error('COD-only migration must remove buyer insert/resubmit policies for legacy order transfers.');
  process.exit(1);
}


const buyerCartSource = readFileSync('buyer/index.html', 'utf8');
for (const [surface, source] of [['website', html], ['buyer WebView', buyerCartSource]]) {
  const stateDeclaration = source.indexOf('let cartVerificationPending=false,cartVerificationFailed=false;');
  const firstStateReference = source.indexOf('cartVerificationPending');
  if (stateDeclaration < 0 || stateDeclaration + 4 !== firstStateReference) {
    console.error('Cart verification state must be initialized before any session or catalog handler can reference it on ' + surface + '.');
    process.exit(1);
  }
}

function testBuyerAddToCart() {
  const functionStart = buyerCartSource.indexOf('function addCatalogProductToCart(');
  const functionEnd = buyerCartSource.indexOf('// One delegated click route handles both product cards and the detail dialog.', functionStart);
  if (functionStart < 0 || functionEnd <= functionStart) {
    throw new Error('Could not isolate buyer add-to-cart function for runtime regression test.');
  }
  const addFunction = buyerCartSource.slice(functionStart, functionEnd);
  const messages = [];
  const context = createContext({
    activeBuyerId: 'buyer-A',
    catalogProducts: [{
      id: 'product-A',
      name: 'Produk uji',
      price: 12000,
      stock: 2,
      shop_id: 'shop-A',
      shops: { name: 'Toko Uji' }
    }],
    checkoutInProgress: false,
    cartVerificationPending: false,
    cartVerificationFailed: false,
    cart: {},
    message: (...args) => messages.push(args),
    saveCart: () => {},
    renderCart: () => {},
    showBuyerWorkspacePage: () => {},
    window: { openMarketplaceCart: () => {} },
    $: () => ({ open: false, close() {} })
  });
  runInContext(addFunction, context);
  assert.equal(context.addCatalogProductToCart('product-A', null, false), true,
    'a signed-in buyer can add an active catalog product');
  assert.equal(context.cart['product-A'].quantity, 1,
    'first add creates quantity one');
  assert.equal(context.addCatalogProductToCart('product-A', null, false), true,
    'buyer can add the same product again');
  assert.equal(context.cart['product-A'].quantity, 2,
    'repeated add increments quantity');
  assert.equal(context.addCatalogProductToCart('product-A', null, false), false,
    'adding beyond available stock is rejected');
  assert.equal(context.cart['product-A'].quantity, 2,
    'stock rejection does not mutate cart quantity');

  context.cartVerificationPending = true;
  assert.equal(context.addCatalogProductToCart('product-A', null, false), false,
    'cart changes are blocked while catalog verification is pending');
  context.cartVerificationPending = false;
  context.cartVerificationFailed = true;
  assert.equal(context.addCatalogProductToCart('product-A', null, false), false,
    'cart changes are blocked after failed verification');
  context.cartVerificationFailed = false;
  context.checkoutInProgress = true;
  assert.equal(context.addCatalogProductToCart('product-A', null, false), false,
    'cart changes are blocked during checkout');
  context.checkoutInProgress = false;
  context.activeBuyerId = null;
  assert.equal(context.addCatalogProductToCart('product-A', null, false), false,
    'guest cannot add products to buyer cart');
  assert.ok(messages.length >= 5, 'blocked actions provide user feedback');
}
testBuyerAddToCart();
const checkoutButtonStatePattern = /finally\s*\{\s*checkoutInProgress\s*=\s*false\s*;\s*button\.textContent\s*=\s*originalButtonText\s*;\s*renderCart\(\)\s*;\s*\}/;
for (const [surface, source] of [['website', html], ['buyer WebView', buyerCartSource]]) {
  if (!checkoutButtonStatePattern.test(source)) {
    console.error('Checkout must restore its button through renderCart() so verification and unavailable-item guards remain enforced on ' + surface + '.');
    process.exit(1);
  }
}
const unavailablePriceLabel = "const priceLabel=unavailable?'Harga tidak tersedia':formatRupiah(p.price);";
for (const [surface, source] of [['website', html], ['buyer WebView', buyerCartSource]]) {
  if (!source.includes(unavailablePriceLabel) || !source.includes("+' • '+priceLabel+'</div>'+controls")) {
    console.error('Unavailable cart items must not display a stale cached product price on ' + surface + '.');
    process.exit(1);
  }
}

for (const [surface, source] of [['website', html], ['buyer WebView', buyerCartSource]]) {
  const keyFunctionStart = source.indexOf('async function getCheckoutIdempotencyKey(');
  const keyFunctionEnd = source.indexOf('function clearCheckoutIdempotencyKey(', keyFunctionStart);
  const keyFunction = keyFunctionStart >= 0 && keyFunctionEnd > keyFunctionStart
    ? source.slice(keyFunctionStart, keyFunctionEnd)
    : '';
  const checkoutHandlerStart = source.indexOf("$('checkoutButton').addEventListener('click',async()=>{");
  const checkoutHandlerEnd = source.indexOf('function renderBuyerCODPayment(order)', checkoutHandlerStart);
  const checkoutHandler = checkoutHandlerStart >= 0 && checkoutHandlerEnd > checkoutHandlerStart
    ? source.slice(checkoutHandlerStart, checkoutHandlerEnd)
    : '';
  if (!source.includes('function checkoutAttemptStorageKey(buyerId=activeBuyerId)') ||
      !keyFunction.includes('async function getCheckoutIdempotencyKey(payload,buyerId=activeBuyerId)') ||
      !keyFunction.includes('if(activeBuyerId!==requestBuyerId)throw new Error(') ||
      !source.includes('let memoryCheckoutAttempts=new Map();') ||
      !keyFunction.includes('const memoryAttempt=memoryCheckoutAttempts.get(requestBuyerId);') ||
      !keyFunction.includes('memoryCheckoutAttempts.set(requestBuyerId,attempt);') ||
      !keyFunction.includes('buyerId:requestBuyerId') ||
      !source.includes('function clearCheckoutIdempotencyKey(buyerId=activeBuyerId)') ||
      !source.includes('memoryCheckoutAttempts.delete(buyerId);') ||
      !checkoutHandler.includes('const checkoutBuyerId=activeBuyerId;') ||
      !checkoutHandler.includes('getCheckoutIdempotencyKey(checkoutPayload,checkoutBuyerId)') ||
      (checkoutHandler.match(/if\(activeBuyerId!==checkoutBuyerId\)return;/g)||[]).length !== 2 ||
      !checkoutHandler.includes('clearCheckoutIdempotencyKey(checkoutBuyerId);') ||
      !checkoutHandler.includes('if(activeBuyerId===checkoutBuyerId)message(')) {
    console.error('Checkout idempotency and completion must stay bound to the buyer session that initiated the request on ' + surface + '.');
    process.exit(1);
  }
}

function createCheckoutTestStorage({ unavailable = false } = {}) {
  const values = new Map();
  return {
    values,
    getItem(key) {
      if (unavailable) throw new Error('Storage unavailable');
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      if (unavailable) throw new Error('Storage unavailable');
      values.set(key, value);
    },
    removeItem(key) {
      if (unavailable) throw new Error('Storage unavailable');
      values.delete(key);
    }
  };
}

async function testCheckoutSessionIsolation(surface, source) {
  const helperStart = source.indexOf('function checkoutAttemptStorageKey(');
  let helperEnd = source.indexOf('function addCatalogProductToCart', helperStart);
  if (helperEnd < 0) helperEnd = source.indexOf('function renderCart', helperStart);
  if (helperStart < 0 || helperEnd <= helperStart) {
    throw new Error('Could not isolate checkout idempotency helpers for ' + surface + '.');
  }
  const helperSource = source.slice(helperStart, helperEnd);
  const makeContext = (buyerId, storage, cryptoImpl = { subtle: webcrypto.subtle, randomUUID }) => {
    const context = createContext({
      activeBuyerId: buyerId,
      memoryCheckoutAttempts: new Map(),
      localStorage: storage,
      crypto: cryptoImpl,
      TextEncoder
    });
    runInContext(helperSource, context);
    return context;
  };
  const payload = {
    items: [{ product_id: '00000000-0000-4000-8000-000000000001', quantity: 1 }],
    delivery_address: 'Alamat pengiriman untuk pengujian',
    notes: '',
    voucher_code: null
  };

  const persistentStorage = createCheckoutTestStorage();
  const persistentContext = makeContext('buyer-A', persistentStorage);
  const keyA = await persistentContext.getCheckoutIdempotencyKey(payload, 'buyer-A');
  persistentContext.activeBuyerId = 'buyer-B';
  const keyB = await persistentContext.getCheckoutIdempotencyKey(payload, 'buyer-B');
  assert.notEqual(keyA, keyB, surface + ': different buyers must not share an idempotency key');
  persistentContext.activeBuyerId = 'buyer-A';
  assert.equal(await persistentContext.getCheckoutIdempotencyKey(payload, 'buyer-A'), keyA,
    surface + ': retry must reuse the original buyer key');
  persistentContext.activeBuyerId = 'buyer-B';
  persistentContext.clearCheckoutIdempotencyKey('buyer-A');
  assert.equal(persistentStorage.values.has('pasar-hanakau-checkout-attempt-buyer-B'), true,
    surface + ': clearing one buyer must preserve another buyer key');

  const memoryOnlyContext = makeContext('buyer-A', createCheckoutTestStorage({ unavailable: true }));
  const memoryKeyA = await memoryOnlyContext.getCheckoutIdempotencyKey(payload, 'buyer-A');
  memoryOnlyContext.activeBuyerId = 'buyer-B';
  const memoryKeyB = await memoryOnlyContext.getCheckoutIdempotencyKey(payload, 'buyer-B');
  memoryOnlyContext.activeBuyerId = 'buyer-A';
  assert.equal(await memoryOnlyContext.getCheckoutIdempotencyKey(payload, 'buyer-A'), memoryKeyA,
    surface + ': in-memory retry must remain scoped to its original buyer');
  assert.notEqual(memoryKeyA, memoryKeyB,
    surface + ': storage fallback must not reuse another buyer key');

  let resolveDigest;
  const delayedCrypto = {
    randomUUID,
    subtle: { digest: () => new Promise(resolve => { resolveDigest = resolve; }) }
  };
  const raceContext = makeContext('buyer-A', createCheckoutTestStorage(), delayedCrypto);
  const pendingKey = raceContext.getCheckoutIdempotencyKey(payload, 'buyer-A');
  raceContext.activeBuyerId = 'buyer-B';
  assert.equal(typeof resolveDigest, 'function', surface + ': fingerprint should start before the session changes');
  resolveDigest(new Uint8Array(32).buffer);
  await assert.rejects(pendingKey, /Sesi pembeli berubah/,
    surface + ': account switch during fingerprint must abort checkout key generation');
}

await testCheckoutSessionIsolation('website', html);
await testCheckoutSessionIsolation('buyer WebView', buyerCartSource);

if (!buyerCartSource.includes('let cartVerificationRequestId=0,nativeCartImportRequestId=0,nativeCartImportBusy=false;') ||
    !buyerCartSource.includes('const verificationBuyerId=activeBuyerId;') ||
    !buyerCartSource.includes('if(verificationRequestId!==cartVerificationRequestId||activeBuyerId!==verificationBuyerId)return;') ||
    !buyerCartSource.includes('const buyerIdAtStart=activeBuyerId;') ||
    !buyerCartSource.includes('if(requestId!==nativeCartImportRequestId||activeBuyerId!==buyerIdAtStart)return;') ||
    !buyerCartSource.includes('if(requestId===nativeCartImportRequestId&&activeBuyerId===buyerIdAtStart){nativeCartImportBusy=false;renderCart();}') ||
    !buyerCartSource.includes('cartVerificationRequestId++;nativeCartImportRequestId++;nativeCartImportBusy=false;') ||
    !buyerCartSource.includes('function reconcileCartWithCatalog(products)') ||
    !buyerCartSource.includes(".in('id',cartProductIds)") ||
    !buyerCartSource.includes('const price=Number(latest.price),stock=Number(latest.stock)') ||
    !buyerCartSource.includes('quantity=Math.min(Math.max(1,Math.floor(oldQuantity)),stock)') ||
    !buyerCartSource.includes('if(Object.values(cart).some(p=>p.unavailable))') ||
    !buyerCartSource.includes('cartVerificationPending||cartVerificationFailed')) {
  console.error('Buyer cart must refresh current prices and stock, preserve unavailable items for removal, and block unsafe checkout.');
  process.exit(1);
}

const nativeCartImporterSource = buyerCartSource;
const nativeCartBridgeSource = readFileSync('android/app/src/main/java/id/pasarhanakau/mobile/MainActivity.java', 'utf8');
const nativeHomeSource = readFileSync('android/app/src/main/java/id/pasarhanakau/mobile/NativeHomeActivity.kt', 'utf8');
if (!nativeCartImporterSource.includes('item?.id||item?.product_id') ||
    !nativeHomeSource.includes('put("product_id", item.product.id)') ||
    !nativeCartImporterSource.includes('pasar-hanakau-native-cart-pending') ||
    !nativeCartBridgeSource.includes("localStorage.setItem('pasar-hanakau-native-cart-pending'") ||
    !nativeCartBridgeSource.includes("new Event('pasarhanakau:native-cart-pending'")) {
  console.error('Native cart bridge must accept the product_id field emitted by Android and hand it off to the buyer WebView.');
  process.exit(1);
}
if (!nativeCartImporterSource.includes('async function importNativeCartPending()') ||
    !nativeCartImporterSource.includes(".select('id,shop_id,name,price,stock,status,shops(name,status)')") ||
    !nativeCartImporterSource.includes('if(!activeBuyerId||!catalogLoaded||nativeCartImportBusy)return;')) {
  console.error('Native cart import must wait for buyer login and revalidate current product, shop, price, and stock.');
  process.exit(1);
}
if (!nativeCartBridgeSource.includes('https://berniaja5036-blip.github.io/PASAR-HANAKAU/buyer/')) {
  console.error('Android WebView must load the dedicated buyer-only route.');
  process.exit(1);
}
if (!nativeHomeSource.includes('data class NativeCartItem(val product: NativeProduct, val quantity: Int, val available: Boolean = true)') ||
    !nativeHomeSource.includes('latest == null -> saved.copy(available = false)') ||
    !nativeHomeSource.includes('latest.stock <= 0 -> NativeCartItem(latest, saved.quantity, available = false)') ||
    !nativeHomeSource.includes('put("available", item.available)') ||
    !nativeHomeSource.includes('val hasUnavailableItems = cart.any { !it.available }') ||
    !nativeHomeSource.includes('enabled = catalogVerified && !hasUnavailableItems && cart.isNotEmpty()') ||
    !nativeHomeSource.includes('Harga dan stok belum berhasil diperiksa.') ||
    !nativeHomeSource.includes('cart.filter { it.available && it.quantity > 0 }')) {
  console.error('Native cart must preserve unavailable products, hide unverified prices, and block checkout until catalog verification succeeds.');
  process.exit(1);
}

if (!nativeHomeSource.includes('private var resumeVersion by mutableStateOf(-1)') ||
    !nativeHomeSource.includes('override fun onResume()') ||
    !nativeHomeSource.includes('resumeVersion += 1') ||
    !nativeHomeSource.includes('NativeMarketplaceHome(\n                    resumeVersion = resumeVersion') ||
    !nativeHomeSource.includes('LaunchedEffect(resumeVersion, refreshRequest)') ||
    !nativeHomeSource.includes('val savedCart = withContext(Dispatchers.IO) { loadSavedCart(context) }') ||
    !nativeHomeSource.includes('cart = reconcileSavedCart(savedCart, latestProducts)') ||
    !nativeHomeSource.includes('onRetryCatalog = { refreshRequest++ }') ||
    !nativeHomeSource.includes('TextButton(onClick = onRetryCatalog, enabled = !catalogLoading)')) {
  console.error('Native buyer must reload the persisted cart and reverify catalog on resume, with manual retry when offline.');
  process.exit(1);
}

const androidTokenMigration = readMigration('android_fcm_device_tokens');
const pushNotificationSource = readFileSync('supabase/functions/push-notifications/index.ts', 'utf8');
const nativeMessagingSource = readFileSync('android/app/src/main/java/id/pasarhanakau/mobile/PasarHanakauMessagingService.java', 'utf8');
if (!androidTokenMigration.includes('create table if not exists public.android_push_tokens') ||
    !androidTokenMigration.includes('references auth.users(id) on delete cascade') ||
    !androidTokenMigration.includes('fcm_token text not null unique') ||
    !androidTokenMigration.includes('alter table public.android_push_tokens enable row level security')) {
  console.error('Android FCM token storage must use unique device tokens, auth-user ownership, and RLS.');
  process.exit(1);
}
if (!pushNotificationSource.includes('payload?.action === "register_android_token"') ||
    !pushNotificationSource.includes('payload?.action === "remove_android_token"') ||
    !pushNotificationSource.includes('const user = await authenticatedUser()') ||
    !pushNotificationSource.includes('profile?.account_status !== "active"') ||
    !pushNotificationSource.includes('token.length < 40 || token.length > 4096') ||
    !pushNotificationSource.includes('.eq("user_id", user.id).eq("fcm_token", token)') ||
    !pushNotificationSource.includes('{ onConflict: "fcm_token" }')) {
  console.error('Android FCM registration/removal must authenticate the owner, require an active account, validate tokens, and scope writes to that user.');
  process.exit(1);
}
if (!pushNotificationSource.includes('FIREBASE_SERVICE_ACCOUNT') ||
    !pushNotificationSource.includes('https://fcm.googleapis.com/v1/projects/')) {
  console.error('FCM delivery must use the server-side Firebase HTTP v1 service-account flow.');
  process.exit(1);
}
if (!nativeCartBridgeSource.includes('WebViewCompat.addWebMessageListener') ||
    !nativeCartBridgeSource.includes('Collections.singleton("https://" + APP_HOST)') ||
    !nativeCartBridgeSource.includes('!isMainFrame') ||
    !nativeCartBridgeSource.includes('"registerFcmToken".equals(action)') ||
    !nativeCartBridgeSource.includes('"removeFcmToken".equals(action)') ||
    !nativeCartBridgeSource.includes('register_android_token') ||
    !nativeCartBridgeSource.includes('remove_android_token') ||
    !buyerCartSource.includes('action:"registerFcmToken"') ||
    !buyerCartSource.includes('action:"removeFcmToken"') ||
    !buyerCartSource.includes('PasarHanakauNative.postMessage') ||
    !nativeMessagingSource.includes('void onNewToken(String token)') ||
    !nativeMessagingSource.includes('.putString("fcm_token", token)')) {
  console.error('Origin-bound Android WebView messaging and the authenticated FCM token lifecycle must remain connected.');
  process.exit(1);
}

const androidGradleSource = readFileSync('android/app/build.gradle', 'utf8');
if (!nativeCartBridgeSource.includes('FirebaseApp.getApps(this).isEmpty()') ||
    nativeCartBridgeSource.includes('if (!"buyer".equals(BuildConfig.FLAVOR))') ||
    !androidGradleSource.includes('file("src/${flavor}/google-services.json")') ||
    !androidGradleSource.includes('task.enabled = flavorConfig != null && flavorConfig.exists()')) {
  console.error('Every Android role must register FCM when its own Firebase config exists, while remaining buildable without unregistered partner configs.');
  process.exit(1);
}

const adminOrderMarkupStart = html.indexOf('<h3>Ringkasan pesanan</h3>');
const adminOrderMarkupEnd = html.indexOf('<h3>Pengajuan toko</h3>', adminOrderMarkupStart);
const adminOrderMarkup = adminOrderMarkupStart >= 0 && adminOrderMarkupEnd > adminOrderMarkupStart
  ? html.slice(adminOrderMarkupStart, adminOrderMarkupEnd)
  : '';
const adminOrderFunctionStart = html.indexOf('async function loadAdminOrders(');
const adminOrderFunctionEnd = html.indexOf("$('refreshAdminOrders').addEventListener", adminOrderFunctionStart);
const adminOrderFunction = adminOrderFunctionStart >= 0 && adminOrderFunctionEnd > adminOrderFunctionStart
  ? html.slice(adminOrderFunctionStart, adminOrderFunctionEnd)
  : '';
const adminExportFunctionStart = html.indexOf("$('exportAdminOrders').addEventListener('click',");
const adminExportFunctionEnd = html.indexOf("$('adminOrders').addEventListener('click',async e=>{", adminExportFunctionStart);
const adminExportFunction = adminExportFunctionStart >= 0 && adminExportFunctionEnd > adminExportFunctionStart
  ? html.slice(adminExportFunctionStart, adminExportFunctionEnd)
  : '';
if (!adminOrderMarkup.includes('Laporan mencakup semua pesanan yang sudah dimuat.') ||
    !html.includes('let adminOrdersExportRows=[];') ||
    !adminOrderFunction.includes('adminOrdersExportRows=append?adminOrdersExportRows.concat(exportRows):exportRows;') ||
    !adminExportFunction.includes('const data=adminOrdersExportRows.slice();') ||
    adminExportFunction.includes("supabase.from('orders')") ||
    adminExportFunction.includes('.limit(50)') ||
    !adminExportFunction.includes('pesanan yang sudah dimuat')) {
  console.error('Admin CSV export must include every loaded order page and clearly disclose that older pages must be loaded before export.');
  process.exit(1);
}

const adminOrderFilterStart = html.indexOf('function filterAdminOrders()');
const adminOrderFilterEnd = html.indexOf("$('adminOrderSearch').addEventListener", adminOrderFilterStart);
const adminOrderFilter = adminOrderFilterStart >= 0 && adminOrderFilterEnd > adminOrderFilterStart
  ? html.slice(adminOrderFilterStart, adminOrderFilterEnd)
  : '';
if (!adminOrderMarkup.includes('id="loadMoreAdminOrders"') ||
    !adminOrderMarkup.includes('id="adminOrderPaginationStatus"') ||
    !adminOrderMarkup.includes('aria-live="polite"') ||
    !adminOrderMarkup.includes('Ringkasan status dihitung dari pesanan yang sudah dimuat')) {
  console.error('Admin order history must expose an accessible load-more control and clearly scoped loaded-order summary.');
  process.exit(1);
}
if (!html.includes('const ADMIN_ORDER_PAGE_SIZE=50;') ||
    !adminOrderFunction.includes("order('created_at',{ascending:false}).order('id',{ascending:false})") ||
    !adminOrderFunction.includes("orderQuery.or('created_at.lt.'+adminOrdersCursor.created_at") ||
    !adminOrderFunction.includes("id.lt.'+adminOrdersCursor.id") ||
    !adminOrderFunction.includes('Math.max(ADMIN_ORDER_PAGE_SIZE,loadedBefore)') ||
    !adminOrderFunction.includes('.limit(queryLimit+1)') ||
    !adminOrderFunction.includes("box.insertAdjacentHTML('beforeend',orderCardsHtml)") ||
    !adminOrderFunction.includes('adminOrdersHasMore=fetchedOrders.length>queryLimit') ||
    !html.includes("$('loadMoreAdminOrders').addEventListener('click',()=>loadAdminOrders({append:true}));")) {
  console.error('Admin order history must use stable keyset pagination, preserve loaded rows on refresh, and append older orders without duplicates.');
  process.exit(1);
}
if (!adminOrderFilter.includes('Muat pesanan lebih lama untuk memperluas pencarian.') ||
    !adminOrderFunction.includes('<div class="muted">Pesanan dimuat</div>')) {
  console.error('Admin order filters and summary must disclose that older, not-yet-loaded orders are outside the current search.');
  process.exit(1);
}

const driverTaskMarkupStart = html.indexOf('<div id="driverTasks"');
const driverTaskMarkupEnd = html.indexOf('<div id="driverMessage"', driverTaskMarkupStart);
const driverTaskMarkup = driverTaskMarkupStart >= 0 && driverTaskMarkupEnd > driverTaskMarkupStart
  ? html.slice(driverTaskMarkupStart, driverTaskMarkupEnd)
  : '';
const driverTaskFunctionStart = html.indexOf('async function loadDriverTasks(');
const driverTaskFunctionEnd = html.indexOf("$('refreshDriverTasks').addEventListener", driverTaskFunctionStart);
const driverTaskFunction = driverTaskFunctionStart >= 0 && driverTaskFunctionEnd > driverTaskFunctionStart
  ? html.slice(driverTaskFunctionStart, driverTaskFunctionEnd)
  : '';
if (!driverTaskMarkup.includes('id="loadMoreDriverTasks"') ||
    !driverTaskMarkup.includes('id="driverTaskPaginationStatus"') ||
    !driverTaskMarkup.includes('aria-live="polite"')) {
  console.error('Driver task history must expose an accessible load-more control and pagination status.');
  process.exit(1);
}
if (!html.includes('const DRIVER_TASK_PAGE_SIZE=20;') ||
    !driverTaskFunction.includes("order('assigned_at',{ascending:false}).order('id',{ascending:false})") ||
    !driverTaskFunction.includes("taskQuery.or('assigned_at.lt.'+driverTasksCursor.assigned_at") ||
    !driverTaskFunction.includes('Math.max(DRIVER_TASK_PAGE_SIZE,loadedBefore)') ||
    !driverTaskFunction.includes('.limit(queryLimit+1)') ||
    !driverTaskFunction.includes("box.insertAdjacentHTML('beforeend',taskCardsHtml)") ||
    !driverTaskFunction.includes('driverTasksHasMore=fetchedTasks.length>queryLimit') ||
    !html.includes("$('loadMoreDriverTasks').addEventListener('click',()=>loadDriverTasks({append:true}));")) {
  console.error('Driver task history must use stable keyset pagination and preserve loaded tasks when refreshing.');
  process.exit(1);
}
if (!driverTaskFunction.includes("d.status==='delivered'") ||
    !driverTaskFunction.includes('rawCoordinates.every(value=>value!==null&&value!==undefined&&value!==\'\')')) {
  console.error('Completed driver history should not create active route maps, and map coordinates must be fully present.');
  process.exit(1);
}


const sellerOrderMarkupStart = html.indexOf('<div id="sellerOrders"');
const sellerOrderMarkupEnd = html.indexOf('<div class="tile" id="sellerChatBox"', sellerOrderMarkupStart);
const sellerOrderMarkup = sellerOrderMarkupStart >= 0 && sellerOrderMarkupEnd > sellerOrderMarkupStart
  ? html.slice(sellerOrderMarkupStart, sellerOrderMarkupEnd)
  : '';
const sellerOrderFunctionStart = html.indexOf('async function loadSellerOrders(');
const sellerOrderFunctionEnd = html.indexOf("$('refreshSellerOrders').addEventListener", sellerOrderFunctionStart);
const sellerOrderFunction = sellerOrderFunctionStart >= 0 && sellerOrderFunctionEnd > sellerOrderFunctionStart
  ? html.slice(sellerOrderFunctionStart, sellerOrderFunctionEnd)
  : '';
if (!sellerOrderMarkup.includes('id="loadMoreSellerOrders"') ||
    !sellerOrderMarkup.includes('id="sellerOrderPaginationStatus"') ||
    !sellerOrderMarkup.includes('aria-live="polite"')) {
  console.error('Seller order history must expose an accessible load-more control and pagination status.');
  process.exit(1);
}
if (!html.includes('const SELLER_ORDER_PAGE_SIZE=50;') ||
    !sellerOrderFunction.includes("supabase.rpc('seller_list_orders_page'") ||
    !sellerOrderFunction.includes('p_before_created_at:cursor?.created_at??null') ||
    !sellerOrderFunction.includes('p_before_id:cursor?.id??null') ||
    !sellerOrderFunction.includes('p_page_size:SELLER_ORDER_PAGE_SIZE') ||
    !sellerOrderFunction.includes('page.some(row=>row.has_more===true)') ||
    !sellerOrderFunction.includes('nextRows.length<previousCount&&hasMore') ||
    !sellerOrderFunction.includes("supabase.rpc('seller_list_orders')") ||
    !sellerOrderFunction.includes('sellerOrdersLoaded=nextRows.filter') ||
    !html.includes("$('loadMoreSellerOrders').addEventListener('click',()=>loadSellerOrders({append:true}));")) {
  console.error('Seller order history must use stable server-side keyset pagination, preserve loaded pages on refresh, and retain a safe legacy fallback.');
  process.exit(1);
}

if ((html.match(/\$\('refreshSellerOrders'\)\.addEventListener/g) || []).length !== 1 ||
    !html.includes('let sellerOrdersRequestId=0;') ||
    !sellerOrderFunction.includes('const requestId=++sellerOrdersRequestId;') ||
    !sellerOrderFunction.includes('requestId!==sellerOrdersRequestId')) {
  console.error('Seller order refresh must have one listener and ignore stale responses after the active shop changes.');
  process.exit(1);
}


function createRoleEntryTestElement(initiallyHidden = false) {
  const classes = new Set(initiallyHidden ? ['hidden'] : []);
  return {
    value: '',
    placeholder: '',
    textContent: '',
    style: {},
    classList: {
      add: (...names) => names.forEach(name => classes.add(name)),
      remove: (...names) => names.forEach(name => classes.delete(name)),
      toggle: (name, force) => {
        const enabled = force === undefined ? !classes.has(name) : Boolean(force);
        if (enabled) classes.add(name);
        else classes.delete(name);
        return enabled;
      },
      contains: name => classes.has(name)
    }
  };
}

function testAndroidPartnerRoleAutoEntry(clientRole, expectedRole) {
  const roleButtons = [
    { entryRole: 'buyer', openRegister: 'no' },
    { entryRole: 'buyer', openRegister: 'yes' },
    { entryRole: 'buyer', openRegister: 'no' },
    { entryRole: 'seller', openRegister: 'no' },
    { entryRole: 'driver', openRegister: 'no' },
    { entryRole: 'admin', openRegister: 'no' }
  ].map(({ entryRole, openRegister }) => ({
    dataset: { entryRole, openRegister },
    clickHandler: null,
    addEventListener(name, handler) {
      if (name === 'click') this.clickHandler = handler;
    },
    click() {
      if (this.clickHandler) this.clickHandler();
    }
  }));
  const elementIds = [
    'rolePanel', 'catalogPanel', 'authPanel', 'authTitle', 'authDescription',
    'signUp', 'registrationDetails', 'legalConsent', 'registrationHeading',
    'registerNameLabel', 'registerFullName', 'registerAddressLabel',
    'registerAddress', 'registerPhoneLabel', 'registerPhone', 'password',
    'email', 'authMessage'
  ];
  const elements = new Map(elementIds.map(id => [
    id,
    createRoleEntryTestElement(['authPanel', 'registrationDetails', 'legalConsent'].includes(id))
  ]));
  const context = createContext({
    document: {
      querySelectorAll(selector) {
        assert.equal(selector, '[data-entry-role]');
        return roleButtons;
      },
      querySelector(selector) {
        const match = selector.match(/^\[data-entry-role="(buyer|seller|driver|admin)"\]$/);
        return match
          ? roleButtons.find(button => button.dataset.entryRole === match[1]) || null
          : null;
      }
    },
    window: { location: { search: clientRole ? '?client=' + encodeURIComponent(clientRole) : '' } },
    URLSearchParams,
    $: id => {
      const element = elements.get(id);
      if (!element) throw new Error('Missing role-entry test element: ' + id);
      return element;
    },
    message: () => {}
  });

  const roleEntryStart = html.indexOf('let selectedEntryRole=null;');
  const roleEntryEnd = html.indexOf("$('signIn').addEventListener", roleEntryStart);
  if (roleEntryStart < 0 || roleEntryEnd <= roleEntryStart) {
    throw new Error('Could not isolate Android partner role-entry initialization.');
  }
  runInContext(html.slice(roleEntryStart, roleEntryEnd), context);

  const selectedRole = runInContext('selectedEntryRole', context);
  if (expectedRole === null) {
    assert.equal(selectedRole, null, 'unsupported client role must not auto-enter');
    assert.equal(elements.get('rolePanel').classList.contains('hidden'), false);
    assert.equal(elements.get('authPanel').classList.contains('hidden'), true);
    return;
  }

  assert.equal(selectedRole, expectedRole, expectedRole + ' Android app must open its matching login role');
  assert.equal(runInContext('signupFormJustOpened', context), false,
    expectedRole + ' role entry must initialize signup state before the automatic click');
  assert.equal(elements.get('rolePanel').classList.contains('hidden'), true);
  assert.equal(elements.get('catalogPanel').classList.contains('hidden'), true);
  assert.equal(elements.get('authPanel').classList.contains('hidden'), false);
  assert.equal(
    elements.get('authTitle').textContent,
    'Masuk atau daftar sebagai ' + (expectedRole === 'driver' ? 'Driver' : 'Admin')
  );
  assert.equal(elements.get('signUp').classList.contains('hidden'), expectedRole === 'admin',
    'Admin login must not expose self-registration');
}

testAndroidPartnerRoleAutoEntry('driver', 'driver');
testAndroidPartnerRoleAutoEntry('admin', 'admin');
testAndroidPartnerRoleAutoEntry('buyer', null);
testAndroidPartnerRoleAutoEntry('unknown', null);
console.log('Android Driver/Admin role auto-entry runtime regression checks passed.');
