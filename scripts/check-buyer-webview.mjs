import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const htmlPath = 'buyer/index.html';
const html = readFileSync(htmlPath, 'utf8');
const roles = [...html.matchAll(/data-entry-role="([^"]+)"/g)].map(match => match[1]);
if (new Set(roles).size !== 1 || roles[0] !== 'buyer') {
  throw new Error('Buyer web entry must expose buyer-only login and signup controls.');
}
if (html.includes('id="togglePartnerAccess"') ||
    !html.includes("if(role!=='buyer')") ||
    !html.includes("if(selectedEntryRole!=='buyer')") ||
    !html.includes('item?.id||item?.product_id') ||
    !html.includes('await importNativeCartPending()')) {
  throw new Error('Buyer-only access guards are missing or partner entry is exposed.');
}

const roleGuardIndex = html.indexOf("if(role!=='buyer')");
const buyerFlowIndex = html.indexOf("activePanelRole='buyer'");
const driverLookupIndex = html.indexOf("const {data:driverApplication");
if (!(roleGuardIndex >= 0 && buyerFlowIndex > roleGuardIndex && driverLookupIndex > buyerFlowIndex)) {
  throw new Error('Buyer route must open shopping for buyer accounts even when they have a driver application.');
}

const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
const inlineScripts = scripts.filter(([, attrs]) => !/\bsrc\s*=/i.test(attrs));
if (inlineScripts.length === 0) throw new Error('No inline JavaScript found in buyer entry.');
for (let index = 0; index < inlineScripts.length; index += 1) {
  const result = spawnSync(process.execPath, ['--check', '--input-type=module'], {
    input: inlineScripts[index][2], encoding: 'utf8'
  });
  if (result.status !== 0) {
    process.stderr.write(result.stderr || result.stdout || '');
    throw new Error('Buyer inline JavaScript syntax check failed at block ' + (index + 1));
  }
}

for (const asset of [...html.matchAll(/(?:href|src)="(\.\.\/icons\/[^"]+)"/g)].map(match => match[1])) {
  if (!existsSync(resolve('buyer', asset))) throw new Error('Buyer asset missing: ' + asset);
}
for (const required of ['buyer/manifest.webmanifest','buyer/sw.js','buyer/syarat-ketentuan.html','buyer/kebijakan-privasi.html']) {
  if (!existsSync(required)) throw new Error('Required buyer web file missing: ' + required);
}
const manifest = JSON.parse(readFileSync('buyer/manifest.webmanifest', 'utf8'));
if (manifest.start_url !== './' || manifest.scope !== './') {
  throw new Error('Buyer PWA manifest must remain scoped to /buyer/.');
}
const sw = readFileSync('buyer/sw.js', 'utf8');
if (!sw.includes('pasar-hanakau-buyer-shell-v3') ||
    !sw.includes('self.clients.claim()') ||
    !sw.includes('caches.match("./")')) {
  throw new Error('Buyer service worker shell/cache behavior is incomplete.');
}

const rootHtml = readFileSync('index.html', 'utf8');
for (const [sourcePath, source] of [['index.html', rootHtml], ['buyer/index.html', html]]) {
  const start = source.indexOf('async function loadBuyerOrders({append=false}={})');
  const end = source.indexOf("\nfunction productImageHtml", start);
  const ordersCode = start >= 0 && end > start ? source.slice(start, end) : '';
  for (const required of [
    "eq('buyer_id',requestBuyerId)",
    "created_at.lt.${state.cursor.created_at}",
    "id.lt.${state.cursor.id}",
    ".order('created_at',{ascending:false}).order('id',{ascending:false})",
    ".limit(buyerOrdersPageSize+1)",
    "state.orders=combinedOrders",
    "const preserveLoadedOrders=!append&&state.orders.length>0",
    "const pageDriverInfo=await loadOrderDriverDetails(pageRows.map(order=>order.id))",
    "const itemIds=(pageRows||[])",
    "state.loading=false",
    "loadBuyerOrders({append:true})"
  ]) {
    if (!ordersCode.includes(required)) throw new Error(sourcePath + ' is missing buyer-owned keyset pagination guard: ' + required);
  }
  if (!source.includes('id="loadMoreBuyerOrders"') || !source.includes('id="buyerOrdersPaginationStatus"')) {
    throw new Error(sourcePath + ' is missing the buyer order history pagination controls.');
  }
}

console.log('Buyer-only web entry, buyer order pagination, relative assets, PWA scope, and inline JavaScript verified.');
