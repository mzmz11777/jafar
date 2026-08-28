/* ==================== Ledgerly — Accounting App ==================== */
const STORE_KEY = 'ledgerly_data_v1';
const SESSION_KEY = 'ledgerly_session_v1';

let DB = { customers:[], invoices:[], inventory:[], employees:[], ledger:[] };

function uid(){ return Date.now().toString(36)+Math.random().toString(36).slice(2,7); }
function fmt(n){ return (Number(n)||0).toLocaleString('ar-IQ',{minimumFractionDigits:0,maximumFractionDigits:2}); }
function esc(s){ return (s||'').toString().replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c])); }
function todayISO(){ return new Date().toISOString().slice(0,10); }

function saveDB(){
  try{ localStorage.setItem(STORE_KEY, JSON.stringify(DB)); }
  catch(e){ showToast('تعذر حفظ البيانات محلياً'); }
}
function loadDB(){
  try{
    const raw = localStorage.getItem(STORE_KEY);
    if(raw) DB = JSON.parse(raw);
  }catch(e){ /* ignore corrupt data, start fresh */ }
}

function showToast(msg){
  const t=document.getElementById('toast');
  t.textContent=msg; t.classList.add('show');
  clearTimeout(t._timer);
  t._timer=setTimeout(()=>t.classList.remove('show'),2200);
}

/* ---------------- AUTH ---------------- */
function doLogin(){
  const biz=document.getElementById('loginBiz').value.trim();
  const user=document.getElementById('loginUser').value.trim();
  if(!biz || !user){ showToast('الرجاء تعبئة اسم الشركة واسمك'); return; }
  localStorage.setItem(SESSION_KEY, JSON.stringify({biz,user}));
  enterApp();
}
function doLogout(){
  localStorage.removeItem(SESSION_KEY);
  document.getElementById('shell').hidden = true;
  document.getElementById('authScreen').style.display='flex';
}
function enterApp(){
  const session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
  if(!session) return;
  document.getElementById('authScreen').style.display='none';
  document.getElementById('shell').hidden=false;
  document.getElementById('bizChip').textContent = '🏢 ' + session.biz;
  document.getElementById('userChip').textContent = session.user.slice(0,1).toUpperCase() + ' ' + session.user;
  loadDB();
  renderAll();
}

/* ---------------- THEME ---------------- */
function toggleTheme(){
  const cur = document.documentElement.getAttribute('data-theme');
  const next = cur === 'dark' ? 'light' : 'dark';
  if(next==='dark') document.documentElement.setAttribute('data-theme','dark');
  else document.documentElement.removeAttribute('data-theme');
  localStorage.setItem('ledgerly_theme', next);
}
(function initTheme(){
  if(localStorage.getItem('ledgerly_theme')==='dark') document.documentElement.setAttribute('data-theme','dark');
})();

/* ---------------- NAV ---------------- */
document.querySelectorAll('.nav-btn').forEach(btn=>{
  btn.addEventListener('click',()=>switchTab(btn.dataset.tab));
});
document.addEventListener('click', e=>{
  const link = e.target.closest('[data-tab-link]');
  if(link) switchTab(link.dataset.tabLink);
});
function switchTab(tab){
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.toggle('active', b.dataset.tab===tab));
  document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active', p.id==='page-'+tab));
  document.getElementById('searchResults').hidden = true;
  if(tab==='reports') renderReport();
}

/* ---------------- RENDER ALL ---------------- */
function renderAll(){
  renderDashboard(); renderCustomers(); renderInvoices(); renderInventory(); renderEmployees(); renderLedger();
}

function custName(id){ const c=DB.customers.find(x=>x.id===id); return c? c.name : '—'; }

/* ---------------- DASHBOARD ---------------- */
function renderDashboard(){
  const income = DB.ledger.filter(l=>l.type==='income').reduce((s,l)=>s+Number(l.amount),0);
  const expense = DB.ledger.filter(l=>l.type==='expense').reduce((s,l)=>s+Number(l.amount),0);
  const net = income - expense;
  const unpaid = DB.invoices.filter(i=>i.status==='unpaid').length;

  const kpis = [
    {label:'إجمالي الإيرادات', value:fmt(income), ic:'▲', cls:'ic-green'},
    {label:'إجمالي المصروفات', value:fmt(expense), ic:'▼', cls:'ic-red'},
    {label:'صافي الربح', value:fmt(net), ic:'∑', cls: net>=0?'ic-blue':'ic-red'},
    {label:'فواتير غير مسددة', value:unpaid, ic:'!', cls: unpaid>0?'ic-amber':'ic-green'},
  ];
  document.getElementById('kpiGrid').innerHTML = kpis.map(k=>`
    <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">${k.label}</span><span class="kpi-ic ${k.cls}">${k.ic}</span></div>
    <div class="kpi-value num">${k.value}</div></div>`).join('');

  renderTrendChart();

  const low = DB.inventory.filter(i=>Number(i.qty)<=Number(i.minQty));
  document.getElementById('stockAlerts').innerHTML = low.length ? low.slice(0,6).map(i=>`
    <div class="list-row"><span>${esc(i.name)} — ${esc(i.warehouse)}</span><span class="lr-qty num">${i.qty} / ${i.minQty}</span></div>
  `).join('') : `<div class="list-row"><span>لا توجد تنبيهات — المخزون بحالة جيدة ✓</span></div>`;

  const recent = [...DB.invoices].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,6);
  document.getElementById('dashInvBody').innerHTML = recent.length ? recent.map(inv=>`
    <tr><td class="num">#${inv.num}</td><td>${esc(custName(inv.customerId))}</td><td>${inv.type==='sale'?'بيع':'شراء'}</td>
    <td class="num">${esc(inv.date)}</td><td class="num">${fmt(inv.total)}</td>
    <td><span class="badge ${inv.status}">${inv.status==='paid'?'مسددة':'غير مسددة'}</span></td></tr>`).join('')
    : `<tr><td colspan="6" style="text-align:center;color:var(--ink-soft);padding:24px;">لا توجد فواتير بعد</td></tr>`;
}

function renderTrendChart(){
  // Build last 6 months buckets
  const now = new Date();
  const buckets = [];
  for(let i=5;i>=0;i--){
    const d = new Date(now.getFullYear(), now.getMonth()-i, 1);
    buckets.push({key:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'), label:d.toLocaleDateString('ar-IQ',{month:'short'}), income:0, expense:0});
  }
  DB.ledger.forEach(l=>{
    const key = (l.date||'').slice(0,7);
    const b = buckets.find(x=>x.key===key);
    if(b){ if(l.type==='income') b.income += Number(l.amount); else b.expense += Number(l.amount); }
  });
  const max = Math.max(1, ...buckets.map(b=>Math.max(b.income,b.expense)));
  const w=520, h=180, barW=26, gap=54, pad=30;
  let bars='';
  buckets.forEach((b,idx)=>{
    const x = pad + idx*gap;
    const hi = (b.income/max)*(h-40);
    const he = (b.expense/max)*(h-40);
    bars += `
      <rect x="${x}" y="${h-30-hi}" width="${barW/2-2}" height="${hi}" rx="3" fill="var(--success,#189B6A)"></rect>
      <rect x="${x+barW/2}" y="${h-30-he}" width="${barW/2-2}" height="${he}" rx="3" fill="var(--danger,#E1493F)"></rect>
      <text x="${x+barW/2}" y="${h-10}" font-size="10.5" fill="#9498AC" text-anchor="middle">${b.label}</text>`;
  });
  document.getElementById('trendChart').innerHTML = `
    <div class="chart-legend">
      <span><i class="dot" style="background:#189B6A"></i>إيرادات</span>
      <span><i class="dot" style="background:#E1493F"></i>مصروفات</span>
    </div>
    <svg viewBox="0 0 ${w} ${h}" style="width:100%; height:auto; max-height:200px;">${bars}</svg>`;
}

/* ---------------- CUSTOMERS ---------------- */
function renderCustomers(){
  const has = DB.customers.length>0;
  document.getElementById('customersEmpty').hidden = has;
  document.getElementById('customersBody').innerHTML = DB.customers.map(c=>`
    <tr><td>${esc(c.name)}</td><td class="num">${esc(c.phone)}</td><td>${esc(c.address)}</td>
    <td class="num" style="color:${Number(c.balance)>0?'var(--danger)':'var(--success)'}">${fmt(c.balance)}</td>
    <td>${esc(c.notes)}</td>
    <td class="row-actions"><button class="btn secondary small" onclick="openModal('customer','${c.id}')">تعديل</button>
    <button class="btn danger-ghost" onclick="removeRecord('customers','${c.id}')">حذف</button></td></tr>`).join('');
}

/* ---------------- INVENTORY ---------------- */
function renderInventory(){
  const has = DB.inventory.length>0;
  document.getElementById('inventoryEmpty').hidden = has;
  document.getElementById('inventoryBody').innerHTML = DB.inventory.map(i=>{
    const low = Number(i.qty)<=Number(i.minQty);
    return `<tr><td>${esc(i.name)}</td><td>${esc(i.category)}</td><td>${esc(i.warehouse)}</td>
    <td class="num">${i.qty}</td><td class="num">${fmt(i.price)}</td>
    <td><span class="badge ${low?'low':'ok'}">${low?'منخفض':'متوفر'}</span></td>
    <td class="row-actions"><button class="btn secondary small" onclick="openModal('inventory','${i.id}')">تعديل</button>
    <button class="btn danger-ghost" onclick="removeRecord('inventory','${i.id}')">حذف</button></td></tr>`;
  }).join('');
}

/* ---------------- EMPLOYEES ---------------- */
function renderEmployees(){
  const has = DB.employees.length>0;
  document.getElementById('employeesEmpty').hidden = has;
  document.getElementById('employeesBody').innerHTML = DB.employees.map(e=>`
    <tr><td>${esc(e.name)}</td><td>${esc(e.position)}</td><td class="num">${esc(e.phone)}</td>
    <td class="num">${fmt(e.salary)}</td><td class="num">${esc(e.hireDate)}</td>
    <td class="row-actions"><button class="btn secondary small" onclick="openModal('employee','${e.id}')">تعديل</button>
    <button class="btn danger-ghost" onclick="removeRecord('employees','${e.id}')">حذف</button></td></tr>`).join('');
}

/* ---------------- LEDGER ---------------- */
function renderLedger(){
  const income = DB.ledger.filter(l=>l.type==='income').reduce((s,l)=>s+Number(l.amount),0);
  const expense = DB.ledger.filter(l=>l.type==='expense').reduce((s,l)=>s+Number(l.amount),0);
  document.getElementById('ledgerKpis').innerHTML = `
    <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">إجمالي الإيرادات</span><span class="kpi-ic ic-green">▲</span></div><div class="kpi-value num">${fmt(income)}</div></div>
    <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">إجمالي المصروفات</span><span class="kpi-ic ic-red">▼</span></div><div class="kpi-value num">${fmt(expense)}</div></div>
    <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">الصافي</span><span class="kpi-ic ${income-expense>=0?'ic-blue':'ic-red'}">∑</span></div><div class="kpi-value num">${fmt(income-expense)}</div></div>`;
  const has = DB.ledger.length>0;
  document.getElementById('ledgerEmpty').hidden = has;
  const sorted=[...DB.ledger].sort((a,b)=>b.date.localeCompare(a.date));
  document.getElementById('ledgerBody').innerHTML = sorted.map(l=>`
    <tr><td class="num">${esc(l.date)}</td><td><span class="badge ${l.type==='income'?'ok':'low'}">${l.type==='income'?'إيراد':'مصروف'}</span></td>
    <td>${esc(l.category)}</td><td class="num">${fmt(l.amount)}</td><td>${esc(l.note)}</td>
    <td class="row-actions"><button class="btn danger-ghost" onclick="removeRecord('ledger','${l.id}')">حذف</button></td></tr>`).join('');
}

/* ---------------- INVOICES ---------------- */
let invItems=[];
function renderInvoices(){
  const has = DB.invoices.length>0;
  document.getElementById('invoicesEmpty').hidden = has;
  const sorted=[...DB.invoices].sort((a,b)=>b.date.localeCompare(a.date));
  document.getElementById('invoicesBody').innerHTML = sorted.map(inv=>`
    <tr><td class="num">#${inv.num}</td><td class="num">${esc(inv.date)}</td><td>${esc(custName(inv.customerId))}</td>
    <td>${inv.type==='sale'?'بيع':'شراء'}</td><td class="num">${fmt(inv.total)}</td>
    <td><span class="badge ${inv.status}">${inv.status==='paid'?'مسددة':'غير مسددة'}</span></td>
    <td class="row-actions">
      ${inv.status==='unpaid'?`<button class="btn secondary small" onclick="markPaid('${inv.id}')">تحديد كمسددة</button>`:''}
      <button class="btn danger-ghost" onclick="removeRecord('invoices','${inv.id}')">حذف</button>
    </td></tr>`).join('');
}
function markPaid(id){
  const inv=DB.invoices.find(x=>x.id===id); inv.status='paid';
  saveDB(); renderInvoices(); renderDashboard(); showToast('تم تحديث حالة الفاتورة');
}

/* ---------------- GENERIC DELETE ---------------- */
function removeRecord(key,id){
  if(!confirm('هل أنت متأكد من الحذف؟')) return;
  DB[key] = DB[key].filter(x=>x.id!==id);
  saveDB(); renderAll();
  showToast('تم الحذف');
}

/* ---------------- MODALS ---------------- */
function openModal(type,id){
  const overlay=document.getElementById('overlay'), body=document.getElementById('modalBody');
  if(type==='customer'){
    const c = id? DB.customers.find(x=>x.id===id) : {name:'',phone:'',address:'',balance:0,notes:''};
    body.innerHTML=`<h3>${id?'تعديل عميل':'عميل جديد'}</h3>
      <div class="field"><label>الاسم</label><input id="f-name" value="${esc(c.name)}"></div>
      <div class="field"><label>رقم الهاتف</label><input id="f-phone" value="${esc(c.phone)}"></div>
      <div class="field"><label>العنوان</label><input id="f-address" value="${esc(c.address)}"></div>
      <div class="field"><label>الرصيد الحالي</label><input id="f-balance" type="number" value="${c.balance||0}"></div>
      <div class="field"><label>ملاحظات</label><textarea id="f-notes" rows="2">${esc(c.notes)}</textarea></div>
      <div class="modal-actions"><button class="btn primary" onclick="saveCustomer('${id||''}')">حفظ</button><button class="btn secondary" onclick="closeModal()">إلغاء</button></div>`;
  }
  else if(type==='inventory'){
    const i = id? DB.inventory.find(x=>x.id===id) : {name:'',category:'',warehouse:'',qty:0,price:0,minQty:5};
    body.innerHTML=`<h3>${id?'تعديل صنف':'صنف جديد'}</h3>
      <div class="field"><label>اسم الصنف</label><input id="f-name" value="${esc(i.name)}"></div>
      <div class="field"><label>الفئة</label><input id="f-category" value="${esc(i.category)}"></div>
      <div class="field"><label>المخزن</label><input id="f-warehouse" value="${esc(i.warehouse)}"></div>
      <div class="field"><label>الكمية</label><input id="f-qty" type="number" value="${i.qty}"></div>
      <div class="field"><label>سعر الوحدة</label><input id="f-price" type="number" value="${i.price}"></div>
      <div class="field"><label>الحد الأدنى للتنبيه</label><input id="f-minqty" type="number" value="${i.minQty}"></div>
      <div class="modal-actions"><button class="btn primary" onclick="saveInventory('${id||''}')">حفظ</button><button class="btn secondary" onclick="closeModal()">إلغاء</button></div>`;
  }
  else if(type==='employee'){
    const e = id? DB.employees.find(x=>x.id===id) : {name:'',position:'',phone:'',salary:0,hireDate:todayISO()};
    body.innerHTML=`<h3>${id?'تعديل موظف':'موظف جديد'}</h3>
      <div class="field"><label>الاسم</label><input id="f-name" value="${esc(e.name)}"></div>
      <div class="field"><label>الوظيفة</label><input id="f-position" value="${esc(e.position)}"></div>
      <div class="field"><label>رقم الهاتف</label><input id="f-phone" value="${esc(e.phone)}"></div>
      <div class="field"><label>الراتب الشهري</label><input id="f-salary" type="number" value="${e.salary}"></div>
      <div class="field"><label>تاريخ التعيين</label><input id="f-hiredate" type="date" value="${e.hireDate}"></div>
      <div class="modal-actions"><button class="btn primary" onclick="saveEmployee('${id||''}')">حفظ</button><button class="btn secondary" onclick="closeModal()">إلغاء</button></div>`;
  }
  else if(type==='ledger'){
    body.innerHTML=`<h3>قيد جديد</h3>
      <div class="field"><label>النوع</label><select id="f-type"><option value="income">إيراد</option><option value="expense">مصروف</option></select></div>
      <div class="field"><label>الفئة</label><input id="f-category" placeholder="مبيعات، إيجار، رواتب..."></div>
      <div class="field"><label>المبلغ</label><input id="f-amount" type="number"></div>
      <div class="field"><label>التاريخ</label><input id="f-date" type="date" value="${todayISO()}"></div>
      <div class="field"><label>ملاحظة</label><input id="f-note"></div>
      <div class="modal-actions"><button class="btn primary" onclick="saveLedger()">حفظ</button><button class="btn secondary" onclick="closeModal()">إلغاء</button></div>`;
  }
  else if(type==='invoice'){
    invItems=[{desc:'',qty:1,price:0}];
    const custOptions = DB.customers.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('');
    body.innerHTML=`<h3>فاتورة جديدة</h3>
      <div class="field"><label>العميل</label><select id="f-customer">${custOptions || '<option value="">أضف عميلاً أولاً</option>'}</select></div>
      <div class="field"><label>نوع الفاتورة</label><select id="f-type"><option value="sale">بيع</option><option value="purchase">شراء</option></select></div>
      <div class="field"><label>التاريخ</label><input id="f-date" type="date" value="${todayISO()}"></div>
      <div class="field"><label>البنود</label><div id="items-wrap"></div>
        <button class="btn secondary small" type="button" onclick="addInvItem()">+ إضافة بند</button></div>
      <div class="field"><strong>الإجمالي: <span class="num" id="inv-total">0</span></strong></div>
      <div class="modal-actions"><button class="btn primary" onclick="saveInvoice()">حفظ الفاتورة</button><button class="btn secondary" onclick="closeModal()">إلغاء</button></div>`;
    renderInvItems();
  }
  overlay.classList.add('show');
}
function closeModal(){
  document.getElementById('overlay').classList.remove('show');
  document.getElementById('modalBody').innerHTML='';
}
document.getElementById('overlay').addEventListener('click', e=>{ if(e.target.id==='overlay') closeModal(); });

function saveCustomer(id){
  const name=document.getElementById('f-name').value.trim();
  if(!name){ showToast('الرجاء إدخال اسم العميل'); return; }
  const data={name, phone:document.getElementById('f-phone').value.trim(), address:document.getElementById('f-address').value.trim(),
    balance:Number(document.getElementById('f-balance').value)||0, notes:document.getElementById('f-notes').value.trim()};
  if(id) Object.assign(DB.customers.find(x=>x.id===id), data);
  else DB.customers.push({id:uid(), ...data});
  saveDB(); closeModal(); renderCustomers(); renderDashboard(); showToast('تم حفظ بيانات العميل');
}
function saveInventory(id){
  const name=document.getElementById('f-name').value.trim();
  if(!name){ showToast('الرجاء إدخال اسم الصنف'); return; }
  const data={name, category:document.getElementById('f-category').value.trim(), warehouse:document.getElementById('f-warehouse').value.trim(),
    qty:Number(document.getElementById('f-qty').value)||0, price:Number(document.getElementById('f-price').value)||0,
    minQty:Number(document.getElementById('f-minqty').value)||0};
  if(id) Object.assign(DB.inventory.find(x=>x.id===id), data);
  else DB.inventory.push({id:uid(), ...data});
  saveDB(); closeModal(); renderInventory(); renderDashboard(); showToast('تم حفظ الصنف');
}
function saveEmployee(id){
  const name=document.getElementById('f-name').value.trim();
  if(!name){ showToast('الرجاء إدخال اسم الموظف'); return; }
  const data={name, position:document.getElementById('f-position').value.trim(), phone:document.getElementById('f-phone').value.trim(),
    salary:Number(document.getElementById('f-salary').value)||0, hireDate:document.getElementById('f-hiredate').value};
  if(id) Object.assign(DB.employees.find(x=>x.id===id), data);
  else DB.employees.push({id:uid(), ...data});
  saveDB(); closeModal(); renderEmployees(); renderDashboard(); showToast('تم حفظ بيانات الموظف');
}
function saveLedger(){
  const amount=Number(document.getElementById('f-amount').value);
  if(!amount){ showToast('الرجاء إدخال مبلغ صحيح'); return; }
  DB.ledger.push({id:uid(), type:document.getElementById('f-type').value, category:document.getElementById('f-category').value.trim(),
    amount, date:document.getElementById('f-date').value, note:document.getElementById('f-note').value.trim()});
  saveDB(); closeModal(); renderLedger(); renderDashboard(); showToast('تم إضافة القيد');
}
function addInvItem(){ invItems.push({desc:'',qty:1,price:0}); renderInvItems(); }
function removeInvItem(idx){ invItems.splice(idx,1); renderInvItems(); }
function renderInvItems(){
  document.getElementById('items-wrap').innerHTML = invItems.map((it,idx)=>`
    <div class="items-row">
      <input placeholder="الوصف" value="${esc(it.desc)}" oninput="invItems[${idx}].desc=this.value">
      <input type="number" placeholder="كمية" style="max-width:70px" value="${it.qty}" oninput="invItems[${idx}].qty=Number(this.value)||0; calcInvTotal();">
      <input type="number" placeholder="سعر" style="max-width:90px" value="${it.price}" oninput="invItems[${idx}].price=Number(this.value)||0; calcInvTotal();">
      <span class="rm" onclick="removeInvItem(${idx})">✕</span>
    </div>`).join('');
  calcInvTotal();
}
function calcInvTotal(){
  const total = invItems.reduce((s,i)=>s+(Number(i.qty)*Number(i.price)),0);
  const el=document.getElementById('inv-total'); if(el) el.textContent=fmt(total);
}
function saveInvoice(){
  const customerId = document.getElementById('f-customer').value;
  if(!customerId){ showToast('الرجاء اختيار عميل (أضف عميلاً أولاً إن لم يوجد)'); return; }
  const total = invItems.reduce((s,i)=>s+(Number(i.qty)*Number(i.price)),0);
  if(total<=0){ showToast('الرجاء إدخال بنود صحيحة'); return; }
  const num = (DB.invoices.length? Math.max(...DB.invoices.map(i=>i.num)) : 0) + 1;
  DB.invoices.push({id:uid(), num, customerId, type:document.getElementById('f-type').value,
    date:document.getElementById('f-date').value, items:invItems.filter(i=>i.desc), total, status:'unpaid'});
  saveDB(); closeModal(); renderInvoices(); renderDashboard(); showToast('تم إنشاء الفاتورة');
}

/* ---------------- SEARCH ---------------- */
function globalSearch(q){
  const box = document.getElementById('searchResults');
  q = q.trim().toLowerCase();
  if(!q){ box.hidden=true; return; }
  const custHits = DB.customers.filter(c=>c.name.toLowerCase().includes(q)).slice(0,4);
  const invHits = DB.invoices.filter(i=>String(i.num).includes(q) || custName(i.customerId).toLowerCase().includes(q)).slice(0,4);
  const itemHits = DB.inventory.filter(i=>i.name.toLowerCase().includes(q)).slice(0,4);
  if(!custHits.length && !invHits.length && !itemHits.length){ box.hidden=true; return; }
  box.hidden=false;
  box.innerHTML = `<h4>نتائج البحث</h4>`
    + custHits.map(c=>`<div class="sr-item">👤 عميل: ${esc(c.name)} — ${esc(c.phone)}</div>`).join('')
    + invHits.map(i=>`<div class="sr-item">🧾 فاتورة #${i.num} — ${esc(custName(i.customerId))} — ${fmt(i.total)}</div>`).join('')
    + itemHits.map(i=>`<div class="sr-item">📦 صنف: ${esc(i.name)} — الكمية: ${i.qty}</div>`).join('');
}

/* ---------------- REPORTS ---------------- */
function renderReport(){
  const income = DB.ledger.filter(l=>l.type==='income').reduce((s,l)=>s+Number(l.amount),0);
  const expense = DB.ledger.filter(l=>l.type==='expense').reduce((s,l)=>s+Number(l.amount),0);
  const salaries = DB.employees.reduce((s,e)=>s+Number(e.salary),0);
  const stockValue = DB.inventory.reduce((s,i)=>s+Number(i.qty)*Number(i.price),0);
  const receivables = DB.customers.reduce((s,c)=>s+Math.max(0,Number(c.balance)),0);
  document.getElementById('reportBox').innerHTML = `
    <h3 style="margin-top:0">التقرير المالي الشامل</h3>
    <table>
      <tbody>
        <tr><td>إجمالي الإيرادات</td><td class="num">${fmt(income)}</td></tr>
        <tr><td>إجمالي المصروفات</td><td class="num">${fmt(expense)}</td></tr>
        <tr><td>صافي الربح</td><td class="num" style="font-weight:800">${fmt(income-expense)}</td></tr>
        <tr><td>إجمالي الرواتب الشهرية</td><td class="num">${fmt(salaries)}</td></tr>
        <tr><td>قيمة المخزون الحالي</td><td class="num">${fmt(stockValue)}</td></tr>
        <tr><td>إجمالي الذمم المدينة (على العملاء)</td><td class="num">${fmt(receivables)}</td></tr>
        <tr><td>عدد الفواتير غير المسددة</td><td class="num">${DB.invoices.filter(i=>i.status==='unpaid').length}</td></tr>
        <tr><td>عدد العملاء</td><td class="num">${DB.customers.length}</td></tr>
        <tr><td>عدد الموظفين</td><td class="num">${DB.employees.length}</td></tr>
      </tbody>
    </table>`;
}

/* ---------------- BOOT ---------------- */
(function boot(){
  const session = localStorage.getItem(SESSION_KEY);
  if(session){ enterApp(); }
})();
