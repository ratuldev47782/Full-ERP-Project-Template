// Run once from the project root:  node make-mc.js
const fs = require('fs');
const path = require('path');

const out = new Map(); // nothing is written until every edit has matched
const read = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const cur = (f) => out.get(f) ?? read(f);
function rep(text, find, to, all) {
  if (!text.includes(find)) throw new Error('Text not found: ' + find);
  if (all) return text.split(find).join(to);
  const i = text.indexOf(find);
  return text.slice(0, i) + to + text.slice(i + find.length);
}
function cut(text, from, until, to) {
  const a = text.indexOf(from);
  const b = text.indexOf(until, a);
  if (a < 0 || b < 0) throw new Error('Block not found: ' + from);
  return text.slice(0, a) + to + '\n\n' + text.slice(b);
}
const src = (...fns) => fns.map(String).join('\n\n');

/* ================= code injected into the bulk controllers ================= */
function rowOut(s, b, r, ordered) {
  const requiredQty = calcRequired(r, b.qty);
  const stockQty = round3(s.bulkStock?.get(r.rowId) || 0);
  const needQty = calcNeed(requiredQty, stockQty);
  const orderedQty = ordered.get(r.rowId) || 0;
  return { ...r.toObject(), gmtsModel: s.modelCode, requiredQty, stockQty, needQty, orderedQty, remainingQty: round3(needQty - orderedQty) };
}
async function loadBoms(filter = {}) {
  const styles = await SalesStyle.find(filter);
  for (const s of styles) {
    let changed = false;
    s.boms.forEach((b) => b.rows.forEach((r) => {
      if (!r.rowId) { r.rowId = require('crypto').randomUUID(); changed = true; }
    }));
    if (changed) await s.save();
  }
  const ordered = await orderedByRow(styles.flatMap((s) => s.boms.flatMap((b) => b.rows.map((r) => r.rowId))));
  return styles.flatMap((s) => s.boms.map((b) => ({
    bomId: String(b._id), bomNo: b.bomNo, status: b.status, orderQty: b.qty,
    styleNo: s.styleNo, modelCode: s.modelCode, season: s.season,
    customer: s.customer, brandName: s.brandName, colorName: s.colorName, image: s.image,
    bomRows: b.rows.map((r) => rowOut(s, b, r, ordered)),
  })));
}
// BOMs that are with CAD cannot be ordered yet.
async function loadGroups(customer, supplier, season = '') {
  const filter = { customer };
  if (season) filter.season = String(season).trim().toUpperCase();
  return (await loadBoms(filter))
    .filter((g) => g.status !== 'CAD')
    .map((g) => ({ ...g, items: g.bomRows.filter((r) => !supplier || same(r.supplier, supplier)) }))
    .filter((g) => g.items.length)
    .sort((a, b) => a.styleNo.localeCompare(b.styleNo) || a.bomNo.localeCompare(b.bomNo));
}
async function loadRowInfo(rowIds) {
  const map = new Map();
  for (const g of await loadBoms({ 'boms.rows.rowId': { $in: rowIds } })) {
    for (const r of g.bomRows) {
      if (rowIds.includes(r.rowId)) map.set(r.rowId, { bom: g, row: r, requiredQty: r.requiredQty, orderedQty: r.orderedQty });
    }
  }
  return map;
}
async function loadTrackingBom(bomId) {
  const found = SalesStyle.base.isValidObjectId(bomId) ? await loadBoms({ 'boms._id': bomId }) : [];
  const g = found.find((x) => x.bomId === bomId);
  if (!g) throw new HttpError(404, 'BOM not found.');
  return { bom: { ...g, rows: g.bomRows }, style: g };
}
async function applyStocks(stocks) {
  for (const [rowId, qty] of stocks) {
    await SalesStyle.updateOne({ 'boms.rows.rowId': rowId }, { $set: { [`bulkStock.${rowId}`]: qty } });
  }
}
async function listCustomers(req, res, next) {
  try {
    res.json({ customers: (await SalesStyle.distinct('customer')).filter(Boolean).sort() });
  } catch (error) {
    next(error);
  }
}
async function listTrackingBoms(req, res, next) {
  try {
    res.json({ boms: (await loadBoms()).map(({ bomRows, ...g }) => ({ ...g, rowCount: bomRows.length })) });
  } catch (error) {
    next(error);
  }
}

/* ================= backend ================= */
const dev = 'backend/controllers/DevelopmentControllers/';
const mc = 'backend/controllers/McControllers/';
if (fs.existsSync(mc + 'bulkPoController.js')) throw new Error('MC files already exist. Nothing changed.');

let c = read(dev + 'poController.js');
c = rep(c, 'const { Style, DevelopmentBom, PurchaseOrder,', 'const { SalesStyle, PurchaseOrder,');
c = rep(c, "require('./requirements')", "require('../DevelopmentControllers/requirements')");
c = cut(c, 'async function loadGroups', 'function readStocks', src(rowOut, loadBoms, loadGroups, loadRowInfo, loadTrackingBom));
c = cut(c, 'async function applyStocks', 'async function nextPoNo', src(applyStocks));
c = cut(c, 'async function listCustomers', 'async function listSuppliers', src(listCustomers));
c = rep(c, '`PO-${', '`BPO-${');
c = rep(c, 'PurchaseOrder.find()', "PurchaseOrder.find({ orderType: 'Bulk' })");
c = rep(c, 'PurchaseOrder.create({', "PurchaseOrder.create({\n          orderType: 'Bulk',");
c = rep(c, 'if (!po) throw', "if (!po || po.orderType !== 'Bulk') throw");
c = rep(c, 'module.exports = {', 'module.exports = { loadBoms, loadTrackingBom,');
out.set(mc + 'bulkPoController.js', c);

let t = read(dev + 'trackingController.js');
t = rep(t, 'const { Style, DevelopmentBom, PurchaseOrder,', "const { loadBoms, loadTrackingBom } = require('./bulkPoController');\nconst { PurchaseOrder,");
t = rep(t, "require('./requirements')", "require('../DevelopmentControllers/requirements')");
t = cut(t, 'async function listTrackingBoms', '    const rowIds = bom.rows.map',
  src(listTrackingBoms) + '\n\nasync function getTracking(req, res, next) {\n  try {\n    const { bom, style } = await loadTrackingBom(req.query.bomId);');
out.set(mc + 'bulkTrackingController.js', t);

const M = 'backend/models/model.js';
let m = rep(read(M), '    poNo: { type: String, required: true, unique: true', "    orderType: { type: String, enum: ['Development', 'Bulk'], default: 'Development' },\n    poNo: { type: String, required: true, unique: true");
m = rep(m, 'boms: { type: [salesBomSchema], default: [] },', 'boms: { type: [salesBomSchema], default: [] },\n    bulkStock: { type: Map, of: Number, default: {} }, // rowId -> stock qty for bulk POs');
out.set(M, m);

// Keep bulk POs out of the Development pages.
const patch = (f, find, to) => out.set(f, rep(cur(f), find, to));
patch(dev + 'poController.js', 'PurchaseOrder.find()', "PurchaseOrder.find({ orderType: { $ne: 'Bulk' } })");
patch(dev + 'requirements.js', "{ lines: { $elemMatch: key } }", "{ orderType: { $ne: 'Bulk' }, lines: { $elemMatch: key } }");
patch(dev + 'styleController.js', "{ $unwind: '$lines' },", "{ $match: { orderType: { $ne: 'Bulk' } } },\n        { $unwind: '$lines' },");

const routes = [
  "const bulkPo = require('../controllers/McControllers/bulkPoController');",
  "const bulkTracking = require('../controllers/McControllers/bulkTrackingController');",
  '// ---- MC: bulk Purchase Orders and Order Tracking ----',
  ...['customers:listCustomers', 'suppliers:listSuppliers', 'seasons:listSeasons', 'materials:listMaterials']
    .map((x) => x.split(':')).map(([p, fn]) => `router.get('/bulk/po/${p}', authMiddleware, bulkPo.${fn});`),
  "router.get('/bulk/po', authMiddleware, bulkPo.listPos);",
  "router.post('/bulk/po', authMiddleware, bulkPo.createPo);",
  "router.post('/bulk/po/stock', authMiddleware, bulkPo.saveStock);",
  "router.patch('/bulk/po/:id/line', authMiddleware, bulkPo.updatePoLine);",
  "router.patch('/bulk/po/:id/cancel', authMiddleware, bulkPo.cancelPo);",
  "router.delete('/bulk/po/:id', authMiddleware, bulkPo.deletePo);",
  "router.get('/bulk/tracking/boms', authMiddleware, bulkTracking.listTrackingBoms);",
  "router.get('/bulk/tracking', authMiddleware, bulkTracking.getTracking);",
  "router.put('/bulk/tracking/shipment', authMiddleware, bulkTracking.saveShipment);",
  "router.delete('/bulk/tracking/shipment/:poId/:shipmentId', authMiddleware, bulkTracking.deleteShipment);",
].join('\n');
patch('backend/routes/route.js', 'module.exports = router;', routes + '\n\nmodule.exports = router;');

/* ================= frontend ================= */
const app = 'frontend/app/';
const poDir = ['purchase-order', 'puechase-order'].find((d) => fs.existsSync(`${app}(Development-Pages)/${d}/page.js`));
if (!poDir) throw new Error('Purchase order page not found.');

let p = read(`${app}(Development-Pages)/${poDir}/page.js`);
p = rep(p, '|${g.season}`;', "|${g.season}|${g.bomId || ''}`;");
p = rep(p, "call('/po", "call('/bulk/po", true);
p = rep(p, 'call(`/po', 'call(`/bulk/po', true);
p = rep(p, 'Material Purchase Orders</h2>', 'MC Purchase Orders (Bulk)</h2>');
p = p.split('Development Order Tracking').join('MC Order Tracking').replace(/^\/\/ frontend.*\n/, '');
out.set(app + '(MC-Pages)/mc-purchase-order/page.js', p);

const T = app + '(Development-Pages)/development-order-tracking/page.js';
let k = read(T);
k = rep(k, "'/tracking", "'/bulk/tracking", true);
k = rep(k, '`/tracking', '`/bulk/tracking', true);
k = rep(k, 'const qs = `styleNo=${encodeURIComponent(b.styleNo)}&modelCode=${encodeURIComponent(b.modelCode)}&season=${encodeURIComponent(b.season)}`;', 'const qs = `bomId=${b.bomId}`;');
k = rep(k, 'key={r.bomNo}', 'key={r.bomId}');
k = rep(k, 'Development Order Tracking</h2>', 'MC Order Tracking (Bulk)</h2>');
k = k.replace(/href="\/pu\w*chase-order"/, 'href="/mc-purchase-order"').split('Material Purchase Orders').join('MC Purchase Orders').replace(/^\/\/ frontend.*\n/, '');
out.set(app + '(MC-Pages)/mc-order-tracking/page.js', k);
out.set(T, read(T).replace('href="/puechase-order"', `href="/${poDir}"`)); // fix broken link

const A = app + 'components/AppShell.js';
let s = read(A).replace(/^<ArrowDownUp \/>\n/m, ''); // stray JSX
s = s.replace("href: '/purchase-order'", `href: '/${poDir}'`);
s = rep(s, '// CAD pages:', "// MC pages: bulk material purchasing.\nconst MC_LINKS = [\n  { href: '/mc-purchase-order', label: 'MC Purchase Orders', icon: ArrowDownUp },\n  { href: '/mc-order-tracking', label: 'MC Order Tracking', icon: ClipboardList },\n];\n\n// CAD pages:");
const cadNav = s.match(/ *<nav [^>]*aria-labelledby="cad-pages-label">/);
if (!cadNav) throw new Error('CAD menu not found in AppShell.');
s = rep(s, cadNav[0], `          <nav className="mt-4 space-y-1 border-t border-zinc-200 pt-3" aria-labelledby="mc-pages-label">
            <p id="mc-pages-label" className={\`px-3 pb-1 text-xs font-medium text-zinc-500 \${hideWhenCollapsed}\`}>
              MC Pages
            </p>
            {MC_LINKS.map(renderLink)}
          </nav>

${cadNav[0]}`);
out.set(A, s);

/* ================= write ================= */
for (const [file, text] of out) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  console.log('written', file);
}