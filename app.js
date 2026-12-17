'use strict';
/* Little Loom admin. Data is stored in this browser (localStorage), so everything you save stays after a refresh. */

/* ================= Helpers ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const KEY = 'littleloom-admin-v2';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoDate(new Date());
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmt = d => { if (!d) return '-'; const [y, m, dd] = String(d).slice(0, 10).split('-'); return `${+dd} ${MON[m - 1]} ${y}`; };
const fmtAt = at => { const t = new Date(at); return `${fmt(isoDate(t))}, ${pad(t.getHours())}:${pad(t.getMinutes())}`; };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const text = h => { const t = document.createElement('div'); t.innerHTML = h; return t.textContent; };
const TONE = { Paid: 'ok', Delivered: 'ok', Active: 'ok', Present: 'ok', Received: 'ok', Refunded: 'info', Completed: 'ok', 'In stock': 'ok', Packed: 'info', Placed: 'info', 'Out for delivery': 'info', Ordered: 'info', Scheduled: 'info', 'Returned to supplier': 'info',
  Pending: 'warn', Unpaid: 'warn', Late: 'warn', 'Low stock': 'warn', 'Part received': 'warn', 'Half day': 'warn', 'On leave': 'warn', Leave: 'warn', Expired: 'bad', Cancelled: 'bad', Rejected: 'bad', 'Out of stock': 'bad', Inactive: 'bad', 'Written off': 'bad', Restocked: 'ok' };
const st = t => `<span class="chip ${TONE[t] || 'info'}">${esc(t)}</span>`;
const AGES = ['Newborn', '1-3 years', '4-7 years', '8-14 years'];
const ROLES = ['Owner', 'Manager', 'Cashier', 'Stock keeper'];
const MODULES = [['dashboard', 'Dashboard'], ['products', 'Products'], ['inventory', 'Inventory'], ['purchases', 'Purchases'], ['billing', 'New bill'], ['orders', 'Orders'], ['invoices', 'Invoices'], ['returns', 'Returns'], ['customers', 'Customers'], ['offers', 'Offers'], ['accounts', 'Accounts'], ['reports', 'Reports'], ['staff', 'Staff and roles'], ['settings', 'Settings']];
const VIEW_MOD = { dashboard: 'dashboard', products: 'products', 'product-form': 'products', categories: 'products', inventory: 'inventory', purchases: 'purchases', billing: 'billing', orders: 'orders', 'order-detail': 'orders', invoices: 'invoices', 'invoice-view': 'invoices', returns: 'returns', customers: 'customers', 'customer-detail': 'customers', offers: 'offers', accounts: 'accounts', reports: 'reports', 'report-view': 'reports', staff: 'staff', settings: 'settings' };
const PERIODS = ['Today', 'This month', 'Last month', 'This year', 'All time'];

/* ================= Data store ================= */
let DB;
const S = { user: null, view: 'dashboard', sel: {}, ls: {}, draft: null, period: 'This month', rep: 'Sales report', ok: null };

function fresh() {
  const all = Object.fromEntries(MODULES.map(m => [m[0], true]));
  const some = list => Object.fromEntries(MODULES.map(m => [m[0], list.includes(m[0])]));
  return {
    seq: { orders: 1000 },
    categories: [], brands: [], taxes: [], products: [], moves: [], damaged: [], suppliers: [], pos: [], grn: [], supay: [],
    customers: [], orders: [], invoices: [], returns: [], offers: [], expenses: [], staff: [], attendance: [], held: [],
    cart: { items: [], customerId: 0, coupon: '', type: 'Counter sale' },
    perms: { Owner: all, Manager: some(['dashboard', 'products', 'inventory', 'purchases', 'billing', 'orders', 'invoices', 'returns', 'customers', 'offers', 'reports']),
      Cashier: some(['billing', 'orders', 'invoices', 'returns', 'customers']), 'Stock keeper': some(['dashboard', 'products', 'inventory', 'purchases']) },
    settings: { shop: { name: 'Little Loom', phone: '', email: '', address: '', gstin: '' }, invoice: { prefix: 'INV-', next: 2001, paper: 'A4', footer: 'Exchange within 7 days with the bill.' },
      notify: { lowstock: true, orders: true, supplier: false, daily: false } }
  };
}
const nid = k => (DB.seq[k] = (DB.seq[k] || 0) + 1);
function save() { try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch (e) { /* storage full or blocked */ } }
function load() {
  try { DB = JSON.parse(localStorage.getItem(KEY)); } catch (e) { DB = null; }
  if (!DB) { DB = fresh(); seed(); save(); }
}
const byId = (coll, id) => DB[coll].find(r => r.id == id);
const nameOf = (coll, id) => (byId(coll, id) || {}).name || '-';
const custName = id => (id ? nameOf('customers', id) : 'Walk-in customer');
const stockOf = p => p.variants.reduce((s, v) => s + v.stock, 0);
const qtyOf = o => o.lines.reduce((s, l) => s + l.qty, 0);
const stockStatus = p => (stockOf(p) === 0 ? 'Out of stock' : p.variants.some(v => v.stock <= p.reorder) ? 'Low stock' : 'In stock');
const stockRows = () => DB.products.flatMap(p => p.variants.map(v => ({ id: `${p.id}|${v.id}`, p, v })));
const lowRows = () => stockRows().filter(x => x.v.stock <= x.p.reorder);
const can = m => !m || (S.user && (S.user.role === 'Owner' || (DB.perms[S.user.role] || {})[m] === true));

function logMove(p, v, type, qty, ref, note) {
  v.stock += qty;
  DB.moves.push({ id: nid('moves'), at: new Date().toISOString(), pid: p.id, pname: p.name, vlabel: `${v.size} / ${v.colour}`, type, qty, bal: v.stock, ref: ref || '', note: note || '', by: S.user ? S.user.name : 'System' });
}

function commitProduct(id, f, vars) {
  let p = id ? byId('products', id) : null;
  if (!p) { p = { id: nid('products'), variants: [], images: [] }; DB.products.push(p); }
  Object.assign(p, f);
  const keep = new Set(vars.map(v => v.id));
  p.variants = p.variants.filter(v => keep.has(v.id));
  vars.forEach(d => {
    const v = p.variants.find(x => x.id === d.id);
    if (v) { v.size = d.size; v.colour = d.colour; return; }
    const nv = { id: d.id, size: d.size, colour: d.colour, stock: 0 };
    p.variants.push(nv);
    if (d.stock > 0) logMove(p, nv, 'Opening stock', d.stock, '', 'New product');
  });
  return p;
}

/* ---------- Sample data (one or two records, created through the same code the app uses) ---------- */
function seed() {
  const cat = n => { const c = { id: nid('categories'), name: n }; DB.categories.push(c); return c.id; };
  const infants = cat('Infants'), girls = cat('Girls');
  DB.brands.push({ id: nid('brands'), name: 'Little Loom' });
  DB.taxes.push({ id: nid('taxes'), name: 'Garments up to ₹1,000', rate: 5 }, { id: nid('taxes'), name: 'Garments above ₹1,000', rate: 12 });
  DB.staff.push({ id: nid('staff'), name: 'Anitha K.', role: 'Owner', phone: '98940 11223', email: 'admin@littleloom.in', pw: 'admin123', status: 'Active' },
    { id: nid('staff'), name: 'Priya R.', role: 'Cashier', phone: '90039 77120', email: 'priya@littleloom.in', pw: 'cashier123', status: 'Active' });
  const mk = (name, sku, categoryId, age, cost, price, vars) => commitProduct(null, { name, sku, categoryId, brandId: 1, fabric: '100% cotton', gender: categoryId === girls ? 'Girls' : 'Unisex', age, cost, price, gst: 5, reorder: 8, desc: '' },
    vars.map(([size, colour, stock]) => ({ id: nid('variants'), size, colour, stock })));
  mk('Cotton romper', 'LL-ROM-001', infants, 'Newborn', 320, 549, [['0-3 m', 'Sky blue', 20], ['3-6 m', 'Mint', 12]]);
  mk('Floral frock', 'LL-FRK-014', girls, '4-7 years', 420, 799, [['5-6 yrs', 'Pink', 6]]);
  DB.suppliers.push({ id: nid('suppliers'), name: 'Sri Textiles', phone: '98421 55012', city: 'Tiruppur', gstin: '', outstanding: 12000 });
  DB.pos.push({ id: nid('pos'), supplierId: 1, productId: 2, qty: 40, cost: 420, date: today(), status: 'Ordered', recv: 0 });
  DB.customers.push({ id: nid('customers'), name: 'Meera Nair', phone: '98765 43210', email: '', points: 0 });
  DB.offers.push({ id: nid('offers'), type: 'Coupon', name: 'WELCOME10', percent: 10, applies: 'all', from: '2026-01-01', till: '2027-12-31' });
  DB.expenses.push({ id: nid('expenses'), category: 'Rent', amount: 22000, date: today(), note: 'Monthly shop rent' });
  DB.attendance.push({ id: nid('attendance'), staffId: 1, date: today(), status: 'Present', in: '09:30', out: '' });
  DB.cart = { items: [{ pid: 1, vid: 1, q: 2 }, { pid: 2, vid: 3, q: 1 }], customerId: 1, coupon: '', type: 'Counter sale' };
  completeSale('UPI');
}

/* ================= Toast, modal ================= */
let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('off'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('off'), 3000); }
function modal(title, body, okLabel, onOk, opts = {}) {
  S.ok = onOk;
  $('#modalRoot').innerHTML = `<div class="overlay" data-act="overlay"><div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-h">${esc(title)}</div>
    <div class="modal-b">${body}<p class="form-err" id="modalErr" role="alert"></p></div><div class="modal-f"><button class="btn" data-act="close">${okLabel ? 'Cancel' : 'Close'}</button>
    ${okLabel ? `<button class="btn ${opts.danger ? 'danger' : 'primary'}" data-act="modal-ok">${okLabel}</button>` : ''}</div></div></div>`;
  const f = $('#modalRoot input:not([type=hidden]), #modalRoot select'); if (f) f.focus();
}
const closeModal = () => { $('#modalRoot').innerHTML = ''; S.ok = null; };
const fail = m => { const e = $('#modalErr'); if (e) e.textContent = m; return false; };
const confirmBox = (title, bodyHtml, okLabel, fn) => modal(title, bodyHtml, okLabel, () => { fn(); }, { danger: /delete|cancel|write|reject|remove|reset|clear/i.test(okLabel) });

/* ================= Forms ================= */
const optPair = o => (Array.isArray(o) ? o : [o, o]);
function fieldHTML(f, val) {
  const v = val ?? f.def ?? '';
  const opts = typeof f.opts === 'function' ? f.opts() : f.opts;
  let ctl;
  if (f.t === 'select') ctl = `<select name="${f.k}">${(opts || []).map(o => { const [a, b] = optPair(o); return `<option value="${esc(a)}"${String(v) === String(a) ? ' selected' : ''}>${esc(b)}</option>`; }).join('')}</select>`;
  else if (f.t === 'textarea') ctl = `<textarea name="${f.k}" rows="2">${esc(v)}</textarea>`;
  else ctl = `<input name="${f.k}" type="${f.t || 'text'}" value="${esc(v)}"${f.min != null ? ` min="${f.min}"` : ''}${f.max != null ? ` max="${f.max}"` : ''}${f.ph ? ` placeholder="${esc(f.ph)}"` : ''}${f.t === 'password' ? ' autocomplete="new-password"' : ''}>`;
  return `<div class="field"><label>${esc(f.l)}${f.req === true ? ' *' : ''}</label>${ctl}</div>`;
}
function readFields(fields, isEdit) {
  const vals = {};
  for (const f of fields) {
    const el = $(`#modalRoot [name="${f.k}"]`); let v = el ? el.value.trim() : '';
    if (v === '' && (f.req === true || (f.req === 'new' && !isEdit))) return { err: `${f.l} is required` };
    if (f.t === 'number' && v !== '') {
      const n = Number(v); if (!Number.isFinite(n)) return { err: `${f.l} must be a number` };
      if (f.min != null && n < f.min) return { err: `${f.l} must be at least ${f.min}` };
      if (f.max != null && n > f.max) return { err: `${f.l} must be at most ${f.max}` };
      v = n;
    } else if (f.id && v !== '') v = Number(v);
    if (f.t === 'email' && v && !/^\S+@\S+\.\S+$/.test(v)) return { err: 'Enter a valid email address' };
    vals[f.k] = v;
  }
  return { vals };
}

/* ---------- Entities: what each form saves ---------- */
const catOpts = () => DB.categories.map(c => [c.id, c.name]);
const uniq = (coll, k, val, selfId) => DB[coll].some(r => r.id != selfId && String(r[k]).toLowerCase() === String(val).toLowerCase());
const offerState = o => (today() < o.from ? 'Scheduled' : today() > o.till ? 'Expired' : 'Active');
const E = {
  categories: { store: 'categories', noun: 'category', label: r => r.name, fields: [{ k: 'name', l: 'Category name', req: true }],
    check: (v, r) => uniq('categories', 'name', v.name, r.id) && 'That category already exists',
    use: r => DB.products.some(p => p.categoryId == r.id) && 'Products use this category. Move them first.' },
  brands: { store: 'brands', noun: 'brand', label: r => r.name, fields: [{ k: 'name', l: 'Brand name', req: true }],
    check: (v, r) => uniq('brands', 'name', v.name, r.id) && 'That brand already exists',
    use: r => DB.products.some(p => p.brandId == r.id) && 'Products use this brand. Move them first.' },
  taxes: { store: 'taxes', noun: 'tax rate', label: r => r.name, fields: [{ k: 'name', l: 'Name', req: true }, { k: 'rate', l: 'Rate (%)', t: 'number', min: 0, max: 100, req: true }],
    use: r => DB.products.some(p => p.gst === r.rate) && 'Products use this rate.' },
  products: { store: 'products', noun: 'product', label: r => r.name,
    use: r => (DB.orders.some(o => o.lines.some(l => l.pid === r.id)) || DB.pos.some(p => p.productId === r.id)) ? 'This product appears in orders or purchase orders, so it cannot be deleted.' : stockOf(r) > 0 ? 'Move the remaining stock out first (adjust it to zero).' : '' },
  suppliers: { store: 'suppliers', noun: 'supplier', label: r => r.name, def: { outstanding: 0 },
    fields: [{ k: 'name', l: 'Name', req: true }, { k: 'phone', l: 'Phone', t: 'tel' }, { k: 'city', l: 'City' }, { k: 'gstin', l: 'GSTIN' }],
    check: (v, r) => uniq('suppliers', 'name', v.name, r.id) && 'A supplier with this name exists',
    use: r => (DB.pos.some(p => p.supplierId === r.id) || DB.supay.some(p => p.supplierId === r.id) || r.outstanding > 0) && 'This supplier has orders, payments or a balance.' },
  pos: { store: 'pos', noun: 'purchase order', label: r => 'PO-' + r.id, def: { status: 'Ordered', recv: 0 },
    fields: [{ k: 'supplierId', l: 'Supplier', t: 'select', id: true, req: true, opts: () => DB.suppliers.map(s => [s.id, s.name]) },
      { k: 'productId', l: 'Product', t: 'select', id: true, req: true, opts: () => DB.products.map(p => [p.id, p.name]) },
      { k: 'qty', l: 'Quantity', t: 'number', min: 1, req: true }, { k: 'cost', l: 'Cost per piece (₹)', t: 'number', min: 0, req: true }, { k: 'date', l: 'Expected date', t: 'date', req: true }] },
  supay: { store: 'supay', noun: 'payment', def: {},
    fields: [{ k: 'supplierId', l: 'Supplier', t: 'select', id: true, req: true, opts: () => DB.suppliers.map(s => [s.id, `${s.name} (owes ${inr(s.outstanding)})`]) },
      { k: 'amount', l: 'Amount (₹)', t: 'number', min: 1, req: true }, { k: 'mode', l: 'Mode', t: 'select', opts: ['UPI', 'Bank transfer', 'Cash', 'Cheque'] },
      { k: 'date', l: 'Date', t: 'date', req: true, def: today() }, { k: 'note', l: 'Note' }],
    check: v => { const s = byId('suppliers', v.supplierId); return s && v.amount > s.outstanding ? `Amount is more than the ${inr(s.outstanding)} owed` : ''; },
    after: r => { byId('suppliers', r.supplierId).outstanding -= r.amount; } },
  expenses: { store: 'expenses', noun: 'expense', label: r => `${r.category} ${inr(r.amount)}`,
    fields: [{ k: 'category', l: 'Category', t: 'select', opts: ['Rent', 'Electricity', 'Salaries', 'Packing', 'Transport', 'Other'] }, { k: 'amount', l: 'Amount (₹)', t: 'number', min: 1, req: true },
      { k: 'date', l: 'Date', t: 'date', req: true, def: today() }, { k: 'note', l: 'Note' }] },
  customers: { store: 'customers', noun: 'customer', label: r => r.name, def: { points: 0 },
    fields: [{ k: 'name', l: 'Name', req: true }, { k: 'phone', l: 'Phone', t: 'tel', req: true }, { k: 'email', l: 'Email', t: 'email' }],
    check: (v, r) => uniq('customers', 'phone', v.phone, r.id) && 'A customer with this phone number exists',
    use: r => DB.orders.some(o => o.customerId === r.id) && 'This customer has orders.',
    after: (r, isNew) => { if (isNew && S.view === 'billing') DB.cart.customerId = r.id; } },
  offers: { store: 'offers', noun: 'offer', label: r => r.name,
    fields: [{ k: 'type', l: 'Type', t: 'select', opts: ['Discount', 'Coupon', 'Sale'] }, { k: 'name', l: 'Name or coupon code', req: true },
      { k: 'percent', l: 'Discount (%)', t: 'number', min: 1, max: 90, req: true }, { k: 'applies', l: 'Applies to', t: 'select', opts: () => [['all', 'All products'], ...catOpts()] },
      { k: 'from', l: 'Valid from', t: 'date', req: true, def: today() }, { k: 'till', l: 'Valid till', t: 'date', req: true }],
    check: (v, r) => (v.till < v.from ? 'Valid till must be after valid from' : v.type === 'Coupon' && uniq('offers', 'name', v.name, r.id) ? 'That coupon code exists' : ''),
    pre: v => { if (v.type === 'Coupon') v.name = v.name.toUpperCase(); } },
  staff: { store: 'staff', noun: 'staff member', label: r => r.name, def: { status: 'Active' },
    fields: [{ k: 'name', l: 'Name', req: true }, { k: 'role', l: 'Role', t: 'select', opts: ROLES }, { k: 'phone', l: 'Phone', t: 'tel' }, { k: 'email', l: 'Email (login)', t: 'email', req: true },
      { k: 'pw', l: 'Password (6+ characters; leave blank to keep)', t: 'password', req: 'new' }, { k: 'status', l: 'Status', t: 'select', opts: ['Active', 'On leave', 'Inactive'] }],
    check: (v, r, isEdit) => {
      if (uniq('staff', 'email', v.email, r.id)) return 'That email is already used';
      if (v.pw !== '' && v.pw.length < 6) return 'Password must be at least 6 characters';
      if (v.pw === '') delete v.pw;
      if (isEdit && r.role === 'Owner' && (v.role !== 'Owner' || v.status !== 'Active') && DB.staff.filter(s => s.role === 'Owner' && s.status === 'Active').length < 2) return 'There must be at least one active owner';
      if (isEdit && r.id === S.user.id && v.role !== r.role) return 'You cannot change your own role';
      return '';
    },
    use: r => r.id === S.user.id ? 'You cannot delete the account you are signed in with.' : r.role === 'Owner' && DB.staff.filter(s => s.role === 'Owner').length < 2 ? 'The last owner cannot be deleted.' : '',
    gone: r => { DB.attendance = DB.attendance.filter(a => a.staffId !== r.id); } },
  attendance: { store: 'attendance', noun: 'attendance record', label: r => `${nameOf('staff', r.staffId)} on ${fmt(r.date)}`,
    fields: [{ k: 'staffId', l: 'Staff member', t: 'select', id: true, req: true, opts: () => DB.staff.map(s => [s.id, s.name]) }, { k: 'date', l: 'Date', t: 'date', req: true, def: today() },
      { k: 'status', l: 'Status', t: 'select', opts: ['Present', 'Late', 'Half day', 'Leave'] }, { k: 'in', l: 'In time', t: 'time' }, { k: 'out', l: 'Out time', t: 'time' }],
    check: (v, r) => DB.attendance.some(a => a.id !== r.id && a.staffId === v.staffId && a.date === v.date) && 'Attendance for this person and date already exists' }
};

function openForm(ent, id, pre) {
  const c = E[ent]; const rec = id ? byId(c.store, id) : { ...(c.def || {}), ...pre };
  if (id && !rec) return;
  modal((id ? 'Edit ' : 'Add ') + c.noun, c.fields.map(f => fieldHTML(f, rec[f.k])).join(''), id ? 'Save changes' : 'Save ' + c.noun, () => {
    const { err, vals } = readFields(c.fields, !!id); if (err) return fail(err);
    const e2 = c.check && c.check(vals, rec, !!id); if (e2) return fail(e2);
    if (c.pre) c.pre(vals);
    let out;
    if (id) { Object.assign(rec, vals); out = rec; } else { out = { id: nid(c.store), ...(c.def || {}), ...vals }; DB[c.store].push(out); }
    if (c.after) c.after(out, !id);
    save(); refresh(); toast(`${cap(c.noun)} ${id ? 'updated' : 'saved'}`);
  });
}
function deleteRec(ent, id) {
  const c = E[ent]; const rec = byId(c.store, id); if (!rec) return;
  const why = c.use && c.use(rec); if (why) return toast(why);
  confirmBox(`Delete ${c.noun}?`, `<p>${esc(c.label(rec))} will be removed. This cannot be undone.</p>`, 'Delete', () => {
    DB[c.store] = DB[c.store].filter(r => r.id != id); if (c.gone) c.gone(rec); save(); refresh(); toast(`${cap(c.noun)} deleted`);
  });
}

/* ================= Lists: search, filters, pagination, actions ================= */
const flt = (k, all, opts, type) => ({ k, all, opts, type });
const A = (l, act, cls) => [l, act, cls || ''];
const crud = [A('Edit', 'edit'), A('Delete', 'del', 'danger')];
const L = {
  recent: { get: () => [...DB.orders].reverse(), size: 5, plain: 1, empty: 'No orders yet. Create the first bill from New bill.', go: ['order-detail', 'order'],
    cols: ['Order', 'Customer', 'Items', 'Amount', 'Status'], row: o => ['#' + o.id, esc(custName(o.customerId)), qtyOf(o), inr(o.total), st(o.status)] },
  products: { ent: 'products', get: () => DB.products, size: 6, export: 1, ph: 'Search by name or SKU', empty: 'No products match. Add a product to get started.', add: ['Add product', 'new-product'],
    cols: ['Product', 'SKU', 'Category', 'Age group', 'Price', 'Stock', 'Status'], row: p => [esc(p.name), esc(p.sku), esc(nameOf('categories', p.categoryId)), esc(p.age), inr(p.price), stockOf(p), st(stockStatus(p))],
    f: p => ({ category: p.categoryId, age: p.age, status: stockStatus(p) }),
    filters: [flt('category', 'All categories', () => catOpts()), flt('age', 'All ages', () => AGES), flt('status', 'Any stock status', () => ['In stock', 'Low stock', 'Out of stock'])],
    actions: () => [A('Edit', 'edit-product'), A('Delete', 'del', 'danger')] },
  variants: { get: () => (S.draft ? S.draft.variants : []), size: 20, plain: 1, empty: 'No variants yet. Add at least one size and colour.', cols: ['Size', 'Colour', 'Stock'],
    row: v => [esc(v.size), esc(v.colour), v.stock], actions: () => [A('Edit', 'var-edit'), A('Delete', 'var-del', 'danger')] },
  categories: { ent: 'categories', get: () => DB.categories, size: 8, add: ['Add category', 'add'], ph: 'Search categories', empty: 'No categories yet.',
    cols: ['Category', 'Products'], row: c => [esc(c.name), DB.products.filter(p => p.categoryId === c.id).length], actions: () => crud },
  brands: { ent: 'brands', get: () => DB.brands, size: 8, add: ['Add brand', 'add'], ph: 'Search brands', empty: 'No brands yet.',
    cols: ['Brand', 'Products'], row: b => [esc(b.name), DB.products.filter(p => p.brandId === b.id).length], actions: () => crud },
  stock: { get: () => stockRows(), size: 8, export: 1, ph: 'Search product, size or colour', empty: 'No stock to show.',
    cols: ['Product', 'Size', 'Colour', 'In stock', 'Reorder level', 'Status'], row: x => [esc(x.p.name), esc(x.v.size), esc(x.v.colour), x.v.stock, x.p.reorder, st(x.v.stock === 0 ? 'Out of stock' : x.v.stock <= x.p.reorder ? 'Low stock' : 'In stock')],
    f: x => ({ category: x.p.categoryId, level: x.v.stock === 0 ? 'Out of stock' : x.v.stock <= x.p.reorder ? 'Low stock' : 'In stock' }),
    filters: [flt('category', 'All categories', () => catOpts()), flt('level', 'Any level', () => ['In stock', 'Low stock', 'Out of stock'])], actions: () => [A('Adjust', 'adjust')] },
  low: { get: () => lowRows(), size: 8, empty: 'Nothing is running low.', cols: ['Product', 'Size', 'Colour', 'In stock', 'Reorder level'],
    row: x => [esc(x.p.name), esc(x.v.size), esc(x.v.colour), x.v.stock, x.p.reorder], actions: () => [A('Reorder', 'reorder')] },
  moves: { get: () => [...DB.moves].reverse(), size: 10, export: 1, ph: 'Search product, reference or person', empty: 'No stock movements yet.',
    cols: ['When', 'Product', 'Variant', 'Type', 'Change', 'Balance', 'Reference', 'By'],
    row: m => [fmtAt(m.at), esc(m.pname), esc(m.vlabel), esc(m.type), `<b style="color:var(--${m.qty > 0 ? 'ok' : 'bad'})">${m.qty > 0 ? '+' : ''}${m.qty}</b>`, m.bal, esc(m.ref || m.note || '-'), esc(m.by)],
    f: m => ({ type: m.type }), filters: [flt('type', 'All types', () => ['Opening stock', 'Purchase', 'Sale', 'Return', 'Found', 'Count correction', 'Damaged', 'Lost', 'Restocked', 'Cancelled order'])] },
  damaged: { get: () => [...DB.damaged].reverse(), size: 8, ph: 'Search damaged stock', empty: 'No damaged stock recorded. Use Adjust stock and choose Damaged.',
    cols: ['Date', 'Product', 'Variant', 'Qty', 'Note', 'Value lost', 'Status'], row: d => [fmt(d.date), esc(d.pname), esc(d.vlabel), d.qty, esc(d.note || '-'), inr(d.qty * d.cost), st(d.status)],
    f: d => ({ status: d.status }), filters: [flt('status', 'All statuses', () => ['Pending', 'Written off', 'Returned to supplier', 'Restocked'])],
    actions: d => (d.status === 'Pending' ? [A('Write off', 'dmg-off'), A('Return to supplier', 'dmg-ret'), A('Restock', 'dmg-restock')] : []) },
  suppliers: { ent: 'suppliers', get: () => DB.suppliers, size: 8, add: ['Add supplier', 'add'], ph: 'Search suppliers', empty: 'No suppliers yet.',
    cols: ['Supplier', 'Phone', 'City', 'Outstanding'], row: s => [esc(s.name), esc(s.phone || '-'), esc(s.city || '-'), inr(s.outstanding)], actions: () => crud },
  pos: { ent: 'pos', get: () => [...DB.pos].reverse(), size: 8, add: ['Create purchase order', 'add'], ph: 'Search purchase orders', empty: 'No purchase orders yet.',
    cols: ['PO', 'Supplier', 'Product', 'Qty (received)', 'Amount', 'Expected', 'Status'], row: p => ['PO-' + p.id, esc(nameOf('suppliers', p.supplierId)), esc(nameOf('products', p.productId)), `${p.qty} (${p.recv})`, inr(p.qty * p.cost), fmt(p.date), st(p.status)],
    f: p => ({ status: p.status }), filters: [flt('status', 'All statuses', () => ['Ordered', 'Part received', 'Received', 'Cancelled'])],
    actions: p => (p.status === 'Ordered' || p.status === 'Part received' ? [A('Receive', 'po-receive'), ...(p.recv === 0 ? [A('Edit', 'edit'), A('Cancel', 'po-cancel', 'danger')] : [])] : []) },
  grn: { get: () => [...DB.grn].reverse(), size: 8, ph: 'Search receipts', empty: 'Nothing received yet. Use Receive on a purchase order.',
    cols: ['Receipt', 'PO', 'Supplier', 'Product', 'Qty', 'Date'], row: g => ['GRN-' + g.id, 'PO-' + g.poId, esc(nameOf('suppliers', g.supplierId)), esc(g.pname), g.qty, fmt(g.date)] },
  supay: { ent: 'supay', get: () => [...DB.supay].reverse(), size: 8, add: ['Pay supplier', 'add'], ph: 'Search payments', empty: 'No supplier payments yet.',
    cols: ['Date', 'Supplier', 'Mode', 'Amount', 'Note'], row: p => [fmt(p.date), esc(nameOf('suppliers', p.supplierId)), esc(p.mode), inr(p.amount), esc(p.note || '-')],
    f: p => ({ supplier: p.supplierId }), filters: [flt('supplier', 'All suppliers', () => DB.suppliers.map(s => [s.id, s.name]))] },
  orders: { get: () => [...DB.orders].reverse(), size: 8, export: 1, ph: 'Search order number or customer', empty: 'No orders match.', go: ['order-detail', 'order'],
    cols: ['Order', 'Date', 'Customer', 'Type', 'Items', 'Amount', 'Payment', 'Status'], row: o => ['#' + o.id, fmt(o.date), esc(custName(o.customerId)), esc(o.type), qtyOf(o), inr(o.total), st(o.pay.status), st(o.status)],
    f: o => ({ status: o.status, pay: o.pay.status, date: o.date }),
    filters: [flt('status', 'All statuses', () => ['Placed', 'Packed', 'Out for delivery', 'Delivered', 'Cancelled']), flt('pay', 'Any payment', () => ['Paid', 'Pending', 'Refunded']), flt('date', 'Date', null, 'date')] },
  invoices: { get: () => [...DB.invoices].reverse(), size: 8, export: 1, ph: 'Search invoice, order or customer', empty: 'No invoices match.', go: ['invoice-view', 'invoice'],
    cols: ['Invoice', 'Date', 'Order', 'Customer', 'Amount', 'Status'], row: i => { const o = byId('orders', i.orderId); return [esc(i.no), fmt(i.date), '#' + o.id, esc(custName(o.customerId)), inr(o.total), st(o.pay.status === 'Pending' ? 'Unpaid' : o.pay.status)]; },
    f: i => { const s = byId('orders', i.orderId).pay.status; return { status: s === 'Pending' ? 'Unpaid' : s }; }, filters: [flt('status', 'All statuses', () => ['Paid', 'Unpaid', 'Refunded'])] },
  returns: { ent: 'returns', get: () => [...DB.returns].reverse(), size: 8, add: ['New return', 'ret-new'], ph: 'Search returns', empty: 'No returns yet.',
    cols: ['Return', 'Date', 'Invoice', 'Customer', 'Item', 'Qty', 'Type', 'Amount', 'Status'], row: r => ['R-' + r.id, fmt(r.date), esc(r.invNo), esc(r.customer), esc(r.item), r.qty, esc(r.type), inr(r.amount), st(r.status)],
    f: r => ({ status: r.status, type: r.type }), filters: [flt('status', 'All statuses', () => ['Pending', 'Refunded', 'Completed', 'Rejected']), flt('type', 'Return or exchange', () => ['Return', 'Exchange'])],
    actions: r => (r.status === 'Pending' ? [A('Approve', 'ret-ok'), A('Reject', 'ret-no', 'danger')] : []) },
  customers: { ent: 'customers', get: () => DB.customers, size: 8, add: ['Add customer', 'add'], export: 1, ph: 'Search by name or phone', empty: 'No customers yet.', go: ['customer-detail', 'customer'],
    cols: ['Customer', 'Phone', 'Orders', 'Total spent', 'Points'], row: c => { const s = custStats(c.id); return [esc(c.name), esc(c.phone), s.n, inr(s.spent), c.points]; } },
  custOrders: { get: () => DB.orders.filter(o => o.customerId === S.sel.customer).reverse(), size: 6, plain: 1, empty: 'No purchases yet.', go: ['order-detail', 'order'],
    cols: ['Order', 'Date', 'Items', 'Amount', 'Status'], row: o => ['#' + o.id, fmt(o.date), qtyOf(o), inr(o.total), st(o.status)] },
  expenses: { ent: 'expenses', get: () => [...DB.expenses].sort((a, b) => b.date.localeCompare(a.date)), size: 8, add: ['Add expense', 'add'], export: 1, ph: 'Search expenses', empty: 'No expenses yet.',
    cols: ['Date', 'Category', 'Note', 'Amount'], row: e => [fmt(e.date), esc(e.category), esc(e.note || '-'), inr(e.amount)], f: e => ({ category: e.category }),
    filters: [flt('category', 'All categories', () => ['Rent', 'Electricity', 'Salaries', 'Packing', 'Transport', 'Other'])], actions: () => crud },
  received: { get: () => DB.orders.filter(o => o.pay.status === 'Paid').reverse(), size: 8, export: 1, ph: 'Search payments', empty: 'No payments received yet.',
    cols: ['Date', 'Order', 'Customer', 'Mode', 'Amount'], row: o => [fmt(o.pay.paidAt), '#' + o.id, esc(custName(o.customerId)), esc(o.pay.mode), inr(o.total)], f: o => ({ mode: o.pay.mode }), filters: [flt('mode', 'All modes', () => ['Cash', 'UPI', 'Card'])] },
  gst: { get: () => gstRows(), size: 20, plain: 1, empty: 'No taxable sales in this period.', cols: ['Tax rate', 'Taxable value', 'CGST', 'SGST', 'Total tax'], row: r => r.c },
  report: { get: () => repData().rows, size: 10, export: 1, ph: 'Search this report', empty: 'Nothing to show for this period.', cols: () => repData().cols, row: r => r },
  staff: { ent: 'staff', get: () => DB.staff, size: 8, add: ['Add staff', 'add'], ph: 'Search staff', empty: 'No staff yet.',
    cols: ['Name', 'Role', 'Phone', 'Email', 'Status'], row: s => [esc(s.name), esc(s.role), esc(s.phone || '-'), esc(s.email), st(s.status)], f: s => ({ role: s.role, status: s.status }),
    filters: [flt('role', 'All roles', () => ROLES), flt('status', 'Any status', () => ['Active', 'On leave', 'Inactive'])], actions: () => crud },
  attendance: { ent: 'attendance', get: () => [...DB.attendance].sort((a, b) => b.date.localeCompare(a.date)), size: 8, add: ['Mark attendance', 'add'], ph: 'Search by staff name', empty: 'No attendance records.',
    cols: ['Date', 'Staff', 'In', 'Out', 'Status'], row: a => [fmt(a.date), esc(nameOf('staff', a.staffId)), a.in || '-', a.out || '-', st(a.status)], f: a => ({ date: a.date, status: a.status }),
    filters: [flt('date', 'Date', null, 'date'), flt('status', 'Any status', () => ['Present', 'Late', 'Half day', 'Leave'])], actions: () => crud },
  taxes: { ent: 'taxes', get: () => DB.taxes, size: 8, plain: 1, add: ['Add tax rate', 'add'], empty: 'No tax rates.', cols: ['Name', 'Rate'], row: t => [esc(t.name), t.rate + '%'], actions: () => crud }
};
[['discounts', 'Discount'], ['coupons', 'Coupon'], ['sales', 'Sale']].forEach(([k, type]) => {
  L[k] = { ent: 'offers', type, get: () => DB.offers.filter(o => o.type === type), size: 8, add: ['Add ' + type.toLowerCase(), 'add'], ph: 'Search ' + k, empty: `No ${k} yet.`,
    cols: [type === 'Coupon' ? 'Code' : 'Name', 'Discount', 'Applies to', 'Valid from', 'Valid till', 'Status'],
    row: o => [esc(o.name), o.percent + '%', o.applies === 'all' ? 'All products' : esc(nameOf('categories', o.applies)), fmt(o.from), fmt(o.till), st(offerState(o))],
    f: o => ({ status: offerState(o) }), filters: [flt('status', 'Any status', () => ['Active', 'Scheduled', 'Expired'])], actions: () => crud };
});

function listRows(name) {
  const c = L[name], s = S.ls[name] || (S.ls[name] = { q: '', f: {}, p: 1 });
  let rows = c.get().map(r => ({ r, cells: c.row(r), f: c.f ? c.f(r) : {} }));
  const q = s.q.trim().toLowerCase();
  if (q) rows = rows.filter(x => x.cells.map(text).join(' ').toLowerCase().includes(q));
  Object.entries(s.f).forEach(([k, v]) => { if (v) rows = rows.filter(x => String(x.f[k]) === String(v)); });
  return rows;
}
function renderList(name, partial) {
  const host = $(`[data-list="${name}"]`); const c = L[name]; if (!host || !c) return;
  const s = S.ls[name] || (S.ls[name] = { q: '', f: {}, p: 1 });
  if (!partial || !host.firstChild) {
    const tools = [];
    if (!c.plain) tools.push(`<input type="search" data-ls="${name}" value="${esc(s.q)}" placeholder="${esc(c.ph || 'Search')}" aria-label="Search">`);
    (c.filters || []).forEach(fl => {
      if (fl.type === 'date') tools.push(`<input type="date" data-lf="${name}" data-k="${fl.k}" value="${esc(s.f[fl.k] || '')}" title="${esc(fl.all)}" aria-label="${esc(fl.all)}">`);
      else tools.push(`<select data-lf="${name}" data-k="${fl.k}" aria-label="${esc(fl.all)}"><option value="">${esc(fl.all)}</option>${fl.opts().map(o => { const [v, l] = optPair(o); return `<option value="${esc(v)}"${String(s.f[fl.k]) === String(v) ? ' selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`);
    });
    tools.push('<span class="grow"></span>');
    if (c.export) tools.push(`<button class="btn" data-act="export" data-list-name="${name}">Export CSV</button>`);
    if (c.add) tools.push(`<button class="btn primary" data-act="${c.add[1]}" data-ent="${c.ent || ''}"${c.type ? ` data-type="${c.type}"` : ''}>${c.add[0]}</button>`);
    host.innerHTML = (tools.length > 1 ? `<div class="toolbar">${tools.join('')}</div>` : '') + '<div class="card flush"><div class="table-wrap" data-body></div><div class="pager" data-pager></div></div>';
  }
  const rows = listRows(name), size = c.size || 8, pages = Math.max(1, Math.ceil(rows.length / size));
  s.p = Math.min(Math.max(1, s.p), pages);
  const cols = typeof c.cols === 'function' ? c.cols() : c.cols, slice = rows.slice((s.p - 1) * size, s.p * size);
  const hasAct = !!c.actions;
  const body = slice.map(x => {
    const id = x.r && x.r.id; const go = c.go ? ` data-act="open" data-view="${c.go[0]}" data-sel="${c.go[1]}" data-id="${id}"` : '';
    const acts = hasAct ? c.actions(x.r) : [];
    return `<tr${go}>${x.cells.map((h, i) => `<td data-label="${esc(cols[i])}">${h}</td>`).join('')}${hasAct ? `<td class="act"><div class="inline-actions">${acts.map(([l, a, cls]) => `<button class="btn sm ${cls}" data-act="${a}" data-ent="${c.ent || ''}" data-id="${id}">${l}</button>`).join('')}</div></td>` : ''}</tr>`;
  }).join('');
  $('[data-body]', host).innerHTML = `<table class="stack"><thead><tr>${cols.map(h => `<th>${esc(h)}</th>`).join('')}${hasAct ? '<th></th>' : ''}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length + 1}" style="text-align:center;color:var(--mute);padding:28px">${esc(c.empty || 'Nothing to show.')}</td></tr>`}</tbody></table>`;
  const pg = $('[data-pager]', host);
  if (rows.length <= size) pg.style.display = 'none';
  else { pg.style.display = ''; pg.innerHTML = `<span>Showing ${(s.p - 1) * size + 1}-${Math.min(s.p * size, rows.length)} of ${rows.length}</span><span><button class="btn sm" data-act="page" data-list-name="${name}" data-d="-1"${s.p === 1 ? ' disabled' : ''}>Previous</button> <span style="margin:0 6px">Page ${s.p} of ${pages}</span> <button class="btn sm" data-act="page" data-list-name="${name}" data-d="1"${s.p === pages ? ' disabled' : ''}>Next</button></span>`; }
}
function exportCSV(name) {
  const c = L[name], cols = typeof c.cols === 'function' ? c.cols() : c.cols;
  const q = v => '"' + String(v).replace(/"/g, '""') + '"';
  const csv = [cols.map(q).join(','), ...listRows(name).map(x => x.cells.map(h => q(text(h))).join(','))].join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `${name}-${today()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
  toast('Exported ' + a.download);
}

/* ================= Derived figures ================= */
function custStats(id) { const os = DB.orders.filter(o => o.customerId === id && o.status !== 'Cancelled'); return { n: os.length, spent: os.reduce((s, o) => s + o.total, 0) }; }
function inPeriod(d) {
  if (S.period === 'All time') return true; const t = new Date(), [y, m] = d.split('-').map(Number);
  if (S.period === 'Today') return d === today();
  if (S.period === 'This month') return y === t.getFullYear() && m === t.getMonth() + 1;
  if (S.period === 'Last month') { const l = new Date(t.getFullYear(), t.getMonth() - 1, 1); return y === l.getFullYear() && m === l.getMonth() + 1; }
  return y === t.getFullYear();
}
const liveOrders = () => DB.orders.filter(o => o.status !== 'Cancelled' && inPeriod(o.date));
function gstRows() {
  const by = {}; liveOrders().forEach(o => o.lines.forEach(l => { const r = by[l.rate] || (by[l.rate] = { tax: 0, gst: 0 }); r.tax += l.net; r.gst += l.gst; }));
  const rows = Object.entries(by).sort((a, b) => a[0] - b[0]).map(([rate, v]) => ({ c: [rate + '%', inr(v.tax), inr(v.gst / 2), inr(v.gst / 2), inr(v.gst)] }));
  const T = Object.values(by).reduce((s, v) => ({ tax: s.tax + v.tax, gst: s.gst + v.gst }), { tax: 0, gst: 0 });
  if (rows.length) rows.push({ c: ['<b>Total</b>', `<b>${inr(T.tax)}</b>`, `<b>${inr(T.gst / 2)}</b>`, `<b>${inr(T.gst / 2)}</b>`, `<b>${inr(T.gst)}</b>`] });
  return rows;
}
const REPORT_INFO = { 'Sales report': 'Every bill in the period.', 'Stock report': 'Current stock and its value.', 'Profit report': 'Sales against purchase cost, bill by bill.', 'Supplier report': 'Orders, payments and balances.', 'Customer report': 'Who bought what in the period.', 'GST report': 'Tax collected, split by rate.' };
function repData() {
  const os = liveOrders(), sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  switch (S.rep) {
    case 'Stock report': { const rows = stockRows(); return { cols: ['Product', 'Size', 'Colour', 'In stock', 'Cost value', 'Selling value'], rows: rows.map(x => [esc(x.p.name), esc(x.v.size), esc(x.v.colour), x.v.stock, inr(x.v.stock * x.p.cost), inr(x.v.stock * x.p.price)]),
      stats: [['Units in stock', sum(rows, x => x.v.stock)], ['Value at cost', inr(sum(rows, x => x.v.stock * x.p.cost))], ['Value at selling price', inr(sum(rows, x => x.v.stock * x.p.price))]] }; }
    case 'Profit report': { const prof = o => o.taxable - o.cost; return { cols: ['Date', 'Order', 'Sales (before GST)', 'Cost', 'Profit'], rows: os.map(o => [fmt(o.date), '#' + o.id, inr(o.taxable), inr(o.cost), inr(prof(o))]),
      stats: [['Sales before GST', inr(sum(os, o => o.taxable))], ['Cost of goods', inr(sum(os, o => o.cost))], ['Gross profit', inr(sum(os, prof))]] }; }
    case 'Supplier report': return { cols: ['Supplier', 'Purchase orders', 'Ordered value', 'Paid', 'Outstanding'], rows: DB.suppliers.map(s => { const ps = DB.pos.filter(p => p.supplierId === s.id && p.status !== 'Cancelled'); return [esc(s.name), ps.length, inr(sum(ps, p => p.qty * p.cost)), inr(sum(DB.supay.filter(p => p.supplierId === s.id), p => p.amount)), inr(s.outstanding)]; }),
      stats: [['Suppliers', DB.suppliers.length], ['Total outstanding', inr(sum(DB.suppliers, s => s.outstanding))], ['Paid so far', inr(sum(DB.supay, p => p.amount))]] };
    case 'Customer report': { const rows = DB.customers.map(c => { const co = os.filter(o => o.customerId === c.id); return [esc(c.name), esc(c.phone), co.length, inr(sum(co, o => o.total)), c.points]; });
      return { cols: ['Customer', 'Phone', 'Orders', 'Spent', 'Points'], rows, stats: [['Customers', DB.customers.length], ['Bills to named customers', sum(os, o => (o.customerId ? 1 : 0))], ['Bills to walk-ins', sum(os, o => (o.customerId ? 0 : 1))]] }; }
    case 'GST report': { const g = gstRows(); return { cols: L.gst.cols, rows: g.map(r => r.c), stats: [['Taxable sales', inr(sum(os, o => o.taxable))], ['GST collected', inr(sum(os, o => o.gst))], ['Bills', os.length]] }; }
    default: return { cols: ['Date', 'Order', 'Customer', 'Items', 'Amount', 'Payment'], rows: os.map(o => [fmt(o.date), '#' + o.id, esc(custName(o.customerId)), qtyOf(o), inr(o.total), st(o.pay.status)]),
      stats: [['Bills', os.length], ['Total sales', inr(sum(os, o => o.total))], ['Average bill', inr(os.length ? Math.round(sum(os, o => o.total) / os.length) : 0)]] };
  }
}

/* ================= Billing ================= */
const offerPct = p => Math.max(0, ...DB.offers.filter(o => o.type !== 'Coupon' && offerState(o) === 'Active' && (o.applies === 'all' || o.applies == p.categoryId)).map(o => o.percent));
const couponOf = code => DB.offers.find(o => o.type === 'Coupon' && o.name === code && offerState(o) === 'Active');
function priceCart() {
  const cart = DB.cart; cart.items = cart.items.filter(i => { const p = byId('products', i.pid); return p && p.variants.some(v => v.id === i.vid); });
  const cp = couponOf(cart.coupon); if (cart.coupon && !cp) cart.coupon = '';
  const lines = cart.items.map((i, idx) => {
    const p = byId('products', i.pid), v = p.variants.find(x => x.id === i.vid), gross = p.price * i.q;
    const net = Math.round(gross * (1 - offerPct(p) / 100) * (1 - (cp ? cp.percent : 0) / 100)), gst = Math.round(net * p.gst / 100);
    return { idx, pid: p.id, vid: v.id, name: p.name, size: v.size, colour: v.colour, qty: i.q, price: p.price, gross, net, gst, rate: p.gst, cost: p.cost, left: v.stock };
  });
  const subtotal = lines.reduce((s, l) => s + l.gross, 0), taxable = lines.reduce((s, l) => s + l.net, 0), gst = lines.reduce((s, l) => s + l.gst, 0);
  return { lines, subtotal, discount: subtotal - taxable, taxable, gst, total: taxable + gst, coupon: cp };
}
function addToCart(pid, vid) {
  const p = byId('products', pid), v = p.variants.find(x => x.id === vid); if (!v || v.stock < 1) return toast('That size is out of stock');
  const f = DB.cart.items.find(i => i.pid === pid && i.vid === vid);
  if (f) { if (f.q >= v.stock) return toast(`Only ${v.stock} in stock`); f.q++; } else DB.cart.items.push({ pid, vid, q: 1 });
  save(); renderBilling();
}
function completeSale(mode) {
  const pr = priceCart(), cart = DB.cart; if (!pr.lines.length) return null;
  const when = new Date().toISOString(), paid = mode !== 'Pay later', id = nid('orders');
  const o = { id, at: when, date: today(), customerId: cart.customerId, type: cart.type, lines: pr.lines.map(({ idx, left, ...l }) => l), subtotal: pr.subtotal, discount: pr.discount, taxable: pr.taxable, gst: pr.gst, total: pr.total,
    cost: pr.lines.reduce((s, l) => s + l.cost * l.qty, 0), coupon: pr.coupon ? pr.coupon.name : '', status: cart.type === 'Delivery order' ? 'Placed' : 'Delivered', pay: { status: paid ? 'Paid' : 'Pending', mode, paidAt: paid ? today() : '' } };
  const inv = { id: nid('invoices'), no: DB.settings.invoice.prefix + DB.settings.invoice.next++, orderId: id, date: today() };
  o.invoiceId = inv.id; DB.orders.push(o); DB.invoices.push(inv);
  pr.lines.forEach(l => { const p = byId('products', l.pid); logMove(p, p.variants.find(v => v.id === l.vid), 'Sale', -l.qty, '#' + id, inv.no); });
  const c = byId('customers', cart.customerId); if (c) c.points += Math.floor(pr.total / 100);
  DB.cart = { items: [], customerId: 0, coupon: '', type: 'Counter sale' }; save(); return inv;
}
function renderBilling() {
  const q = ($('#billSearch').value || '').toLowerCase(), pr = priceCart(), cart = DB.cart;
  $('#tiles').innerHTML = DB.products.filter(p => !q || `${p.name} ${p.sku}`.toLowerCase().includes(q)).map(p => {
    const h = [...p.name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
    return `<button class="tile" data-act="tile" data-id="${p.id}"${stockOf(p) ? '' : ' disabled'}>${p.images && p.images[0] ? `<img src="${p.images[0]}" alt="">` : `<div class="sw" style="background:hsl(${h} 45% 78%)"></div>`}<b>${esc(p.name)}</b><span>${inr(p.price)} · ${stockOf(p) ? stockOf(p) + ' in stock' : 'Out of stock'}</span></button>`;
  }).join('') || '<p class="muted">No products match.</p>';
  const cp = pr.coupon;
  $('#billPanel').innerHTML = `<h4>Current bill</h4>
    <div class="field"><label>Customer</label><select data-bill="customerId"><option value="0">Walk-in customer</option>${DB.customers.map(c => `<option value="${c.id}"${c.id === cart.customerId ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <button class="link" data-act="new-cust" style="margin-top:6px">Add new customer</button></div>
    <div class="field"><label>Bill type</label><select data-bill="type">${['Counter sale', 'Delivery order'].map(t => `<option${t === cart.type ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
    ${cp ? `<div class="coupon-on"><span>Coupon ${esc(cp.name)} (${cp.percent}% off)</span><button class="link" data-act="coupon-rm">Remove</button></div>` : '<div class="coupon"><input id="couponIn" placeholder="Coupon code" aria-label="Coupon code"><button class="btn" data-act="coupon">Apply</button></div>'}
    <div id="cart">${pr.lines.length ? pr.lines.map(l => `<div class="cart-line"><div><b>${esc(l.name)}</b><br><small>${esc(l.size)} / ${esc(l.colour)} · ${inr(l.price)}</small></div>
      <div class="qty"><button data-act="qty" data-id="${l.idx}" data-d="-1" aria-label="Less">−</button><span>${l.qty}</span><button data-act="qty" data-id="${l.idx}" data-d="1" aria-label="More">+</button></div>
      <div>${inr(l.net)}</div><button class="link" data-act="rm" data-id="${l.idx}">Remove</button></div>`).join('') : '<p class="muted" style="padding:10px 0">No items yet. Pick a product to start the bill.</p>'}</div>
    <div class="total"><span>Subtotal</span><span>${inr(pr.subtotal)}</span></div>
    ${pr.discount ? `<div class="total neg"><span>Discount</span><span>- ${inr(pr.discount)}</span></div>` : ''}
    <div class="total"><span>GST</span><span>${inr(pr.gst)}</span></div><div class="total big"><span>Total</span><span>${inr(pr.total)}</span></div>
    <div class="spacer"></div><div class="grid g2"><button class="btn" data-act="hold">Hold bill</button><button class="btn" data-act="held">Held bills (${DB.held.length})</button></div>
    <div class="spacer"></div><div class="grid g2"><button class="btn danger" data-act="clear">Clear</button><button class="btn primary" data-act="pay">Take payment</button></div>`;
  $('#billBar').innerHTML = `<span>${pr.lines.reduce((s, l) => s + l.qty, 0)} items · <b>${inr(pr.total)}</b></span><button class="btn sm" data-act="scroll-cart">View bill</button>`;
}
function takePayment() {
  const pr = priceCart(), delivery = DB.cart.type === 'Delivery order';
  if (!pr.lines.length) return toast('Add items to the bill first');
  if (delivery && !DB.cart.customerId) return toast('Choose a customer for a delivery order');
  const bad = pr.lines.find(l => l.qty > l.left); if (bad) return toast(`Only ${bad.left} of ${bad.name} (${bad.size}) in stock`);
  modal('Take payment', `<div class="total big" style="margin:0 0 14px"><span>Amount due</span><span>${inr(pr.total)}</span></div>` +
    fieldHTML({ k: 'mode', l: 'Payment mode', t: 'select', opts: ['Cash', 'UPI', 'Card', ...(delivery ? ['Pay later'] : [])] }) + fieldHTML({ k: 'recv', l: 'Cash received (₹, cash only)', t: 'number', min: 0 }, pr.total), 'Complete bill', () => {
    const mode = $('#modalRoot [name=mode]').value, recv = Number($('#modalRoot [name=recv]').value);
    if (mode === 'Cash' && !(recv >= pr.total)) return fail('Cash received is less than the total');
    const inv = completeSale(mode); if (!inv) return fail('The bill is empty');
    closeModal(); toast(`Bill complete. ${inv.no} created` + (mode === 'Cash' && recv > pr.total ? `. Return ${inr(recv - pr.total)}` : ''));
    if (can('invoices')) { S.sel.invoice = inv.id; show('invoice-view'); } else refresh();
    return false;
  });
}
function heldList() {
  modal('Held bills', DB.held.length ? DB.held.map(h => `<div class="held-row"><div><b>${esc(custName(h.customerId))}</b><br><small class="muted">${h.items.reduce((s, i) => s + i.q, 0)} items · ${fmtAt(h.at)}</small></div>
    <div><button class="btn sm primary" data-act="resume" data-id="${h.id}">Resume</button> <button class="btn sm danger" data-act="held-del" data-id="${h.id}">Delete</button></div></div>`).join('') : '<p class="muted">No bills on hold.</p>', null);
}

/* ================= Stock actions ================= */
function openAdjust(pre) {
  const rows = stockRows(); if (!rows.length) return toast('Add a product first');
  modal('Adjust stock', fieldHTML({ k: 'item', l: 'Item', t: 'select', opts: rows.map(x => [x.id, `${x.p.name} · ${x.v.size} / ${x.v.colour} (${x.v.stock} in stock)`]) }, pre) +
    fieldHTML({ k: 'reason', l: 'Reason', t: 'select', opts: ['Damaged', 'Lost', 'Found', 'Count correction'] }) + fieldHTML({ k: 'qty', l: 'Quantity (for a count correction, the counted stock)', t: 'number', min: 0 }) + fieldHTML({ k: 'note', l: 'Note' }), 'Save adjustment', () => {
    const r = $('#modalRoot'), [pid, vid] = r.querySelector('[name=item]').value.split('|').map(Number), reason = r.querySelector('[name=reason]').value, q = Number(r.querySelector('[name=qty]').value), note = r.querySelector('[name=note]').value.trim();
    const p = byId('products', pid), v = p.variants.find(x => x.id === vid); if (!Number.isInteger(q) || q < 0) return fail('Enter a whole number');
    if (reason === 'Count correction') { if (q === v.stock) return fail('The counted stock matches the current stock'); logMove(p, v, reason, q - v.stock, '', note); }
    else { if (q < 1) return fail('Quantity must be at least 1'); if (reason === 'Found') logMove(p, v, reason, q, '', note); else { if (q > v.stock) return fail(`Only ${v.stock} in stock`); logMove(p, v, reason, -q, '', note);
      if (reason === 'Damaged') DB.damaged.push({ id: nid('damaged'), date: today(), pid, vid, pname: p.name, vlabel: `${v.size} / ${v.colour}`, qty: q, cost: p.cost, note, status: 'Pending' }); } }
    save(); refresh(); toast('Stock adjusted and recorded in the history');
  });
}
function openProductForm(id) {
  if (!DB.categories.length) return toast('Add a category first under Categories and brands');
  const p = id ? byId('products', id) : null;
  S.draft = { id: p ? p.id : null, variants: p ? p.variants.map(v => ({ ...v })) : [], images: p ? [...(p.images || [])] : [] };
  const root = $('#productForm'), set = (n, v) => { $(`[name="${n}"]`, root).value = v; };
  $('[name=categoryId]', root).innerHTML = catOpts().map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  $('[name=brandId]', root).innerHTML = DB.brands.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('') || '<option value="">None</option>';
  $('[name=gst]', root).innerHTML = DB.taxes.map(t => `<option value="${t.rate}">${t.rate}% (${esc(t.name)})</option>`).join('');
  const d = p || { name: '', sku: '', categoryId: DB.categories[0].id, brandId: (DB.brands[0] || {}).id || '', fabric: '100% cotton', gender: 'Girls', age: 'Newborn', cost: '', price: '', gst: (DB.taxes[0] || {}).rate, reorder: 5, desc: '' };
  ['name', 'sku', 'categoryId', 'brandId', 'fabric', 'gender', 'age', 'cost', 'price', 'gst', 'reorder', 'desc'].forEach(k => set(k, d[k] ?? ''));
  $('#pfErr').textContent = ''; $('#pfTitle').textContent = $('#pfCrumb').textContent = p ? 'Edit product' : 'Add product';
  drawThumbs(); show('product-form');
}
function saveProduct() {
  const root = $('#productForm'), g = n => $(`[name="${n}"]`, root).value.trim(), err = m => { $('#pfErr').textContent = m; window.scrollTo(0, 0); };
  const f = { name: g('name'), sku: g('sku'), categoryId: Number(g('categoryId')), brandId: Number(g('brandId')) || '', fabric: g('fabric'), gender: g('gender'), age: g('age'), cost: Number(g('cost')), price: Number(g('price')), gst: Number(g('gst')), reorder: Number(g('reorder')), desc: g('desc') };
  if (!f.name) return err('Product name is required'); if (!f.sku) return err('SKU is required'); if (uniq('products', 'sku', f.sku, S.draft.id)) return err('That SKU is already used');
  if (!(g('cost') !== '' && f.cost >= 0)) return err('Enter the cost price'); if (!(f.price > 0)) return err('Enter a selling price above zero'); if (f.price < f.cost) return err('Selling price is lower than the cost price');
  if (!Number.isFinite(f.gst)) return err('Add a tax rate under Settings first'); if (!(f.reorder >= 0)) return err('Reorder level cannot be negative'); if (!S.draft.variants.length) return err('Add at least one variant (size and colour)');
  f.images = S.draft.images; const p = commitProduct(S.draft.id, f, S.draft.variants); save(); toast(`Product ${S.draft.id ? 'updated' : 'saved'}`); S.draft = null; show('products'); return p;
}
function variantForm(id) {
  const v = id ? S.draft.variants.find(x => x.id === id) : { stock: 0 }, isNew = !id || v._new;
  const fields = [{ k: 'size', l: 'Size', req: true, ph: 'e.g. 3-6 m or 4-5 yrs' }, { k: 'colour', l: 'Colour', req: true }, ...(isNew ? [{ k: 'stock', l: 'Opening stock', t: 'number', min: 0, req: true }] : [])];
  modal(id ? 'Edit variant' : 'Add variant', fields.map(f => fieldHTML(f, v[f.k])).join(''), 'Save variant', () => {
    const { err, vals } = readFields(fields, !!id); if (err) return fail(err);
    if (S.draft.variants.some(x => x.id !== id && x.size.toLowerCase() === vals.size.toLowerCase() && x.colour.toLowerCase() === vals.colour.toLowerCase())) return fail('That size and colour already exists');
    if (id) Object.assign(v, vals); else S.draft.variants.push({ id: nid('variants'), _new: true, ...vals });
    renderList('variants');
  });
}
function receivePO(id) {
  const po = byId('pos', id), p = byId('products', po.productId); if (!p || !p.variants.length) return toast('This product has no variants to receive into');
  modal('Receive goods: PO-' + po.id, `<p class="muted" style="margin-bottom:12px">${esc(p.name)} · ordered ${po.qty}, received ${po.recv}</p>` +
    fieldHTML({ k: 'vid', l: 'Add stock to', t: 'select', opts: p.variants.map(v => [v.id, `${v.size} / ${v.colour}`]) }) + fieldHTML({ k: 'qty', l: 'Quantity received', t: 'number', min: 1 }, po.qty - po.recv) + fieldHTML({ k: 'date', l: 'Received on', t: 'date' }, today()), 'Save receipt', () => {
    const r = $('#modalRoot'), vid = Number($('[name=vid]', r).value), qty = Number($('[name=qty]', r).value), date = $('[name=date]', r).value;
    if (!Number.isInteger(qty) || qty < 1) return fail('Enter a whole quantity'); if (qty > po.qty - po.recv) return fail(`Only ${po.qty - po.recv} still to receive`); if (!date) return fail('Choose the received date');
    logMove(p, p.variants.find(v => v.id === vid), 'Purchase', qty, 'PO-' + po.id, ''); po.recv += qty; po.status = po.recv >= po.qty ? 'Received' : 'Part received';
    byId('suppliers', po.supplierId).outstanding += qty * po.cost; DB.grn.push({ id: nid('grn'), poId: po.id, supplierId: po.supplierId, pname: p.name, qty, date });
    save(); refresh(); toast('Goods received and stock updated');
  });
}

/* ================= Returns and order actions ================= */
function newReturn(pre) {
  const used = {}; DB.returns.filter(r => r.status !== 'Rejected').forEach(r => { const k = r.invId + '|' + r.lineIdx; used[k] = (used[k] || 0) + r.qty; });
  const opts = DB.invoices.flatMap(i => { const o = byId('orders', i.orderId); return o.status === 'Cancelled' ? [] : o.lines.map((l, n) => ({ v: `${i.id}|${n}`, left: l.qty - (used[`${i.id}|${n}`] || 0), t: `${i.no} · ${l.name} (${l.size}) ` })).filter(x => x.left > 0).map(x => [x.v, `${x.t}· ${x.left} returnable`]); });
  if (!opts.length) return toast('There are no invoice items available to return');
  modal('New return or exchange', fieldHTML({ k: 'line', l: 'Invoice item', t: 'select', opts }, pre) + fieldHTML({ k: 'type', l: 'Type', t: 'select', opts: ['Return', 'Exchange'] }) + fieldHTML({ k: 'qty', l: 'Quantity', t: 'number', min: 1 }, 1) + fieldHTML({ k: 'reason', l: 'Reason', req: true }), 'Save', () => {
    const r = $('#modalRoot'), [iid, n] = $('[name=line]', r).value.split('|').map(Number), qty = Number($('[name=qty]', r).value), reason = $('[name=reason]', r).value.trim(), type = $('[name=type]', r).value;
    const inv = byId('invoices', iid), o = byId('orders', inv.orderId), l = o.lines[n], left = l.qty - (used[`${iid}|${n}`] || 0);
    if (!Number.isInteger(qty) || qty < 1) return fail('Enter a whole quantity'); if (qty > left) return fail(`Only ${left} can still be returned`); if (!reason) return fail('Reason is required');
    DB.returns.push({ id: nid('returns'), date: today(), invId: iid, invNo: inv.no, orderId: o.id, lineIdx: n, customer: custName(o.customerId), item: `${l.name} (${l.size})`, qty, type, reason, amount: type === 'Return' ? Math.round((l.net + l.gst) / l.qty * qty) : 0, status: 'Pending' });
    save(); refresh(); toast('Return saved. Approve it to put the item back in stock');
  });
}
function decideReturn(id, ok) {
  const r = byId('returns', id), l = byId('orders', r.orderId).lines[r.lineIdx];
  confirmBox(ok ? 'Approve this return?' : 'Reject this return?', `<p>${esc(r.item)} × ${r.qty}${ok ? ': the item goes back into stock' + (r.type === 'Return' ? ` and ${inr(r.amount)} is refunded.` : '.') : '.'}</p>`, ok ? 'Approve' : 'Reject', () => {
    if (ok) { const p = byId('products', l.pid), v = p && p.variants.find(x => x.id === l.vid); if (v) logMove(p, v, 'Return', r.qty, 'R-' + r.id, r.type); r.status = r.type === 'Return' ? 'Refunded' : 'Completed'; } else r.status = 'Rejected';
    save(); refresh(); toast(ok ? 'Return approved' : 'Return rejected');
  });
}
const STEPS = ['Placed', 'Packed', 'Out for delivery', 'Delivered'];
function cancelOrder(id) {
  const o = byId('orders', id);
  confirmBox('Cancel this order?', '<p>The items go back into stock.' + (o.pay.status === 'Paid' ? ' The payment is marked as refunded.' : '') + '</p>', 'Cancel order', () => {
    o.lines.forEach(l => { const p = byId('products', l.pid), v = p && p.variants.find(x => x.id === l.vid); if (v) logMove(p, v, 'Cancelled order', l.qty, '#' + o.id, ''); });
    o.status = 'Cancelled'; if (o.pay.status === 'Paid') o.pay.status = 'Refunded'; save(); refresh(); toast('Order cancelled');
  });
}

/* ================= Detail views ================= */
const linesTable = o => `<div class="table-wrap"><table class="stack"><thead><tr><th>Item</th><th>Size</th><th>Qty</th><th>Rate</th><th>Amount</th><th>GST</th></tr></thead><tbody>${o.lines.map(l =>
  `<tr><td data-label="Item">${esc(l.name)}</td><td data-label="Size">${esc(l.size)} / ${esc(l.colour)}</td><td data-label="Qty">${l.qty}</td><td data-label="Rate">${inr(l.price)}</td><td data-label="Amount">${inr(l.net)}</td><td data-label="GST">${l.rate}%</td></tr>`).join('')}</tbody></table></div>`;
const totalsHTML = o => `<div style="padding:14px 18px"><div class="total"><span>Subtotal</span><span>${inr(o.subtotal)}</span></div>${o.discount ? `<div class="total neg"><span>Discount${o.coupon ? ' (' + esc(o.coupon) + ')' : ''}</span><span>- ${inr(o.discount)}</span></div>` : ''}
  <div class="total"><span>GST (CGST ${inr(o.gst / 2)} + SGST ${inr(o.gst / 2)})</span><span>${inr(o.gst)}</span></div><div class="total big"><span>Total</span><span>${inr(o.total)}</span></div></div>`;
function renderOrderDetail() {
  const o = byId('orders', S.sel.order), host = $('#orderDetail'); if (!o) { host.innerHTML = '<p class="muted">Order not found.</p>'; return; }
  const inv = byId('invoices', o.invoiceId), idx = STEPS.indexOf(o.status), next = STEPS[idx + 1], cust = byId('customers', o.customerId);
  host.innerHTML = `<div class="page-head"><div class="grow"><div class="crumb"><a data-go="orders">Orders</a> / #${o.id}</div><h3>Order #${o.id}</h3></div>
    ${inv ? `<button class="btn" data-act="open" data-view="invoice-view" data-sel="invoice" data-id="${inv.id}">View invoice ${esc(inv.no)}</button>` : ''}
    ${o.status === 'Delivered' ? '<button class="btn" data-act="order-return">Start return</button>' : ''}${o.pay.status === 'Pending' ? '<button class="btn" data-act="order-paid">Record payment</button>' : ''}
    ${o.status !== 'Delivered' && o.status !== 'Cancelled' ? '<button class="btn danger" data-act="order-cancel">Cancel order</button>' : ''}${next ? `<button class="btn primary" data-act="order-next">Mark ${next.toLowerCase()}</button>` : ''}</div>
    <div class="steps">${o.status === 'Cancelled' ? '<span class="cancel">Cancelled</span>' : STEPS.map((s, i) => `<span class="${i <= idx ? 'done' : ''}">${s}</span>`).join('')}</div>
    <div class="grid g-main"><div class="card flush"><div style="padding:16px 18px 0"><h4>Items</h4></div>${linesTable(o)}${totalsHTML(o)}</div>
    <div class="card"><h4>Customer and payment</h4><dl class="kv"><dt>Customer</dt><dd>${cust ? `<a class="link" data-act="open" data-view="customer-detail" data-sel="customer" data-id="${cust.id}">${esc(cust.name)}</a>` : 'Walk-in customer'}</dd>
    <dt>Type</dt><dd>${esc(o.type)}</dd><dt>Payment</dt><dd>${st(o.pay.status)} ${o.pay.mode !== 'Pay later' ? esc(o.pay.mode) : ''}</dd><dt>Placed</dt><dd>${fmtAt(o.at)}</dd><dt>Invoice</dt><dd>${inv ? esc(inv.no) : '-'}</dd></dl></div></div>`;
}
function renderInvoice() {
  const inv = byId('invoices', S.sel.invoice), host = $('#invoiceView'); if (!inv) { host.innerHTML = '<p class="muted">Invoice not found.</p>'; return; }
  const o = byId('orders', inv.orderId), sh = DB.settings.shop, cust = byId('customers', o.customerId);
  host.innerHTML = `<div class="page-head"><div class="grow"><div class="crumb"><a data-go="invoices">Invoices</a> / ${esc(inv.no)}</div><h3>Invoice ${esc(inv.no)}</h3></div>
    <button class="btn" data-act="open" data-view="order-detail" data-sel="order" data-id="${o.id}">View order #${o.id}</button><button class="btn primary" data-act="print-invoice">Print</button></div>
    <div class="card print-card" id="invCard" style="max-width:720px"><div style="display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:18px"><div><div class="brand"><i></i>${esc(sh.name)}</div>
    <small style="color:var(--mute)">${esc(sh.address)}${sh.gstin ? ' · GSTIN ' + esc(sh.gstin) : ''}</small></div><div style="text-align:right"><b>${esc(inv.no)}</b><br><small style="color:var(--mute)">${fmt(inv.date)}</small><br>${st(o.pay.status === 'Pending' ? 'Unpaid' : o.pay.status)}</div></div>
    <p style="margin-bottom:12px"><span class="muted">Billed to</span> ${esc(custName(o.customerId))}${cust ? ' · ' + esc(cust.phone) : ''}</p>${linesTable(o)}${totalsHTML(o)}<p class="muted" style="padding:0 18px 4px">${esc(DB.settings.invoice.footer)}</p></div>`;
}
function renderCustomer() {
  const c = byId('customers', S.sel.customer), host = $('#custDetail'); if (!c) { host.innerHTML = '<p class="muted">Customer not found.</p>'; return; }
  const s = custStats(c.id);
  host.innerHTML = `<div class="page-head"><div class="grow"><div class="crumb"><a data-go="customers">Customers</a> / ${esc(c.name)}</div><h3>${esc(c.name)}</h3><p>${esc(c.phone)}${c.email ? ' · ' + esc(c.email) : ''}</p></div>
    <button class="btn" data-act="edit" data-ent="customers" data-id="${c.id}">Edit</button><button class="btn primary" data-act="cust-points">Adjust points</button></div>
    <div class="grid g3"><div class="card stat"><small>Total spent</small><b>${inr(s.spent)}</b></div><div class="card stat gold"><small>Loyalty points</small><b>${c.points}</b></div><div class="card stat"><small>Orders</small><b>${s.n}</b></div></div>`;
}
function renderDashboard() {
  const h = new Date().getHours(); $('#greet').textContent = `${h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}, ${S.user.name.split(' ')[0]}`;
  const td = DB.orders.filter(o => o.date === today() && o.status !== 'Cancelled'), low = lowRows().length, owed = DB.suppliers.reduce((s, x) => s + x.outstanding, 0);
  $('#stats').innerHTML = [['Sales today', inr(td.reduce((s, o) => s + o.total, 0)), `${td.length} bills`, ''], ['Orders to pack', DB.orders.filter(o => o.status === 'Placed' || o.status === 'Packed').length, 'Placed or packed', ''],
    ['Low stock items', low, low ? '<a data-act="goto-low">View list</a>' : 'All good', 'red'], ['Owed to suppliers', inr(owed), `${DB.suppliers.filter(s => s.outstanding > 0).length} suppliers`, 'gold']].map(([a, b, c, k]) => `<div class="card stat ${k}"><small>${a}</small><b>${b}</b><span>${c}</span></div>`).join('');
  $('#lowAlert').innerHTML = DB.settings.notify.lowstock && low ? `<div class="alert">${low} item${low > 1 ? 's are' : ' is'} at or below the reorder level. <a data-act="goto-low">See low stock</a></div>` : '';
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); const k = isoDate(d); return { k, l: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()], v: DB.orders.filter(o => o.date === k && o.status !== 'Cancelled').reduce((s, o) => s + o.total, 0) }; });
  const mx = Math.max(1, ...days.map(d => d.v)); $('#bars').innerHTML = days.map(d => `<div style="height:${Math.max(4, d.v / mx * 100)}%" title="${inr(d.v)}"><em>${d.l}</em></div>`).join('');
  const sold = {}; DB.orders.filter(o => o.status !== 'Cancelled' && o.date >= days[0].k).forEach(o => o.lines.forEach(l => { sold[l.name] = (sold[l.name] || 0) + l.qty; }));
  const top = Object.entries(sold).sort((a, b) => b[1] - a[1]).slice(0, 4);
  $('#topList').innerHTML = top.length ? top.map(([n, q]) => `<div class="list-row"><span>${esc(n)}</span><b>${q} sold</b></div>`).join('') : '<p class="muted">No sales this week yet.</p>';
}
function renderPerms() {
  $('#permTable').innerHTML = `<table class="perm"><thead><tr><th>Module</th>${ROLES.map(r => `<th>${r}</th>`).join('')}</tr></thead><tbody>${MODULES.map(([m, l]) => `<tr><td>${l}</td>${ROLES.map(r =>
    `<td><input type="checkbox" data-role="${r}" data-mod="${m}" aria-label="${r} can open ${l}"${r === 'Owner' || DB.perms[r][m] ? ' checked' : ''}${r === 'Owner' ? ' disabled' : ''}></td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function fillForm(host, obj) { $$('[name]', host).forEach(el => { if (el.type === 'checkbox') el.checked = !!obj[el.name]; else el.value = obj[el.name] ?? ''; }); }
function saveForm(host) {
  const kind = host.dataset.form, v = {}, err = $('.form-err', host), bad = m => { if (err) err.textContent = m; };
  $$('[name]', host).forEach(el => { v[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim(); }); bad('');
  if (kind === 'shop') { if (!v.name) return bad('Shop name is required'); if (v.gstin && !/^[0-9A-Za-z]{15}$/.test(v.gstin)) return bad('GSTIN must be 15 characters'); DB.settings.shop = { ...DB.settings.shop, ...v }; }
  if (kind === 'invoice') { const n = Number(v.next); if (!Number.isInteger(n) || n < 1) return bad('Next number must be a whole number above zero'); DB.settings.invoice = { ...DB.settings.invoice, ...v, next: n }; }
  if (kind === 'notify') DB.settings.notify = v;
  if (kind === 'profile') {
    if (!v.name) return bad('Name is required'); if (!/^\S+@\S+\.\S+$/.test(v.email)) return bad('Enter a valid email'); if (uniq('staff', 'email', v.email, S.user.id)) return bad('That email is already used');
    if (v.pw && v.pw.length < 6) return bad('Password must be at least 6 characters');
    Object.assign(S.user, { name: v.name, email: v.email, phone: v.phone }); if (v.pw) S.user.pw = v.pw; $('[name=pw]', host).value = ''; setUser();
  }
  save(); toast('Saved');
}

/* ================= Navigation, access, rendering ================= */
function setUser() { $('#meName').textContent = S.user.name; $('#meAvatar').textContent = S.user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase(); }
function applyAccess() {
  $$('#nav a').forEach(a => { a.classList.toggle('hidden', !can(a.dataset.mod)); });
  $$('#nav .nav-group').forEach(g => { let n = g.nextElementSibling, any = false; while (n && !n.classList.contains('nav-group')) { if (!n.classList.contains('hidden')) any = true; n = n.nextElementSibling; } g.classList.toggle('hidden', !any); });
}
function show(id) {
  const v = $('#v-' + id); if (!v) return;
  const m = VIEW_MOD[id]; if (m && !can(m)) { toast(`You do not have access to ${(MODULES.find(x => x[0] === m) || [0, m])[1]}`); return; }
  S.view = id; $$('.view').forEach(x => x.classList.remove('on')); v.classList.add('on');
  const key = v.dataset.parent || id; $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.go === key));
  $('#pageTitle').textContent = v.dataset.title || ''; closeMenu(); renderView(id); window.scrollTo(0, 0);
}
function renderView(id) {
  const v = $('#v-' + id); if (!v) return;
  if (id === 'dashboard') renderDashboard();
  if (id === 'products') $('#prodSub').textContent = `${DB.products.length} product${DB.products.length === 1 ? '' : 's'} across ${DB.categories.length} categories.`;
  if (id === 'billing') renderBilling();
  if (id === 'order-detail') renderOrderDetail();
  if (id === 'invoice-view') renderInvoice();
  if (id === 'customer-detail') renderCustomer();
  if (id === 'inventory') {
    const d = DB.damaged, pend = d.filter(x => x.status === 'Pending');
    $('#dmgStats').innerHTML = [['Awaiting decision', pend.reduce((s, x) => s + x.qty, 0) + ' units', ''], ['Value awaiting decision', inr(pend.reduce((s, x) => s + x.qty * x.cost, 0)), 'gold'], ['Written off so far', inr(d.filter(x => x.status === 'Written off').reduce((s, x) => s + x.qty * x.cost, 0)), 'red']].map(([a, b, k]) => `<div class="card stat ${k}"><small>${a}</small><b>${b}</b></div>`).join('');
    $('#lbItem').innerHTML = stockRows().map(x => `<option value="${x.id}">${esc(x.p.name)} · ${esc(x.v.size)} / ${esc(x.v.colour)}</option>`).join('');
  }
  if (id === 'reports') $('#reportCards').innerHTML = Object.entries(REPORT_INFO).map(([n, d]) => `<div class="card"><h4>${n}</h4><p class="muted" style="margin-bottom:14px">${d}</p><button class="btn sm primary" data-act="report-open" data-name="${n}">Open report</button></div>`).join('');
  if (id === 'report-view') {
    $('#rName').textContent = $('#rTitle').textContent = S.rep; const rd = repData();
    $('#repStats').innerHTML = rd.stats.map(([a, b]) => `<div class="card stat"><small>${a}</small><b>${b}</b></div>`).join('');
  }
  if (id === 'staff') renderPerms();
  if (id === 'settings') $$('[data-form]', v).forEach(f => fillForm(f, DB.settings[f.dataset.form]));
  if (id === 'profile') fillForm($('[data-form=profile]'), { ...S.user, pw: '' });
  $$('[data-period]').forEach(s => { s.innerHTML = PERIODS.map(p => `<option${p === S.period ? ' selected' : ''}>${p}</option>`).join(''); });
  $$('[data-list]', v).forEach(n => renderList(n.dataset.list));
}
function refresh() { renderView(S.view); }
const closeMenu = () => { $('#side').classList.remove('open'); $('#backdrop').classList.remove('on'); };

function enterApp(user) {
  S.user = user; try { sessionStorage.setItem('ll-user', user.id); } catch (e) { /* ignore */ }
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden'); setUser(); applyAccess();
  show(can('dashboard') ? 'dashboard' : (MODULES.find(m => can(m[0])) || ['profile'])[0]);
}
function globalSearch(q) {
  q = q.trim().toLowerCase(); if (!q) return;
  const hit = (arr, f) => arr.filter(x => f(x).toLowerCase().includes(q)).slice(0, 5);
  const groups = [['Products', can('products') ? hit(DB.products, p => `${p.name} ${p.sku}`).map(p => [p.name, 'products', null, null]) : []],
    ['Customers', can('customers') ? hit(DB.customers, c => `${c.name} ${c.phone}`).map(c => [`${c.name} · ${c.phone}`, 'customer-detail', 'customer', c.id]) : []],
    ['Orders', can('orders') ? hit(DB.orders, o => `#${o.id} ${custName(o.customerId)}`).map(o => [`#${o.id} · ${custName(o.customerId)} · ${inr(o.total)}`, 'order-detail', 'order', o.id]) : []],
    ['Invoices', can('invoices') ? hit(DB.invoices, i => i.no).map(i => [i.no, 'invoice-view', 'invoice', i.id]) : []]].filter(g => g[1].length);
  modal(`Results for "${q}"`, groups.length ? groups.map(([g, items]) => `<div class="gs-group">${g}</div>${items.map(([l, v, s, id]) => `<button class="gs-item" data-act="gs-open" data-view="${v}" data-sel="${s || ''}" data-id="${id || ''}">${esc(l)}</button>`).join('')}`).join('') : '<p class="muted">Nothing found.</p>', null);
}
function thumb(file) {
  return new Promise(res => { const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'), s = 120 / Math.max(im.width, im.height, 120); c.width = im.width * s; c.height = im.height * s; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', .7)); }; im.onerror = () => res(null); im.src = r.result; }; r.onerror = () => res(null); r.readAsDataURL(file); });
}
function drawThumbs() { $('#pfImgs').innerHTML = S.draft ? S.draft.images.map((s, i) => `<div class="thumb"><img src="${s}" alt=""><button data-act="img-rm" data-id="${i}" aria-label="Remove photo">×</button></div>`).join('') : ''; }

/* ================= Events ================= */
const ACT = {
  login() {
    const em = $('#lg-email').value.trim().toLowerCase(), pw = $('#lg-pw').value, u = DB.staff.find(s => s.email.toLowerCase() === em && s.pw === pw), err = $('#lg-err');
    if (!u) { err.textContent = 'Email or password is not correct'; return; } if (u.status !== 'Active') { err.textContent = 'This account is not active. Ask the owner to enable it.'; return; }
    err.textContent = ''; $('#lg-pw').value = ''; enterApp(u);
  },
  forgot() { $('#loginCard').classList.toggle('hidden'); $('#forgotCard').classList.toggle('hidden'); },
  'forgot-send'() { if (!/^\S+@\S+\.\S+$/.test($('#fg-email').value.trim())) return toast('Enter a valid email address'); toast('If this email is registered, a reset link has been sent'); ACT.forgot(); },
  logout() { S.user = null; try { sessionStorage.removeItem('ll-user'); } catch (e) { /* ignore */ } $('#app').classList.add('hidden'); $('#login').classList.remove('hidden'); closeModal(); },
  menu() { $('#side').classList.toggle('open'); $('#backdrop').classList.toggle('on', $('#side').classList.contains('open')); },
  close: closeModal, overlay: closeModal,
  'modal-ok'() { if (S.ok && S.ok() !== false) closeModal(); },
  open(el) { if (el.dataset.sel && el.dataset.id) S.sel[el.dataset.sel] = Number(el.dataset.id); closeModal(); show(el.dataset.view); },
  'gs-open': el => ACT.open(el),
  add(el) { openForm(el.dataset.ent, null, el.dataset.type ? { type: el.dataset.type } : undefined); },
  edit(el) { openForm(el.dataset.ent, el.dataset.id); },
  del(el) { deleteRec(el.dataset.ent, el.dataset.id); },
  page(el) { const s = S.ls[el.dataset.listName]; s.p += Number(el.dataset.d); renderList(el.dataset.listName, true); },
  export(el) { exportCSV(el.dataset.listName); },
  'new-product'() { openProductForm(null); }, 'edit-product'(el) { openProductForm(Number(el.dataset.id)); }, 'save-product': saveProduct,
  'var-add'() { variantForm(null); }, 'var-edit'(el) { variantForm(Number(el.dataset.id)); },
  'var-del'(el) { const v = S.draft.variants.find(x => x.id === Number(el.dataset.id)); if (!v._new && v.stock > 0) return toast('This size still has stock. Adjust it to zero in Inventory first'); S.draft.variants = S.draft.variants.filter(x => x !== v); renderList('variants'); },
  'img-rm'(el) { S.draft.images.splice(Number(el.dataset.id), 1); drawThumbs(); },
  'adjust-new'() { openAdjust(); }, adjust(el) { openAdjust(el.dataset.id); },
  reorder(el) { const [pid, vid] = el.dataset.id.split('|').map(Number), p = byId('products', pid), v = p.variants.find(x => x.id === vid); openForm('pos', null, { productId: pid, qty: Math.max(1, p.reorder * 2 - v.stock), cost: p.cost, date: today() }); },
  'goto-low'() { show('inventory'); $('[data-tab=inv-low]').click(); },
  'dmg-off'(el) { const d = byId('damaged', el.dataset.id); confirmBox('Write off this stock?', `<p>${d.qty} × ${esc(d.pname)} (${esc(d.vlabel)}) will be marked as a loss of ${inr(d.qty * d.cost)}.</p>`, 'Write off', () => { d.status = 'Written off'; save(); refresh(); toast('Written off'); }); },
  'dmg-ret'(el) { const d = byId('damaged', el.dataset.id); confirmBox('Return to supplier?', `<p>Mark ${d.qty} × ${esc(d.pname)} as sent back to the supplier.</p>`, 'Mark returned', () => { d.status = 'Returned to supplier'; save(); refresh(); toast('Marked as returned to supplier'); }); },
  'dmg-restock'(el) { const d = byId('damaged', el.dataset.id), p = byId('products', d.pid), v = p && p.variants.find(x => x.id === d.vid); if (!v) return toast('This product variant no longer exists');
    confirmBox('Restock this item?', `<p>${d.qty} × ${esc(d.pname)} (${esc(d.vlabel)}) goes back into stock, for example after a repair.</p>`, 'Restock', () => { logMove(p, v, 'Restocked', d.qty, 'Damaged stock', ''); d.status = 'Restocked'; save(); refresh(); toast('Item restocked'); }); },
  labels() { const [pid, vid] = ($('#lbItem').value || '').split('|').map(Number), p = byId('products', pid), v = p && p.variants.find(x => x.id === vid), n = Number($('#lbQty').value);
    if (!v) return toast('Choose an item'); if (!(n >= 1 && n <= 200)) return toast('Enter between 1 and 200 labels');
    $('#printArea').innerHTML = `<div class="labels">${Array(n).fill(`<div class="label"><b>${esc(p.name)}</b>${esc(v.size)} / ${esc(v.colour)}<br>${inr(p.price)}<div class="bars-code">||| ${esc(p.sku)}-${v.id} |||</div></div>`).join('')}</div>`; window.print(); },
  'print-invoice'() { $('#printArea').innerHTML = $('#invCard').outerHTML; window.print(); },
  'po-receive'(el) { receivePO(Number(el.dataset.id)); },
  'po-cancel'(el) { const po = byId('pos', el.dataset.id); confirmBox('Cancel purchase order?', `<p>PO-${po.id} will be marked as cancelled.</p>`, 'Cancel order', () => { po.status = 'Cancelled'; save(); refresh(); toast('Purchase order cancelled'); }); },
  tile(el) { const p = byId('products', el.dataset.id), vs = p.variants.filter(v => v.stock > 0); if (vs.length === 1) return addToCart(p.id, vs[0].id);
    modal(`${p.name}: choose size`, vs.map(v => `<div class="held-row"><span>${esc(v.size)} / ${esc(v.colour)} <small class="muted">(${v.stock} left)</small></span><button class="btn sm primary" data-act="cart-add" data-pid="${p.id}" data-vid="${v.id}">Add</button></div>`).join(''), null); },
  'cart-add'(el) { closeModal(); addToCart(Number(el.dataset.pid), Number(el.dataset.vid)); },
  qty(el) { const i = DB.cart.items[Number(el.dataset.id)], p = byId('products', i.pid), v = p.variants.find(x => x.id === i.vid), q = i.q + Number(el.dataset.d);
    if (q < 1) return ACT.rm(el); if (q > v.stock) return toast(`Only ${v.stock} in stock`); i.q = q; save(); renderBilling(); },
  rm(el) { DB.cart.items.splice(Number(el.dataset.id), 1); save(); renderBilling(); },
  clear() { if (!DB.cart.items.length) return; confirmBox('Clear this bill?', '<p>All items on the current bill will be removed.</p>', 'Clear bill', () => { DB.cart = { items: [], customerId: 0, coupon: '', type: 'Counter sale' }; save(); refresh(); }); },
  hold() { if (!DB.cart.items.length) return toast('Add items before holding the bill'); DB.held.push({ id: nid('held'), at: new Date().toISOString(), ...DB.cart }); DB.cart = { items: [], customerId: 0, coupon: '', type: 'Counter sale' }; save(); renderBilling(); toast('Bill put on hold'); },
  held: heldList,
  resume(el) { if (DB.cart.items.length) { closeModal(); return toast('Hold or clear the current bill first'); } const h = byId('held', el.dataset.id); DB.cart = { items: h.items, customerId: h.customerId, coupon: h.coupon, type: h.type }; DB.held = DB.held.filter(x => x !== h); save(); closeModal(); renderBilling(); toast('Bill resumed'); },
  'held-del'(el) { DB.held = DB.held.filter(x => x.id != el.dataset.id); save(); renderBilling(); heldList(); },
  coupon() { const code = ($('#couponIn').value || '').trim().toUpperCase(); if (!code) return toast('Enter a coupon code'); if (!couponOf(code)) return toast('That coupon is not valid or has expired'); DB.cart.coupon = code; save(); renderBilling(); toast('Coupon applied'); },
  'coupon-rm'() { DB.cart.coupon = ''; save(); renderBilling(); },
  'new-cust'() { openForm('customers'); }, 'scroll-cart'() { $('#billPanel').scrollIntoView({ behavior: 'smooth' }); },
  pay: takePayment,
  'order-next'() { const o = byId('orders', S.sel.order), n = STEPS[STEPS.indexOf(o.status) + 1]; if (!n) return; o.status = n; save(); refresh(); toast(`Order marked as ${n.toLowerCase()}`); },
  'order-cancel'() { cancelOrder(S.sel.order); },
  'order-paid'() { const o = byId('orders', S.sel.order); modal('Record payment', `<p style="margin-bottom:12px">Amount: <b>${inr(o.total)}</b></p>` + fieldHTML({ k: 'mode', l: 'Payment mode', t: 'select', opts: ['Cash', 'UPI', 'Card'] }), 'Mark as paid', () => { o.pay = { status: 'Paid', mode: $('#modalRoot [name=mode]').value, paidAt: today() }; save(); refresh(); toast('Payment recorded'); }); },
  'order-return'() { const o = byId('orders', S.sel.order); newReturn(`${o.invoiceId}|0`); },
  'ret-new'() { newReturn(); }, 'ret-ok'(el) { decideReturn(Number(el.dataset.id), true); }, 'ret-no'(el) { decideReturn(Number(el.dataset.id), false); },
  'cust-points'() { const c = byId('customers', S.sel.customer); modal('Adjust loyalty points', `<p class="muted" style="margin-bottom:12px">Current balance: ${c.points} points</p>` + fieldHTML({ k: 'pts', l: 'Points to add (use a minus to remove)', t: 'number', req: true }) + fieldHTML({ k: 'why', l: 'Reason', req: true }), 'Save', () => {
    const n = Number($('#modalRoot [name=pts]').value), why = $('#modalRoot [name=why]').value.trim(); if (!Number.isInteger(n) || n === 0) return fail('Enter a whole number, not zero'); if (!why) return fail('Reason is required'); if (c.points + n < 0) return fail('Points cannot go below zero');
    c.points += n; save(); refresh(); toast('Points updated'); }); },
  'report-open'(el) { S.rep = el.dataset.name; show('report-view'); },
  'save-perms'() { $$('#permTable [data-role]').forEach(cb => { if (cb.dataset.role !== 'Owner') DB.perms[cb.dataset.role][cb.dataset.mod] = cb.checked; }); save(); applyAccess(); toast('Permissions saved'); },
  'save-form'(el) { saveForm(el.parentElement.closest('[data-form]')); },
  'reset-data'() { confirmBox('Reset all data?', '<p>This deletes everything you have entered and restores the sample records.</p>', 'Reset', () => { localStorage.removeItem(KEY); try { sessionStorage.clear(); } catch (e) { /* ignore */ } location.reload(); }); }
};

document.addEventListener('click', e => {
  const tab = e.target.closest('[data-tab]');
  if (tab) { const v = tab.closest('.view'); $$('.tabs button', v).forEach(b => b.classList.toggle('on', b === tab)); $$('.tabpanel', v).forEach(p => p.classList.toggle('on', p.id === tab.dataset.tab)); return; }
  const el = e.target.closest('[data-act],[data-go]'); if (!el) return;
  if (el.dataset.act === 'overlay' && e.target !== el) return;
  if (el.dataset.act) { const f = ACT[el.dataset.act]; if (f) f(el); return; }
  show(el.dataset.go);
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.ls) { S.ls[t.dataset.ls].q = t.value; S.ls[t.dataset.ls].p = 1; renderList(t.dataset.ls, true); }
  if (t.id === 'billSearch') renderBilling();
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.lf) { const s = S.ls[t.dataset.lf]; s.f[t.dataset.k] = t.value; s.p = 1; renderList(t.dataset.lf, true); }
  if (t.dataset.bill) { DB.cart[t.dataset.bill] = t.dataset.bill === 'customerId' ? Number(t.value) : t.value; save(); renderBilling(); }
  if (t.hasAttribute('data-period')) { S.period = t.value; refresh(); }
  if (t.id === 'pfFile') { const room = 3 - S.draft.images.length; Promise.all([...t.files].slice(0, Math.max(0, room)).map(thumb)).then(r => { S.draft.images.push(...r.filter(Boolean)); drawThumbs(); }); t.value = ''; if (room <= 0) toast('You can add up to 3 photos'); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();
  if (e.key === 'Enter') {
    if (e.target.closest('.modal') && e.target.tagName === 'INPUT' && S.ok) { e.preventDefault(); ACT['modal-ok'](); }
    else if (e.target.id === 'gsearch') globalSearch(e.target.value);
    else if (e.target.id === 'lg-pw' || e.target.id === 'lg-email') ACT.login();
    else if (e.target.id === 'billSearch') { const m = DB.products.filter(p => p.sku.toLowerCase() === e.target.value.trim().toLowerCase()); if (m.length) { const v = m[0].variants.find(x => x.stock > 0); if (v) { addToCart(m[0].id, v.id); e.target.value = ''; renderBilling(); } } }
  }
});

/* ================= Start ================= */
load();
(function boot() {
  let id = null; try { id = Number(sessionStorage.getItem('ll-user')); } catch (e) { /* ignore */ }
  const u = id && DB.staff.find(s => s.id === id && s.status === 'Active'); if (u) enterApp(u);
})();
