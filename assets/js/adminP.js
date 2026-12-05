// ═════════════════════════════════════════════════════════════════
// ADMIN DASHBOARD — PRO VERSION (WITH 3 ESSENTIAL CHARTS)
// File: assets/js/admin dashboard.js
// ═════════════════════════════════════════════════════════════════

function renderAdminDashboard() {
  const orders = Array.isArray(state.orders) ? state.orders : [];
  const products = Array.isArray(state.products) ? state.products : [];
  const users = Array.isArray(state.users) ? state.users : [];

  // Total sales
  const totalSales = orders.reduce((sum, o) => sum + (o.total || 0), 0);

  // Today orders
  const today = new Date().toISOString().slice(0, 10);
  const todayOrders = orders.filter(o => (o.created_at || '').startsWith(today));

  // Pending orders
  const pendingOrders = orders.filter(o => o.status === 'pending').length;

  // Last 5 orders
  const lastOrders = orders
    .slice()
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 5);

  // Best selling products
  const productSales = {};
  orders.forEach(o => {
    const items = Array.isArray(o.items) ? o.items : [];
    items.forEach(i => {
      if (!productSales[i.id]) productSales[i.id] = { title: i.title, qty: 0 };
      productSales[i.id].qty += i.qty || 1;
    });
  });

  const bestProducts = Object.values(productSales)
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);

  return `
    <div class="animate-fade">

      <h1 class="text-2xl lg:text-3xl font-black mb-8">داشبورد مدیریت</h1>

      <!-- Stats -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        ${dashboardStatCard("💰", "کل فروش", utils.formatPriceShort(totalSales), "from-emerald-500 to-green-600")}
        ${dashboardStatCard("📅", "سفارشات امروز", todayOrders.length, "from-blue-500 to-cyan-600")}
        ${dashboardStatCard("⏳", "در انتظار", pendingOrders, "from-amber-500 to-orange-600")}
        ${dashboardStatCard("📦", "محصولات", products.length, "from-violet-500 to-purple-600")}
      </div>

      <!-- Essential Charts -->
      ${renderSalesChart(orders)}
      ${renderOrdersChart(orders)}
      ${renderMonthlyRevenueChart(orders)}

      <!-- Best Selling Products -->
      <div class="glass rounded-2xl p-6 mb-8">
        <h2 class="font-bold text-lg mb-4">پرفروش‌ترین محصولات</h2>

        ${
          bestProducts.length === 0
            ? `<p class="text-white/60 text-sm">هنوز فروشی ثبت نشده است.</p>`
            : `
              <div class="space-y-3">
                ${bestProducts
                  .map(
                    p => `
                  <div class="glass rounded-xl p-4 flex items-center justify-between">
                    <span class="text-sm font-medium">${escapeHtml(p.title)}</span>
                    <span class="text-emerald-400 font-bold">${p.qty} عدد</span>
                  </div>
                `
                  )
                  .join("")}
              </div>
            `
        }
      </div>

      <!-- Recent Orders -->
      <div class="glass rounded-2xl p-6">
        <h2 class="font-bold text-lg mb-5">آخرین سفارشات</h2>

        ${
          lastOrders.length === 0
            ? `<p class="text-white/60 text-center py-12">سفارشی ثبت نشده است</p>`
            : `
              <div class="overflow-x-auto">
                <table class="w-full text-sm">
                  <thead>
                    <tr class="border-b border-white/10">
                      <th class="text-right py-4 px-3 text-white/60 font-medium">شماره</th>
                      <th class="text-right py-4 px-3 text-white/60 font-medium hidden sm:table-cell">مشتری</th>
                      <th class="text-right py-4 px-3 text-white/60 font-medium">مبلغ</th>
                      <th class="text-right py-4 px-3 text-white/60 font-medium">وضعیت</th>
                      <th class="text-right py-4 px-3 text-white/60 font-medium hidden lg:table-cell">تاریخ</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${lastOrders
                      .map(o => {
                        const statusInfo = utils.getStatusInfo(o.status);
                        return `
                          <tr class="border-b border-white/5 hover:bg-white/5 transition-colors">
                            <td class="py-4 px-3 font-mono text-xs">#${(o.id || "").slice(-6)}</td>
                            <td class="py-4 px-3 hidden sm:table-cell">${escapeHtml(o.user_name || o.user_phone)}</td>
                            <td class="py-4 px-3 text-emerald-400 font-bold">${utils.formatPrice(o.total)}</td>
                            <td class="py-4 px-3"><span class="badge ${statusInfo.badge}">${statusInfo.label}</span></td>
                            <td class="py-4 px-3 text-white/60 hidden lg:table-cell">${utils.formatDate(o.created_at)}</td>
                          </tr>
                        `;
                      })
                      .join("")}
                  </tbody>
                </table>
              </div>
            `
        }
      </div>

    </div>
  `;
}

/* Helper: stat card */
function dashboardStatCard(icon, label, value, gradient) {
  return `
    <div class="glass rounded-2xl p-5">
      <div class="flex items-center gap-4">
        <div class="w-14 h-14 bg-gradient-to-br ${gradient} rounded-xl flex items-center justify-center text-2xl shadow-lg">
          ${icon}
        </div>
        <div>
          <p class="text-white/60 text-xs">${label}</p>
          <p class="text-xl font-black">${value}</p>
        </div>
      </div>
    </div>
  `;
}

/* ============================================================
   SALES CHART (30 DAYS)
   ============================================================ */
function renderSalesChart(orders) {
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    days.push(key);
  }

  const salesMap = {};
  days.forEach(d => (salesMap[d] = 0));

  orders.forEach(o => {
    const date = (o.created_at || "").slice(0, 10);
    if (salesMap[date] !== undefined) {
      salesMap[date] += o.total || 0;
    }
  });

  const values = Object.values(salesMap);
  const maxValue = Math.max(...values, 1);

  const points = values
    .map((v, i) => `${(i / 29) * 100},${100 - (v / maxValue) * 100}`)
    .join(" ");

  return `
    <div class="glass rounded-2xl p-6 mb-8">
      <h2 class="font-bold text-lg mb-4">نمودار فروش (۳۰ روز اخیر)</h2>

      <svg viewBox="0 0 100 100" class="w-full h-40 lg:h-56">
        <polyline points="${points}" fill="none" stroke="rgba(255,255,255,0.15)" stroke-width="3"/>
        <polyline points="${points}" fill="none" stroke="url(#gradSales)" stroke-width="3"/>

        <defs>
          <linearGradient id="gradSales" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stop-color="#4ade80"/>
            <stop offset="100%" stop-color="#22c55e"/>
          </linearGradient>
        </defs>
      </svg>

      <p class="text-xs text-white/50 mt-2">فروش روزانه</p>
    </div>
  `;
}

/* ============================================================
   ORDERS COUNT CHART (30 DAYS)
   ============================================================ */
function renderOrdersChart(orders) {
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    days.push(key);
  }

  const ordersMap = {};
  days.forEach(d => (ordersMap[d] = 0));

  orders.forEach(o => {
    const date = (o.created_at || "").slice(0, 10);
    if (ordersMap[date] !== undefined) {
      ordersMap[date] += 1;
    }
  });

  const values = Object.values(ordersMap);
  const maxValue = Math.max(...values, 1);

  const points = values
    .map((v, i) => `${(i / 29) * 100},${100 - (v / maxValue) * 100}`)
    .join(" ");

  return `
    <div class="glass rounded-2xl p-6 mb-8">
      <h2 class="font-bold text-lg mb-4">تعداد سفارشات (۳۰ روز اخیر)</h2>

      <svg viewBox="0 0 100 100" class="w-full h-40 lg:h-56">
        <polyline points="${points}" fill="none" stroke="rgba(255,255,255,0.15)" stroke-width="3"/>
        <polyline points="${points}" fill="none" stroke="url(#gradOrders)" stroke-width="3"/>

        <defs>
          <linearGradient id="gradOrders" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stop-color="#60a5fa"/>
            <stop offset="100%" stop-color="#3b82f6"/>
          </linearGradient>
        </defs>
      </svg>

      <p class="text-xs text-white/50 mt-2">سفارشات روزانه</p>
    </div>
  `;
}

/* ============================================================
   MONTHLY REVENUE CHART (12 MONTHS)
   ============================================================ */
function renderMonthlyRevenueChart(orders) {
  const months = [];
  const now = new Date();

  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    months.push(key);
  }

  const revenueMap = {};
  months.forEach(m => (revenueMap[m] = 0));

  orders.forEach(o => {
    const date = o.created_at || "";
    const monthKey = date.slice(0, 7);
    if (revenueMap[monthKey] !== undefined) {
      revenueMap[monthKey] += o.total || 0;
    }
  });

  const values = Object.values(revenueMap);
  const maxValue = Math.max(...values, 1);

  const points = values
    .map((v, i) => `${(i / 11) * 100},${100 - (v / maxValue) * 100}`)
    .join(" ");

  return `
    <div class="glass rounded-2xl p-6 mb-8">
      <h2 class="font-bold text-lg mb-4">درآمد ماهانه (۱۲ ماه اخیر)</h2>

      <svg viewBox="0 0 100 100" class="w-full h-48 lg:h-64">
        <polyline points="${points}" fill="none" stroke="rgba(255,255,255,0.15)" stroke-width="3"/>
        <polyline points="${points}" fill="none" stroke="url(#gradMonthly)" stroke-width="3"/>

        <defs>
          <linearGradient id="gradMonthly" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stop-color="#f472b6"/>
            <stop offset="100%" stop-color="#ec4899"/>
          </linearGradient>
        </defs>
      </svg>

      <p class="text-xs text-white/50 mt-2">درآمد ماهانه</p>
    </div>
  `;
}

// ═══════════════════════════════════════════════════════════════
// ADMIN ORDERS
// File: assets/js/admin orders.js
// ═══════════════════════════════════════════════════════════════
function renderAdminOrders() {
  let filteredOrders = [...state.orders];
  
  if (state.orderFilter.status) {
    filteredOrders = filteredOrders.filter(o => o.status === state.orderFilter.status);
  }
  
  return `
    <div class="animate-fade">
      <h1 class="text-2xl lg:text-3xl font-black mb-8">سفارشات (${filteredOrders.length})</h1>
      
      <!-- Filter -->
      <div class="glass rounded-2xl p-5 mb-6">
        <div class="flex flex-wrap gap-2">
          <button 
            onclick="state.orderFilter.status = ''; render()"
            class="px-4 py-2.5 rounded-xl text-sm font-medium transition-all ${!state.orderFilter.status ? 'bg-violet-500 text-white' : 'glass hover:bg-white/10'}"
          >
            همه
          </button>
          ${[
            { value: 'pending', label: '⏳ در انتظار', color: 'bg-amber-500' },
            { value: 'processing', label: '⚙️ پردازش', color: 'bg-blue-500' },
            { value: 'shipped', label: '🚚 ارسال شده', color: 'bg-cyan-500' },
            { value: 'delivered', label: '✅ تحویل', color: 'bg-emerald-500' }
          ].map(opt => `
            <button 
              onclick="state.orderFilter.status = '${opt.value}'; render()"
              class="px-4 py-2.5 rounded-xl text-sm font-medium transition-all ${state.orderFilter.status === opt.value ? opt.color + ' text-white' : 'glass hover:bg-white/10'}"
            >
              ${opt.label}
            </button>
          `).join('')}
        </div>
      </div>
      
      ${filteredOrders.length > 0 ? `
        <div class="space-y-4">
          ${filteredOrders.map((order, i) => {
            const items = JSON.parse(order.items || '[]');
            const statusInfo = utils.getStatusInfo(order.status);
            
            return `
              <div class="glass rounded-2xl p-6 animate-fade" style="animation-delay: ${i * 0.05}s">
                <div class="flex flex-wrap items-center justify-between gap-4 mb-5">
                  <div>
                    <span class="font-mono font-bold">#${(order.id || '').slice(-8)}</span>
                    <p class="text-xs text-white/60 mt-1">${utils.formatDateTime(order.created_at)}</p>
                  </div>
                  
                  <div>
                    <label for="status-${order.id}" class="sr-only">وضعیت سفارش</label>
                    <select 
                      id="status-${order.id}"
                      onchange="updateOrderStatus(state.orders.find(o => o.id === '${order.id}'), this.value)"
                      class="bg-white/10 border border-white/20 rounded-xl py-2.5 px-4 text-white text-sm focus:outline-none focus:border-violet-500"
                    >
                      <option value="pending" ${order.status === 'pending' ? 'selected' : ''}>⏳ در انتظار</option>
                      <option value="processing" ${order.status === 'processing' ? 'selected' : ''}>⚙️ پردازش</option>
                      <option value="shipped" ${order.status === 'shipped' ? 'selected' : ''}>🚚 ارسال شده</option>
                      <option value="delivered" ${order.status === 'delivered' ? 'selected' : ''}>✅ تحویل</option>
                    </select>
                  </div>
                </div>
                
                <div class="grid md:grid-cols-3 gap-4">
                  <div class="glass rounded-xl p-4">
                    <p class="text-xs text-white/60 mb-2">مشتری</p>
                    <p class="font-semibold">${escapeHtml(order.user_name || 'بدون نام')}</p>
                    <p class="text-sm font-mono text-white/70">${escapeHtml(order.user_phone)}</p>
                  </div>
                  
                  <div class="glass rounded-xl p-4 hidden md:block">
                    <p class="text-xs text-white/60 mb-2">آدرس</p>
                    <p class="text-sm line-clamp-2">${escapeHtml(order.address || '-')}</p>
                  </div>
                  
                  <div class="glass rounded-xl p-4">
                    <p class="text-xs text-white/60 mb-2">مبلغ کل</p>
                    <p class="text-xl font-black text-emerald-400">${utils.formatPrice(order.total)}</p>
                    <p class="text-xs text-white/60">${items.length} کالا</p>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : `
        <div class="glass rounded-3xl p-16 text-center">
          <div class="text-7xl mb-6">🛒</div>
          <h3 class="text-2xl font-bold">سفارشی یافت ن  د</h3>
        </div>
      `}
    </div>
  `;
}

// ═══════════════════════════════════════════════════════════════
// ADMIN PANEL
// File: assets/js/admin panel.js
// ═══════════════════════════════════════════════════════════════

/* ========== Global state bootstrapping ========== */

state.reviews = Array.isArray(state.reviews) ? state.reviews : [];
state.adminReviewsSelectedProductId = state.adminReviewsSelectedProductId || null;

state.adminCoupons = Array.isArray(state.adminCoupons) ? state.adminCoupons : [];
state.adminCouponsLoading = state.adminCouponsLoading || false;
state.couponForm = state.couponForm || null;
state.supportFilter = state.supportFilter || { status: '', priority: '', view: 'all' };
state.adminSupportSelectedTicketId = state.adminSupportSelectedTicketId || null;
state.supportQuickReplies = Array.isArray(state.supportQuickReplies)
  ? state.supportQuickReplies
  : [
      { id: 'qr1', label: 'تشکر از تماس', text: 'سلام، ممنون از پیام شما. درخواست شما در حال بررسی است.' },
      { id: 'qr2', label: 'اطلاع از پیگیری', text: 'درخواست شما ثبت شد و به زودی نتیجه را اطلاع می‌دهیم.' }
    ];

state.orderFilter = state.orderFilter || { status: '' };
state.adminTab = state.adminTab || 'dashboard';

state.categoryModal = state.categoryModal || null;

/* ============================================================
   BOTTOM SHEET — FULL OPEN ONLY (iOS STYLE)
   ============================================================ */

let sheetState = {
  dragging: false,
  startY: 0,
  lastY: 0,
  lastTime: 0,
  velocity: 0,
  height: 0,
  mode: "closed" // closed | full
};

function getSheetElements() {
  return {
    sheet: document.querySelector(".admin-sheet"),
    backdrop: document.querySelector(".admin-sheet-backdrop"),
    trigger: document.querySelector(".admin-sheet-trigger")
  };
}

function sheetSetMode(mode) {
  const { sheet, backdrop, trigger } = getSheetElements();
  if (!sheet) return;

  sheetState.mode = mode;

  if (mode === "closed") {
    sheet.style.transform = `translateY(100%)`;
    backdrop.classList.remove("sheet-open");
    trigger.classList.remove("hidden-trigger");
  }

  if (mode === "full") {
    sheet.style.transform = `translateY(0%)`;
    backdrop.classList.add("sheet-open");
    trigger.classList.add("hidden-trigger");
  }
}

function sheetToggle(force) {
  if (force === true) return sheetSetMode("full");
  if (force === false) return sheetSetMode("closed");

  sheetSetMode(sheetState.mode === "closed" ? "full" : "closed");
}

function sheetDragStart(e) {
  const { sheet } = getSheetElements();
  if (!sheet) return;

  const target = e.target;
  if (!target.closest(".admin-sheet-handle")) return;

  const isTouch = e.type === "touchstart";
  const clientY = isTouch ? e.touches[0].clientY : e.clientY;

  sheetState.dragging = true;
  sheetState.startY = clientY;
  sheetState.lastY = clientY;
  sheetState.lastTime = performance.now();
  sheetState.height = sheet.offsetHeight;

  sheet.style.transition = "none";

  if (!isTouch) {
    window.addEventListener("mousemove", sheetDragMove);
    window.addEventListener("mouseup", sheetDragEnd);
  } else {
    window.addEventListener("touchmove", sheetDragMove, { passive: false });
    window.addEventListener("touchend", sheetDragEnd);
    window.addEventListener("touchcancel", sheetDragEnd);
  }
}

function sheetDragMove(e) {
  if (!sheetState.dragging) return;

  const { sheet } = getSheetElements();
  if (!sheet) return;

  const isTouch = e.type === "touchmove";
  const clientY = isTouch ? e.touches[0].clientY : e.clientY;

  if (isTouch) e.preventDefault();

  const dy = clientY - sheetState.startY;

  const now = performance.now();
  const dt = now - sheetState.lastTime;
  sheetState.velocity = (clientY - sheetState.lastY) / dt;

  sheetState.lastY = clientY;
  sheetState.lastTime = now;

  let translatePercent = 0;

  if (sheetState.mode === "full") {
    translatePercent = (dy / sheetState.height) * 100;
  } else {
    translatePercent = 100 + (dy / sheetState.height) * 100;
  }

  translatePercent = Math.max(0, Math.min(100, translatePercent));

  sheet.style.transform = `translateY(${translatePercent}%)`;
}

function sheetDragEnd() {
  if (!sheetState.dragging) return;
  sheetState.dragging = false;

  const { sheet } = getSheetElements();
  if (!sheet) return;

  sheet.style.transition = "transform 0.25s ease-out";

  const velocity = sheetState.velocity;
  const translate = parseFloat(sheet.style.transform.replace("translateY(", "").replace("%)", ""));

  if (velocity < -0.5) return sheetSetMode("full");
  if (velocity > 0.5) return sheetSetMode("closed");

  if (translate < 50) return sheetSetMode("full");

  sheetSetMode("closed");

  window.removeEventListener("mousemove", sheetDragMove);
  window.removeEventListener("mouseup", sheetDragEnd);
  window.removeEventListener("touchmove", sheetDragMove);
  window.removeEventListener("touchend", sheetDragEnd);
  window.removeEventListener("touchcancel", sheetDragEnd);
}

/* ========== Root admin panel renderer ========== */

function renderAdminPanel() {
  const tabs = [
    { id: 'dashboard', icon: '📊', label: 'داشبورد' },
    { id: 'products', icon: '📦', label: 'محصولات' },
    { id: 'orders', icon: '🛒', label: 'سفارشات' },
    { id: 'categories', icon: '🗂️', label: 'دسته‌بندی‌ها' },
    { id: 'reviews', icon: '📝', label: 'نظرات' },
    { id: 'coupons', icon: '🎟️', label: 'کدهای تخفیف' },
    { id: 'support', icon: '💬', label: 'پشتیبانی' },
    { id: 'sms', icon: '📱', label: 'پنل پیامک' },
    { id: 'email', icon: '✉️', label: 'پنل ایمیل' },
    { id: 'settings', icon: '⚙️', label: 'تنظیمات فروشگاه' },
    { id: 'admins', icon: '🛡️', label: 'کاربران مدیر' }
  ];

  const pendingReviewsCount = (state.reviews || []).filter(r => r.status === 'pending').length;
  // Support inbox badge: anything a customer wrote that no admin has answered yet.
  const openTicketsCount = Array.isArray(state.tickets)
    ? state.tickets.filter(t => t && t.status !== 'closed' && (t.status === 'open' || !t.status)).length
    : 0;

  return `
    <div class="flex flex-col lg:flex-row min-h-screen">
      <!-- Sidebar (Desktop) -->
      <aside class="hidden lg:flex w-72 glass-dark border-l border-white/5 flex-col fixed right-0 top-0 h-screen overflow-y-auto">
        <div class="p-6 border-b border-white/5">
          <div class="flex items-center gap-3">
            <span class="text-3xl">⚙️</span>
            <div>
              <h1 class="font-black text-lg">پنل مدیریت</h1>
              <p class="text-xs text-white/60">مدیریت فروشگاه</p>
            </div>
          </div>
        </div>
        <nav class="flex-1 p-4">
          ${tabs
            .map(
              tab => `
            <button 
              onclick="state.adminTab='${tab.id}'; render()"
              class="sidebar-item w-full text-right px-5 py-4 flex items-center justify-between text-sm ${state.adminTab === tab.id ? 'active' : ''}" type="button"
            >
              <div class="flex items-center gap-3">
                <span class="relative text-xl">
                  ${tab.icon}
                  ${
                    tab.id === 'reviews' && pendingReviewsCount > 0
                      ? `<span class="absolute -top-1 -right-1 bg-rose-500 text-white text-[10px] px-1.5 py-0.5 rounded-full">
                          ${pendingReviewsCount}
                         </span>`
                      : ''
                  }
                  ${
                    tab.id === 'support' && openTicketsCount > 0
                      ? `<span class="absolute -top-1 -right-1 bg-amber-500 text-slate-900 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                          ${openTicketsCount}
                         </span>`
                      : ''
                  }
                  ${
                    tab.id === 'settings' && settingsMissing().length > 0
                      ? `<span class="absolute -top-1 -right-1 bg-amber-500 text-slate-900 text-[10px] font-bold px-1.5 py-0.5 rounded-full" title="اطلاعات حقوقی ناقص است">${smsNum(settingsMissing().length)}</span>`
                      : ''
                  }
                  ${
                    tab.id === 'email' && emailFailureCount() > 0
                      ? `<span class="absolute -top-1 -right-1 bg-rose-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full" title="ایمیل ناموفق در این ماه">${smsNum(emailFailureCount())}</span>`
                      : ''
                  }
                  ${
                    tab.id === 'sms' && smsBudgetFull()
                      ? `<span class="absolute -top-1 -right-1 bg-rose-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full" title="سقف بودجهٔ پیامک تکمیل شده">!</span>`
                      : ''
                  }
                </span>
                <span class="font-medium">${tab.label}</span>
              </div>
            </button>
          `
            )
            .join('')}
        </nav>
        <div class="p-4 border-t border-white/5 space-y-2">
          <button onclick="window.open('index.html', '_blank')" class="w-full btn-ghost py-3 rounded-xl flex items-center justify-center gap-2 text-sm font-medium" type="button">🏠 مشاهده سایت (تب جدید)</button>
          <button onclick="showDbExportPanel()" class="w-full bg-emerald-500/10 text-emerald-400 py-3 rounded-xl hover:bg-emerald-500/20 flex items-center justify-center gap-2 text-sm font-medium transition-all" type="button">🗄️ دیتابیس</button>
          <button onclick="adminLogout()" class="w-full bg-rose-500/10 text-rose-400 py-3 rounded-xl hover:bg-rose-500/20 flex items-center justify-center gap-2 text-sm font-medium transition-all" type="button">🚪 خروج</button>
        </div>
      </aside>

      <!-- Mobile Header -->
      <header class="lg:hidden glass-dark border-b border-white/5 p-4">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <span class="text-2xl">⚙️</span>
            <h1 class="font-bold">پنل مدیریت</h1>
          </div>
          <div class="flex gap-2">
            <button onclick="window.open('index.html', '_blank')" class="p-2 glass rounded-xl text-sm" type="button" title="مشاهده سایت در تب جدید">🏠</button>
            <button onclick="adminLogout()" class="p-2 glass rounded-xl text-rose-400 text-sm" type="button" title="خروج از پنل">🚪</button>
          </div>
        </div>
      </header>

      <!-- Main Content -->
      <main class="flex-1 p-4 lg:p-8 overflow-auto overflow-x-hidden pb-24 lg:pb-8 lg:mr-72 mr-0">
        ${state.adminTab === 'dashboard' ? (typeof renderAdminDashboard === 'function' ? renderAdminDashboard() : '') : ''}
        ${state.adminTab === 'products' ? (typeof renderAdminProductsEditor === 'function' ? renderAdminProductsEditor() : '') : ''}
        ${state.adminTab === 'orders' ? renderAdminOrdersSafe() : ''}
        ${state.adminTab === 'categories' ? renderAdminCategoriesEditor() : ''}
        ${state.adminTab === 'reviews' ? renderAdminReviews() : ''}
        ${state.adminTab === 'coupons' ? renderAdminCouponsSafe() : ''}
        ${state.adminTab === 'support' ? renderAdminSupportSafe() : ''}
        ${state.adminTab === 'sms' ? renderAdminSmsSafe() : ''}
        ${state.adminTab === 'email' ? renderAdminEmailSafe() : ''}
        ${state.adminTab === 'settings' ? renderAdminSettingsSafe() : ''}
        ${state.adminTab === 'admins' ? (typeof renderAdminUsersManagement === 'function' ? renderAdminUsersManagement() : '') : ''}
      </main>

      <!-- Mobile Bottom Sheet Trigger -->
      <button
        type="button"
        class="admin-sheet-trigger lg:hidden ${sheetState.open ? 'hidden-trigger' : ''}"
        onclick="sheetToggle(true)"
      >
        <span class="icon">⬆️</span>
        <span>بخش‌های پنل مدیریت</span>
      </button>

      <!-- Mobile Bottom Sheet Backdrop -->
      <div 
        class="admin-sheet-backdrop lg:hidden ${sheetState.open ? 'sheet-open' : ''}"
        onclick="sheetToggle(false)"
      ></div>

      <!-- Mobile Bottom Sheet (Tabs) -->
      <div 
        class="admin-sheet lg:hidden ${sheetState.open ? 'sheet-open' : ''}"
      >
        <div class="admin-sheet-header" onmousedown="sheetDragStart(event)" ontouchstart="sheetDragStart(event)">
          <div class="admin-sheet-handle"></div>
          <div class="admin-sheet-toggle-icon" onclick="sheetToggle()">
            ▲
          </div>
        </div>
        <div class="admin-sheet-body">
          <div class="admin-sheet-tabs">
            ${tabs
              .map(tab => `
                <button
                  type="button"
                  class="admin-sheet-tab-btn ${state.adminTab === tab.id ? 'active' : ''}"
                  onclick="state.adminTab='${tab.id}'; sheetToggle(false); render()"
                >
                  <span>
                    <span class="tab-icon">${tab.icon}</span>
                    <span>${tab.label}</span>
                  </span>
                  ${
                    tab.id === 'reviews' && pendingReviewsCount > 0
                      ? `<span class="admin-sheet-tab-badge">${pendingReviewsCount}</span>`
                      : ''
                  }
                  ${
                    tab.id === 'sms' && smsBudgetFull()
                      ? '<span class="admin-sheet-tab-badge">!</span>'
                      : ''
                  }
                </button>
              `)
              .join('')}
          </div>
        </div>
      </div>

      ${renderCategoryModal()}
    </div>
  `;
}

/* ========== Helper wrapper to align legacy select to new API ========== */

function updateOrderStatus(order, nextStatus) {
  if (!order || !order.id) return;
  updateOrder(order.id, { status: nextStatus });
}

/* ========== Categories: modal-based CRUD + product assignment ========== */

function openCategoryModal(mode, id = null) {
  if (mode === 'add') {
    state.categoryModal = {
      mode: 'add',
      id: null,
      title: '',
      selectedProducts: []
    };
  } else {
    state.categories = Array.isArray(state.categories) ? state.categories : [];
    state.products = Array.isArray(state.products) ? state.products : [];

    const cat = state.categories.find(c => c.id === id);
    if (!cat) return;

    const selectedProducts = state.products.filter(p => p.category === id).map(p => p.id);

    state.categoryModal = {
      mode: 'edit',
      id,
      title: cat.title,
      selectedProducts
    };
  }
  render();
}

function closeCategoryModal() {
  state.categoryModal = null;
  render();
}

function saveCategoryModal() {
  const m = state.categoryModal;
  if (!m) return;

  const title = (m.title || '').trim();
  if (!title) {
    toast('نام دسته‌بندی الزامی است', 'warning');
    return;
  }

  state.categories = Array.isArray(state.categories) ? state.categories : [];
  state.products = Array.isArray(state.products) ? state.products : [];

  if (m.mode === 'add') {
    const id = utils.generateId();
    state.categories.push({ id, title });

    state.products.forEach(p => {
      if (m.selectedProducts.includes(p.id)) {
        p.category = id;
      }
    });

    toast('دسته‌بندی اضافه شد', 'success');
  } else {
    const cat = state.categories.find(c => c.id === m.id);
    if (!cat) return;

    cat.title = title;

    state.products.forEach(p => {
      if (p.category === m.id) p.category = '';
    });

    state.products.forEach(p => {
      if (m.selectedProducts.includes(p.id)) {
        p.category = m.id;
      }
    });

    toast('دسته‌بندی بروزرسانی شد', 'success');
  }

  closeCategoryModal();
}

function deleteCategoryWithConfirm(id) {
  state.categories = Array.isArray(state.categories) ? state.categories : [];
  state.products = Array.isArray(state.products) ? state.products : [];

  const cat = state.categories.find(c => c.id === id);
  if (!cat) return;

  state.categoryModal = null;

  state.confirmModal = {
    type: 'delete-category',
    title: 'حذف دسته',
    message: `آیا از حذف «${escapeHtml(cat.title)}» مطمئن هستید؟`,
    icon: '🗑️',
    confirmText: 'حذف',
    confirmClass: 'btn-danger',
    onConfirm: () => {
      state.categories = state.categories.filter(c => c.id !== id);
      state.products.forEach(p => {
        if (p.category === id) p.category = '';
      });
      state.confirmModal = null;
      render();
    }
  };
  render();
}

function renderCategoryModal() {
  const m = state.categoryModal;
  if (!m) return '';

  state.products = Array.isArray(state.products) ? state.products : [];

  const uncategorized = state.products.filter(p => !p.category || p.category === m.id);

  return `
    <div class="fixed inset-0 z-[200] flex items-center justify-center p-4 modal-overlay">
      <div class="glass-strong rounded-3xl p-6 lg:p-8 max-w-lg w-full max-h-[90%] overflow-y-auto animate-scale">

        <h2 class="text-xl font-black mb-6">
          ${m.mode === 'add' ? '➕ دسته‌بندی جدید' : '✏️ ویرایش دسته‌بندی'}
        </h2>

        <div class="space-y-5">

          <div>
            <label for="adm-f1" class="block text-sm text-white/70 mb-2">نام دسته *</label>
            <input 
              type="text"
              class="w-full input-style"
              value="${escapeHtml(m.title)}"
              oninput="state.categoryModal.title=this.value"
              placeholder="نام دسته را وارد کنید"
             id="adm-f1">
          </div>

          <div>
            <div class="block text-sm text-white/70 mb-2">محصولات بدون دسته</div>
            <div class="flex gap-3 overflow-x-auto pb-2">
              ${
                uncategorized.length === 0
                  ? `<p class="text-white/60 text-sm">محصول بدون دسته وجود ندارد</p>`
                  : uncategorized
                      .map(
                        p => `
                    <label class="glass rounded-xl p-3 flex-shrink-0 w-40 cursor-pointer hover:bg-white/10 transition">
                      <div class="w-full h-24 bg-white/5 rounded-lg overflow-hidden mb-2">
                        ${
                          p.image || p.main_image
                            ? `<img src="${p.image || p.main_image}" class="w-full h-full object-cover">`
                            : `<div class="w-full h-full flex items-center justify-center text-3xl">📦</div>`
                        }
                      </div>

                      <div class="flex items-center gap-2">
                        <input 
                          type="checkbox"
                          class="w-4 h-4"
                          ${m.selectedProducts.includes(p.id) ? 'checked' : ''}
                          onchange="
                            if(this.checked){
                              if(!state.categoryModal.selectedProducts.includes('${p.id}')){
                                state.categoryModal.selectedProducts.push('${p.id}');
                              }
                            } else {
                              state.categoryModal.selectedProducts = state.categoryModal.selectedProducts.filter(x => x !== '${p.id}');
                            }
                            render();
                          "
                        >
                        <span class="text-xs line-clamp-2">${escapeHtml(p.title)}</span>
                      </div>
                    </label>
                  `
                      )
                      .join('')
              }
            </div>
          </div>

        </div>

        <div class="flex gap-4 mt-8">
          ${
            m.mode === 'edit'
              ? `<button 
                  type="button" 
                  onclick="deleteCategoryWithConfirm('${m.id}')"
                  class="flex-1 btn-danger py-4 rounded-xl font-semibold"
                >
                  حذف دسته
                </button>`
              : ''
          }

          <button 
            type="button" 
            onclick="closeCategoryModal()"
            class="flex-1 btn-ghost py-4 rounded-xl font-semibold"
          >
            انصراف
          </button>

          <button 
            type="button" 
            onclick="saveCategoryModal()"
            class="flex-1 btn-primary py-4 rounded-xl font-semibold"
          >
            ثبت
          </button>
        </div>

      </div>
    </div>
  `;
}

function renderAdminCategoriesEditor() {
  state.categories = Array.isArray(state.categories) ? state.categories : [];

  return `
    <div class="animate-fade">
      <div class="flex items-center justify-between mb-6">
        <h1 class="text-2xl lg:text-3xl font-black">مدیریت دسته‌بندی‌ها (${state.categories.length})</h1>
        <button class="btn-primary px-5 py-3 rounded-xl font-semibold text-sm" type="button" onclick="openCategoryModal('add')">
          افزودن دسته
        </button>
      </div>

      <div class="grid gap-3">
        ${state.categories
          .map(
            (c, i) => `
          <div class="glass rounded-xl p-4 flex items-center justify-between animate-fade" style="animation-delay:${i *
            0.05}s">
            <div>
              <div class="font-semibold">${escapeHtml(c.title)}</div>
              <div class="text-xs text-white/60">${c.id}</div>
            </div>
            <div class="flex gap-2">
              <button class="p-2 glass rounded-xl" type="button" onclick="openCategoryModal('edit', '${c.id}')">✏️</button>
              <button class="p-2 glass rounded-xl text-rose-400 hover:bg-rose-500/20" type="button" onclick="deleteCategoryWithConfirm('${c.id}')">🗑️</button>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    </div>
  `;
}

/* ========== Reviews: product-based moderation + like/dislike ========== */

function normalizeReview(r) {
  if (!r) return null;
  r.status = r.status || 'pending';
  r.likes = typeof r.likes === 'number' ? r.likes : parseInt(r.likes || '0', 10) || 0;
  r.dislikes = typeof r.dislikes === 'number' ? r.dislikes : parseInt(r.dislikes || '0', 10) || 0;
  return r;
}

function getReviewProductId(r) {
  return r.product_id || r.productId || r.product || 'unknown';
}

function getReviewProductTitle(r) {
  return r.product_title || r.productTitle || r.product_name || 'محصول بدون نام';
}

function setReviewStatus(id, status) {
  state.reviews = Array.isArray(state.reviews) ? state.reviews : [];
  const r = state.reviews.find(x => x.id === id);
  if (!r) return;
  r.status = status;
  render();
}

function reactToReview(id, reaction) {
  state.reviews = Array.isArray(state.reviews) ? state.reviews : [];
  const r = state.reviews.find(x => x.id === id);
  if (!r) return;

  normalizeReview(r);

  const prev = r._adminReaction || null;

  if (reaction === 'like') {
    if (prev === 'like') {
      r.likes = Math.max(0, r.likes - 1);
      r._adminReaction = null;
    } else {
      if (prev === 'dislike') r.dislikes = Math.max(0, r.dislikes - 1);
      r.likes += 1;
      r._adminReaction = 'like';
    }
  } else if (reaction === 'dislike') {
    if (prev === 'dislike') {
      r.dislikes = Math.max(0, r.dislikes - 1);
      r._adminReaction = null;
    } else {
      if (prev === 'like') r.likes = Math.max(0, r.likes - 1);
      r.dislikes += 1;
      r._adminReaction = 'dislike';
    }
  }

  render();
}

function renderAdminReviews() {
  state.reviews = Array.isArray(state.reviews) ? state.reviews.map(normalizeReview) : [];

  const byProduct = {};
  state.reviews.forEach(r => {
    const pid = getReviewProductId(r);
    if (!byProduct[pid]) {
      byProduct[pid] = {
        id: pid,
        title: getReviewProductTitle(r),
        reviews: []
      };
    }
    byProduct[pid].reviews.push(r);
  });

  const productIds = Object.keys(byProduct);
  if (!state.adminReviewsSelectedProductId && productIds.length > 0) {
    state.adminReviewsSelectedProductId = productIds[0];
  }

  const activeProductId = state.adminReviewsSelectedProductId;
  const activeProduct = activeProductId ? byProduct[activeProductId] : null;
  const activeReviews = activeProduct ? activeProduct.reviews : [];

  const pendingCount = state.reviews.filter(r => r.status === 'pending').length;

  return `
    <div class="animate-fade">
      <div class="flex flex-col lg:flex-row gap-6">
        
        <!-- Products list -->
        <aside class="lg:w-72 glass rounded-2xl p-4 h-max max-h-[70vh] overflow-y-auto">
          <div class="flex items-center justify-between mb-3">
            <h2 class="text-sm font-bold flex items-center gap-2">
              <span>📝</span>
              <span>محصولات با نظر</span>
            </h2>
            ${
              pendingCount > 0
                ? `<span class="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">در انتظار: ${pendingCount}</span>`
                : ''
            }
          </div>
          ${
            productIds.length === 0
              ? `<p class="text-xs text-white/60">هنوز نظری ثبت نشده است.</p>`
              : productIds
                  .map(pid => {
                    const p = byProduct[pid];
                    const pPending = p.reviews.filter(r => r.status === 'pending').length;
                    return `
                      <button
                        type="button"
                        class="w-full text-right px-3 py-2 rounded-xl text-xs mb-1 flex items-center justify-between ${activeProductId === pid ? 'bg-white/10' : 'glass hover:bg-white/10'}"
                        onclick="state.adminReviewsSelectedProductId='${pid}'; render()"
                      >
                        <span class="line-clamp-1">${escapeHtml(p.title)}</span>
                        <span class="flex items-center gap-1 text-[10px] text-white/60">
                          <span>${p.reviews.length} نظر</span>
                          ${
                            pPending > 0
                              ? `<span class="px-1.5 py-0.5 rounded-full bg-rose-500/30 text-rose-100">${pPending}</span>`
                              : ''
                          }
                        </span>
                      </button>
                    `;
                  })
                  .join('')
          }
        </aside>

        <!-- Reviews list -->
        <section class="flex-1">
          ${
            !activeProduct
              ? `<div class="glass rounded-2xl p-10 text-center text-sm text-white/60">
                  محصولی برای نمایش نظرات انتخاب نشده است.
                </div>`
              : `
            <div class="flex items-center justify-between mb-4">
              <div>
                <h1 class="text-xl lg:text-2xl font-black mb-1">نظرات محصول</h1>
                <p class="text-xs text-white/60 line-clamp-1">${escapeHtml(activeProduct.title)}</p>
              </div>
              <div class="text-xs text-white/60">
                <span>کل نظرات: ${activeReviews.length}</span>
              </div>
            </div>

            ${
              activeReviews.length === 0
                ? `<div class="glass rounded-2xl p-10 text-center text-sm text-white/60">
                    برای این محصول نظری ثبت نشده است.
                  </div>`
                : `
              <div class="space-y-3 max-h-[70vh] overflow-y-auto">
                ${activeReviews
                  .map(r => {
                    const created = r.created_at || r.createdAt || '';
                    const rating = typeof r.rating === 'number' ? r.rating : parseInt(r.rating || '0', 10) || 0;
                    const stars = '★★★★★'.slice(0, Math.max(0, Math.min(5, rating)));
                    const emptyStars = '☆☆☆☆☆'.slice(stars.length);
                    return `
                      <div class="glass rounded-2xl p-4 text-sm">
                        <div class="flex items-center justify-between mb-2">
                          <div>
                            <div class="font-semibold text-sm">${escapeHtml(r.user_name || r.userName || 'کاربر ناشناس')}</div>
                            <div class="text-[11px] text-white/50">${utils.formatDateTime(created)}</div>
                          </div>
                          <div class="text-xs text-amber-300 font-mono">
                            <span class="text-base">${stars}<span class="text-white/20">${emptyStars}</span></span>
                            ${rating ? `<span class="ml-1 text-[11px] text-white/60">(${rating}/5)</span>` : ''}
                          </div>
                        </div>

                        <p class="text-sm text-white/80 whitespace-pre-line mb-3">${escapeHtml(r.text || r.comment || '')}</p>

                        <div class="flex items-center justify-between gap-3">
                          <div class="flex items-center gap-2 text-[11px]">
                            <button
                              type="button"
                              class="px-2 py-1 rounded-lg flex items-center gap-1 ${r._adminReaction === 'like' ? 'bg-emerald-500/20 text-emerald-300' : 'glass text-white/70 hover:bg-white/10'}"
                              onclick="reactToReview('${r.id}', 'like')"
                            >
                              👍 <span>${r.likes}</span>
                            </button>
                            <button
                              type="button"
                              class="px-2 py-1 rounded-lg flex items-center gap-1 ${r._adminReaction === 'dislike' ? 'bg-rose-500/20 text-rose-300' : 'glass text-white/70 hover:bg-white/10'}"
                              onclick="reactToReview('${r.id}', 'dislike')"
                            >
                              👎 <span>${r.dislikes}</span>
                            </button>
                          </div>

                          <div class="flex items-center gap-2 text-[11px]">
                            <span class="px-2 py-1 rounded-lg bg-white/5 text-white/70">
                              ${
                                r.status === 'approved'
                                  ? '✅ تایید شده'
                                  : r.status === 'rejected'
                                  ? '⛔ رد شده'
                                  : '⏳ در انتظار'
                              }
                            </span>
                            <button
                              type="button"
                              class="px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                              onclick="setReviewStatus('${r.id}', 'approved')"
                            >
                              تایید
                            </button>
                            <button
                              type="button"
                              class="px-2 py-1 rounded-lg bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
                              onclick="setReviewStatus('${r.id}', 'rejected')"
                            >
                              رد
                            </button>
                          </div>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
            }
          `
          }
        </section>

      </div>
    </div>
  `;
}

/* ============================================================
   ORDERS — FULL REWRITE (FAST, CLEAN, BUG‑FREE)
   ============================================================ */

function renderAdminOrdersSafe() {
  const orders = Array.isArray(state.orders) ? state.orders : [];

  // فیلتر وضعیت
  const filtered = state.orderFilter.status
    ? orders.filter(o => o.status === state.orderFilter.status)
    : orders;

  return `
    <div class="animate-fade">
      <h1 class="text-2xl lg:text-3xl font-black mb-8">
        سفارشات (${filtered.length})
      </h1>

      <!-- FILTER BAR -->
      <div class="glass rounded-2xl p-5 mb-6">
        <div class="flex flex-wrap gap-2">

          ${renderOrderFilterButton("", "همه")}
          ${renderOrderFilterButton("pending", "⏳ در انتظار")}
          ${renderOrderFilterButton("processing", "⚙️ پردازش")}
          ${renderOrderFilterButton("shipped", "🚚 ارسال شده")}
          ${renderOrderFilterButton("delivered", "✅ تحویل")}

        </div>
      </div>

      ${filtered.length === 0 ? renderOrdersEmpty() : renderOrdersList(filtered)}
    </div>
  `;
}

/* ============================================================
   FILTER BUTTON COMPONENT
   ============================================================ */

function renderOrderFilterButton(value, label) {
  const active = state.orderFilter.status === value;
  return `
    <button 
      onclick="state.orderFilter.status='${value}'; render()"
      class="px-4 py-2.5 rounded-xl text-sm font-medium transition-all 
      ${active ? 'bg-violet-500 text-white' : 'glass hover:bg-white/10'}"
    >
      ${label}
    </button>
  `;
}

/* ============================================================
   EMPTY STATE
   ============================================================ */

function renderOrdersEmpty() {
  return `
    <div class="glass rounded-3xl p-16 text-center">
      <div class="text-7xl mb-6">🛒</div>
      <h3 class="text-2xl font-bold">سفارشی یافت نشد</h3>
    </div>
  `;
}

/* ============================================================
   ORDERS LIST
   ============================================================ */

function renderOrdersList(list) {
  return `
    <div class="space-y-4">
      ${list.map(renderOrderCard).join("")}
    </div>
  `;
}

/* ============================================================
   ORDER CARD COMPONENT
   ============================================================ */

function renderOrderCard(order) {
  const items = safeParseItems(order.items);
  const total = calcOrderTotal(order, items);

  return `
    <div class="glass rounded-2xl p-6 animate-fade">

      <!-- HEADER -->
      <div class="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <span class="font-mono font-bold">#${(order.id || "").slice(-8)}</span>
          <p class="text-xs text-white/60 mt-1">
            ${utils.formatDateTime(order.created_at || order.createdAt || "")}
          </p>
        </div>

        <div>
          <select 
            onchange="updateOrder('${order.id}', { status: this.value })"
            class="bg-white/10 border border-white/20 rounded-xl py-2.5 px-4 text-white text-sm focus:outline-none focus:border-violet-500"
          >
            ${renderOrderStatusOption("pending", "⏳ در انتظار", order.status)}
            ${renderOrderStatusOption("processing", "⚙️ پردازش", order.status)}
            ${renderOrderStatusOption("shipped", "🚚 ارسال شده", order.status)}
            ${renderOrderStatusOption("delivered", "✅ تحویل", order.status)}
          </select>
        </div>
      </div>

      <!-- BODY -->
      <div class="grid md:grid-cols-3 gap-4">

        <!-- CUSTOMER -->
        <div class="glass rounded-xl p-4">
          <p class="text-xs text-white/60 mb-2">مشتری</p>
          <p class="font-semibold">${escapeHtml(order.user_name || "بدون نام")}</p>
          <p class="text-sm font-mono text-white/70">
            ${escapeHtml(order.user_phone || order.userPhone || "")}
          </p>
        </div>

        <!-- ADDRESS -->
        <div class="glass rounded-xl p-4 hidden md:block">
          <p class="text-xs text-white/60 mb-2">آدرس</p>
          <p class="text-sm line-clamp-2">${escapeHtml(order.address || "-")}</p>
        </div>

        <!-- TOTAL -->
        <div class="glass rounded-xl p-4">
          <p class="text-xs text-white/60 mb-2">مبلغ کل</p>
          <p class="text-xl font-black text-emerald-400">
            ${utils.formatPrice(total)}
          </p>
          <p class="text-xs text-white/60">${items.length} کالا</p>
        </div>

      </div>
    </div>
  `;
}

/* ============================================================
   HELPERS
   ============================================================ */

function safeParseItems(items) {
  if (Array.isArray(items)) return items;
  try {
    const parsed = JSON.parse(items || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function calcOrderTotal(order, items) {
  if (order.total) return order.total;
  const subtotal = order.subtotal || 0;
  const shipping = order.shipping || 0;
  return subtotal + shipping;
}

function renderOrderStatusOption(value, label, current) {
  return `
    <option value="${value}" ${current === value ? "selected" : ""}>
      ${label}
    </option>
  `;
}

/* ========== Support: messenger-style + quick replies ========== */

function getTicketMessages(t) {
  if (!t) return [];
  if (Array.isArray(t.messages)) return t.messages;
  try {
    const parsed = JSON.parse(t.messages || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function setTicketMessages(t, msgs) {
  t.messages = Array.isArray(msgs) ? msgs : [];
}

async function addTicketMessage(ticket, payload) {
  if (!ticket) return false;
  const text = String(payload.text || '').trim();
  if (!text) return false;
  if (!window.API) { toast('ارتباط با سرور برقرار نیست', 'error'); return false; }

  try {
    const data = await API.admin.replyTicket(ticket.id, text);
    const updated = data && data.ticket;
    if (updated) {
      const idx = (state.tickets || []).findIndex(t => String(t.id) === String(ticket.id));
      if (idx >= 0) state.tickets[idx] = updated;
      else state.tickets = [updated, ...(state.tickets || [])];
    }
    toast('✅ پاسخ ارسال شد');
    render();
    return true;
  } catch (err) {
    toast(err.message || 'ارسال پاسخ ناموفق بود', 'error');
    render();
    return false;
  }
}

async function updateTicketStatus(ticket, status) {
  if (!ticket) return;
  if (!window.API) { toast('ارتباط با سرور برقرار نیست', 'error'); return; }

  try {
    const data = await API.admin.setTicketStatus(ticket.id, status);
    const updated = data && data.ticket;
    const idx = (state.tickets || []).findIndex(t => String(t.id) === String(ticket.id));
    if (idx >= 0 && updated) state.tickets[idx] = updated;
    else if (idx >= 0) state.tickets[idx].status = status;
    toast(status === 'closed' ? 'تیکت بسته شد' : 'وضعیت تیکت به‌روزرسانی شد');
  } catch (err) {
    toast(err.message || 'تغییر وضعیت ناموفق بود', 'error');
  }
  render();
}

function closeTicket(ticket) {
  return updateTicketStatus(ticket, 'closed');
}

async function loadAdminTickets() {
  if (!window.API) return;
  state.adminTicketsLoading = true;
  render();
  try {
    const data = await API.admin.tickets({});
    state.tickets = (data && data.tickets) || [];
  } catch (err) {
    toast(err.message || 'دریافت تیکت‌ها ناموفق بود', 'error');
  }
  state.adminTicketsLoading = false;
  render();
}

// ── Coupons (FUN-08) ──────────────────────────────────────────────────────

async function loadAdminCoupons() {
  if (!window.API) return;
  state.adminCouponsLoading = true;
  render();
  try {
    const data = await API.admin.coupons();
    state.adminCoupons = (data && data.coupons) || [];
  } catch (err) {
    toast(err.message || 'دریافت کدهای تخفیف ناموفق بود', 'error');
  }
  state.adminCouponsLoading = false;
  render();
}

function couponFormDefaults() {
  return {
    id: '',
    code: '',
    type: 'percent',
    value: 10,
    min_subtotal: 0,
    max_discount: '',
    max_uses: 0,
    per_user_limit: 1,
    starts_at: '',
    expires_at: '',
    active: true
  };
}

function toLocalInput(value) {
  if (!value) return '';
  const raw = String(value).replace(' ', 'T').slice(0, 16);
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw) ? raw : '';
}

function openCouponForm(coupon) {
  if (coupon) {
    state.couponForm = {
      id: coupon.id || '',
      code: coupon.code || '',
      type: coupon.type || 'percent',
      value: coupon.value || 0,
      min_subtotal: coupon.min_subtotal || 0,
      max_discount: coupon.max_discount == null ? '' : coupon.max_discount,
      max_uses: coupon.max_uses || 0,
      per_user_limit: coupon.per_user_limit == null ? 1 : coupon.per_user_limit,
      starts_at: toLocalInput(coupon.starts_at),
      expires_at: toLocalInput(coupon.expires_at),
      active: !!coupon.active
    };
  } else {
    state.couponForm = couponFormDefaults();
  }
  render();
}

function closeCouponForm() {
  state.couponForm = null;
  render();
}

async function saveCouponAdmin() {
  const form = state.couponForm;
  if (!form) return;
  if (!window.API) { toast('ارتباط با سرور برقرار نیست', 'error'); return; }

  const payload = {
    id: form.id || undefined,
    code: String(form.code || '').trim(),
    type: form.type,
    value: Number(form.value) || 0,
    min_subtotal: Number(form.min_subtotal) || 0,
    max_discount: form.max_discount === '' ? null : Number(form.max_discount) || 0,
    max_uses: Number(form.max_uses) || 0,
    per_user_limit: Number(form.per_user_limit) || 0,
    starts_at: form.starts_at || null,
    expires_at: form.expires_at || null,
    active: !!form.active
  };

  if (!payload.code) { toast('کد تخفیف را وارد کنید', 'warning'); return; }

  try {
    const data = await API.admin.saveCoupon(payload);
    const saved = data && data.coupon;
    if (saved) {
      const idx = state.adminCoupons.findIndex(c => c.id === saved.id);
      if (idx >= 0) state.adminCoupons[idx] = saved;
      else state.adminCoupons.unshift(saved);
    }
    toast('✅ کد تخفیف ذخیره شد');
    state.couponForm = null;
  } catch (err) {
    toast(err.message || 'ذخیره کد تخفیف ناموفق بود', 'error');
  }
  render();
}

async function deleteCouponAdmin(coupon) {
  if (!coupon) return;
  if (!confirm('کد تخفیف «' + coupon.code + '» حذف شود؟')) return;
  if (!window.API) { toast('ارتباط با سرور برقرار نیست', 'error'); return; }

  try {
    await API.admin.deleteCoupon(coupon.id);
    state.adminCoupons = state.adminCoupons.filter(c => c.id !== coupon.id);
    toast('کد تخفیف حذف شد');
  } catch (err) {
    toast(err.message || 'حذف ناموفق بود', 'error');
  }
  render();
}

function renderCouponForm() {
  const f = state.couponForm;
  if (!f) return '';

  const field = (id, label) => `
    <div>
      <label for="cf-${id}" class="block text-xs text-white/70 mb-1">${label}</label>
      <input id="cf-${id}" class="input-style w-full"
        value="${escapeHtml(String(f[id] == null ? '' : f[id]))}"
        oninput="state.couponForm.${id} = this.value">
    </div>`;

  return `
    <div class="glass rounded-2xl p-6 mb-6">
      <h2 class="font-bold text-lg mb-4">${f.id ? 'ویرایش کد تخفیف' : 'کد تخفیف جدید'}</h2>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label for="cf-code" class="block text-xs text-white/70 mb-1">کد (فقط حروف انگلیسی و عدد)</label>
          <input id="cf-code" class="input-style w-full text-left" dir="ltr" maxlength="40"
            value="${escapeHtml(String(f.code || ''))}" placeholder="WELCOME10"
            oninput="state.couponForm.code = this.value.toUpperCase()">
        </div>
        <div>
          <label for="cf-type" class="block text-xs text-white/70 mb-1">نوع</label>
          <select id="cf-type" class="input-style w-full" onchange="state.couponForm.type = this.value">
            <option value="percent" ${f.type === 'percent' ? 'selected' : ''}>درصدی</option>
            <option value="fixed" ${f.type === 'fixed' ? 'selected' : ''}>مبلغ ثابت (تومان)</option>
          </select>
        </div>
        ${field('value', f.type === 'percent' ? 'درصد تخفیف (۱ تا ۹۰)' : 'مبلغ تخفیف (تومان)')}
        ${field('min_subtotal', 'حداقل مبلغ سبد (۰ = بدون شرط)')}
        ${field('max_discount', 'سقف تخفیف (خالی = بدون سقف)')}
        ${field('max_uses', 'سقف کل استفاده (۰ = نامحدود)')}
        ${field('per_user_limit', 'سقف هر کاربر (۰ = نامحدود)')}
        <div>
          <label for="cf-starts_at" class="block text-xs text-white/70 mb-1">شروع</label>
          <input id="cf-starts_at" type="datetime-local" class="input-style w-full text-left" dir="ltr"
            value="${escapeHtml(f.starts_at || '')}" onchange="state.couponForm.starts_at = this.value">
        </div>
        <div>
          <label for="cf-expires_at" class="block text-xs text-white/70 mb-1">پایان</label>
          <input id="cf-expires_at" type="datetime-local" class="input-style w-full text-left" dir="ltr"
            value="${escapeHtml(f.expires_at || '')}" onchange="state.couponForm.expires_at = this.value">
        </div>
        <div class="flex items-end">
          <label class="flex items-center gap-2 cursor-pointer text-sm">
            <input type="checkbox" id="cf-active" class="w-4 h-4" ${f.active ? 'checked' : ''}
              onchange="state.couponForm.active = this.checked">
            <span>فعال باشد</span>
          </label>
        </div>
      </div>
      <div class="flex gap-2 mt-5">
        <button type="button" onclick="saveCouponAdmin()" class="btn-primary px-5 py-2.5 rounded-xl text-sm font-bold">ذخیره</button>
        <button type="button" onclick="closeCouponForm()" class="btn-ghost px-4 py-2.5 rounded-xl text-sm">انصراف</button>
      </div>
    </div>
  `;
}

function renderAdminCouponsSafe() {
  if (!state._adminCouponsLoaded) {
    state._adminCouponsLoaded = true;
    loadAdminCoupons();
  }

  const list = Array.isArray(state.adminCoupons) ? state.adminCoupons : [];
  const now = new Date();

  return `
    <div class="flex items-center justify-between mb-6 flex-wrap gap-3">
      <h1 class="text-2xl font-black">کدهای تخفیف</h1>
      <div class="flex gap-2">
        <button type="button" onclick="loadAdminCoupons()" class="btn-ghost px-4 py-2.5 rounded-xl text-sm">🔄 بروزرسانی</button>
        <button type="button" onclick="${'state.couponForm ? closeCouponForm() : openCouponForm()'}"
          class="btn-primary px-5 py-2.5 rounded-xl text-sm font-bold">
          ${state.couponForm ? 'بستن فرم' : '+ کد تخفیف جدید'}
        </button>
      </div>
    </div>

    ${state.couponForm ? renderCouponForm() : ''}

    ${state.adminCouponsLoading && list.length === 0 ? '<p class="text-white/60 text-sm">در حال بارگذاری…</p>' : ''}

    ${list.length === 0 && !state.adminCouponsLoading ? `
      <div class="glass rounded-2xl p-8 text-center text-white/60 text-sm">
        هنوز کد تخفیفی ساخته نشده است. با دکمهٔ بالا اولین کد را بسازید.
      </div>
    ` : ''}

    ${list.length ? `
      <div class="grid gap-3">
        ${list.map(c => {
          const expired = c.expires_at && new Date(String(c.expires_at).replace(' ', 'T') + 'Z') < now;
          const exhausted = c.max_uses > 0 && c.used_count >= c.max_uses;
          const status = !c.active ? { text: 'غیرفعال', cls: 'bg-white/10 text-white/60' }
            : expired ? { text: 'منقضی', cls: 'bg-rose-500/15 text-rose-300' }
            : exhausted ? { text: 'تکمیل ظرفیت', cls: 'bg-amber-500/15 text-amber-300' }
            : { text: 'فعال', cls: 'bg-emerald-500/15 text-emerald-300' };

          return `
            <div class="glass rounded-2xl p-4 flex flex-col md:flex-row md:items-center gap-3 justify-between">
              <div class="flex items-center gap-3 flex-wrap">
                <span class="font-mono font-bold text-lg" dir="ltr">${escapeHtml(c.code)}</span>
                <span class="badge ${status.cls} text-xs">${status.text}</span>
                <span class="text-sm text-white/70">${escapeHtml(c.label)}</span>
              </div>
              <div class="flex items-center gap-3 text-xs text-white/60 flex-wrap">
                <span>استفاده: ${c.used_count}${c.max_uses > 0 ? ' / ' + c.max_uses : ''}</span>
                ${c.min_subtotal > 0 ? `<span>حداقل سبد: ${utils.formatPrice(c.min_subtotal)}</span>` : ''}
                ${c.expires_at ? `<span>تا ${escapeHtml(String(c.expires_at).slice(0, 10))}</span>` : ''}
              </div>
              <div class="flex items-center gap-2">
                <button type="button" onclick="openCouponForm(state.adminCoupons.find(c => c.id === '${c.id}'))"
                  class="btn-ghost px-3 py-1.5 rounded-lg text-xs">ویرایش</button>
                <button type="button" onclick="deleteCouponAdmin(state.adminCoupons.find(c => c.id === '${c.id}'))"
                  class="btn-ghost text-rose-400 px-3 py-1.5 rounded-lg text-xs">حذف</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    ` : ''}
  `;
}

/* Quick replies CRUD */

function addQuickReply(label, text) {
  const lbl = String(label || '').trim();
  const txt = String(text || '').trim();
  if (!lbl || !txt) {
    toast('عنوان و متن پاسخ آماده الزامی است', 'warning');
    return;
  }
  const id = (utils && utils.uid ? utils.uid() : 'qr_' + Date.now());
  state.supportQuickReplies.push({ id, label: lbl, text: txt });
  if (window.AppState) AppState.set({ supportQuickReplies: state.supportQuickReplies });
  toast('پاسخ آماده اضافه شد', 'success');
  render();
}

function deleteQuickReply(id) {
  state.supportQuickReplies = state.supportQuickReplies.filter(q => q.id !== id);
  if (window.AppState) AppState.set({ supportQuickReplies: state.supportQuickReplies });
  toast('پاسخ آماده حذف شد', 'success');
  render();
}

function renderAdminSupportQuickReplies() {
  const list = Array.isArray(state.supportQuickReplies) ? state.supportQuickReplies : [];

  return `
    <div class="glass rounded-2xl p-4 lg:p-6 animate-fade">
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-lg lg:text-xl font-bold flex items-center gap-2">
          <span>⚡</span><span>مدیریت پاسخ‌های آماده</span>
        </h2>
      </div>

      <form class="grid gap-3 mb-5" onsubmit="event.preventDefault(); addQuickReply(this.label.value, this.text.value); this.reset();">
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div class="lg:col-span-1">
            <label for="adm-label" class="block text-xs text-white/60 mb-1">عنوان پاسخ *</label>
            <input name="label" class="input-style w-full" placeholder="مثال: تشکر از تماس" required id="adm-label">
          </div>
          <div class="lg:col-span-2">
            <label for="adm-text" class="block text-xs text-white/60 mb-1">متن پاسخ *</label>
            <textarea name="text" class="input-style w-full resize-none" rows="2" placeholder="متن کامل پاسخ آماده..." required id="adm-text"></textarea>
          </div>
        </div>
        <div class="flex justify-end">
          <button class="btn-primary px-4 py-2 rounded-xl text-sm font-semibold" type="submit">افزودن پاسخ آماده</button>
        </div>
      </form>

      <div class="space-y-2 max-h-[55vh] overflow-y-auto">
        ${
          list.length === 0
            ? `<div class="text-sm text-white/60">پاسخ آماده‌ای ثبت نشده است.</div>`
            : list
                .map(
                  q => `
              <div class="glass rounded-xl p-3 flex items-start justify-between gap-3">
                <div class="flex-1 min-w-0">
                  <div class="font-semibold text-sm mb-1">${q.label}</div>
                  <div class="text-xs text-white/70 whitespace-pre-line">${escapeHtml(q.text)}</div>
                </div>
                <button type="button" class="btn-ghost text-rose-400 text-xs px-3 py-1 rounded-lg" onclick="deleteQuickReply('${q.id}')">حذف</button>
              </div>
            `
                )
                .join('')
        }
      </div>
    </div>
  `;
}

// ── SMS panel: provider, per-event switches, budget and delivery log ───────
// The point of this tab is cost control: every switch and every number here
// changes what the shop is allowed to spend before a message leaves the server.
// The server is authoritative (includes/sms.php); the panel only mirrors it.

const SMS_PROVIDER_LABELS = {
  outbox: 'آزمایشی (بدون ارسال واقعی)',
  kavenegar: 'کاوه‌نگار',
  smsir: 'SMS.ir',
  generic: 'سرویس اختصاصی (HTTP)'
};

const SMS_STATUS_STYLE = {
  sent: { label: 'ارسال شد', cls: 'bg-emerald-500/15 text-emerald-300' },
  failed: { label: 'ناموفق', cls: 'bg-rose-500/15 text-rose-300' },
  blocked: { label: 'مسدود شد', cls: 'bg-amber-500/15 text-amber-300' },
  queued: { label: 'در صف', cls: 'bg-sky-500/15 text-sky-300' }
};

const SMS_BLOCK_REASONS = {
  event_disabled: 'رویداد خاموش است',
  monthly_budget_exceeded: 'سقف بودجهٔ ماهانه',
  disabled: 'ارسال خاموش است',
  invalid_phone: 'شمارهٔ نامعتبر',
  outbox: 'حالت آزمایشی'
};

function smsNum(n) {
  const value = safeNumber(n, 0);
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function smsStats() {
  return (state.adminSms && state.adminSms.stats) || null;
}

function smsBudgetFull() {
  const stats = smsStats();
  return !!(stats && stats.budget > 0 && stats.usedPercent >= 100);
}

function smsFormFromSettings(settings) {
  const s = settings || {};
  return {
    enabled: !!s.enabled,
    provider: s.provider || 'outbox',
    apiKey: '',
    clearKey: false,
    sender: s.sender || '',
    genericUrl: s.genericUrl || '',
    pricePerSms: safeNumber(s.pricePerSms, 150),
    monthlyBudget: safeNumber(s.monthlyBudget, 0),
    charsPerSegment: safeNumber(s.charsPerSegment, 70),
    events: Object.assign({}, s.events || {})
  };
}

function smsEnsureForm() {
  if (!state.smsForm) {
    state.smsForm = smsFormFromSettings(state.adminSms && state.adminSms.settings);
  }
  return state.smsForm;
}

function smsSetField(key, value) {
  smsEnsureForm()[key] = value;
  smsUpdatePreview();
}

function smsSetProvider(value) {
  smsEnsureForm().provider = value;
  smsUpdatePreview();
  render();
}

function smsToggleEnabled(checked) {
  smsEnsureForm().enabled = !!checked;
  render();
}

function smsClearKeyToggle(checked) {
  smsEnsureForm().clearKey = !!checked;
  render();
}

function smsToggleEvent(key, checked) {
  const form = smsEnsureForm();
  form.events = form.events || {};
  form.events[key] = !!checked;
}

function smsUpdatePreview() {
  const out = document.getElementById('sms-preview-out');
  if (out) out.innerHTML = smsPreviewHtml();
}

function smsPreview(text) {
  state.smsPreviewText = String(text || '');
  smsUpdatePreview();
}

function smsPreviewHtml() {
  const form = smsEnsureForm();
  const chars = String(state.smsPreviewText || '').trim().length;
  const per = Math.max(1, Number(form.charsPerSegment) || 70);
  const segments = chars === 0 ? 0 : Math.ceil(chars / per);
  const price = Math.max(0, Number(form.pricePerSms) || 0);
  const cost = segments * price;
  const remaining = (Number(form.monthlyBudget) || 0) > 0 ? Number(form.monthlyBudget) - cost : null;

  return `
    <span class="px-3 py-1.5 rounded-full bg-white/5 text-xs">${smsNum(chars)} کاراکتر</span>
    <span class="px-3 py-1.5 rounded-full bg-white/5 text-xs">${smsNum(segments)} بخش</span>
    <span class="px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-300 text-xs font-bold">${smsNum(cost)} تومان</span>
    ${
      remaining !== null && remaining < 0
        ? '<span class="px-3 py-1.5 rounded-full bg-rose-500/15 text-rose-300 text-xs">از بودجهٔ ماهانه بیشتر است</span>'
        : ''
    }
  `;
}

async function loadAdminSms() {
  if (!window.API || !API.admin || typeof API.admin.sms !== 'function') return;
  state.adminSmsLoading = true;
  render();
  try {
    const data = await API.admin.sms();
    if (data) {
      state.adminSms = {
        settings: data.settings || null,
        stats: data.stats || null,
        log: Array.isArray(data.log) ? data.log : []
      };
      state.smsForm = smsFormFromSettings(data.settings);
      state._adminSmsLoaded = true;
    }
  } catch (err) {
    toast(err.message || 'دریافت تنظیمات پیامک ناموفق بود', 'error');
  }
  state.adminSmsLoading = false;
  render();
}

async function smsRefreshStats() {
  if (!window.API || !API.admin || typeof API.admin.sms !== 'function') return;
  try {
    const data = await API.admin.sms();
    if (data) {
      state.adminSms = {
        settings: data.settings || (state.adminSms && state.adminSms.settings) || null,
        stats: data.stats || null,
        log: Array.isArray(data.log) ? data.log : []
      };
      state._adminSmsLoaded = true;
    }
  } catch (err) {
    /* the caller already reports a message */
  }
}

async function smsSave() {
  if (!window.API || !API.admin || state.adminSmsSaving) return;
  const form = smsEnsureForm();

  const price = Number(form.pricePerSms);
  const budget = Number(form.monthlyBudget);
  const chars = Number(form.charsPerSegment);
  if (!Number.isFinite(price) || price < 0) return toast('هزینهٔ هر پیامک را درست وارد کنید', 'error');
  if (!Number.isFinite(budget) || budget < 0) return toast('سقف بودجه را درست وارد کنید', 'error');
  if (!Number.isFinite(chars) || chars < 1 || chars > 500) return toast('تعداد کاراکتر هر بخش باید بین ۱ تا ۵۰۰ باشد', 'error');

  state.adminSmsSaving = true;
  render();
  try {
    const data = await API.admin.saveSms({
      enabled: !!form.enabled,
      provider: form.provider,
      api_key: String(form.apiKey || ''),
      clear_key: !!form.clearKey,
      sender: String(form.sender || ''),
      generic_url: String(form.genericUrl || ''),
      price_per_sms: Math.round(price),
      monthly_budget: Math.round(budget),
      chars_per_segment: Math.round(chars),
      events: Object.assign({}, form.events)
    });
    state.adminSms = {
      settings: data.settings || null,
      stats: data.stats || (state.adminSms && state.adminSms.stats) || null,
      log: (state.adminSms && state.adminSms.log) || []
    };
    state.smsForm = smsFormFromSettings(data.settings);
    state._adminSmsLoaded = true;
    toast('تنظیمات پیامک ذخیره شد');
    await smsRefreshStats();
  } catch (err) {
    toast(err.message || 'ذخیرهٔ تنظیمات پیامک ناموفق بود', 'error');
  }
  state.adminSmsSaving = false;
  render();
}

async function smsSendTest() {
  if (!window.API || !API.admin || state.adminSmsTesting) return;
  const phone = String(state.smsTestPhone || '').trim();
  if (!/^09\d{9}$/.test(phone)) return toast('شمارهٔ موبایل را به شکل 09xxxxxxxxx وارد کنید', 'error');

  state.adminSmsTesting = true;
  state.smsTestResult = null;
  render();
  try {
    const data = await API.admin.testSms({ phone: phone });
    const result = (data && data.result) || {};
    state.smsTestResult = {
      ok: !!result.ok,
      status: result.status || '',
      text: result.ok ? 'پیام آزمایشی ارسال شد.' : result.message || 'پیام آزمایشی ارسال نشد.'
    };
    await smsRefreshStats();
  } catch (err) {
    state.smsTestResult = { ok: false, status: 'failed', text: err.message || 'ارسال آزمایشی ناموفق بود' };
  }
  state.adminSmsTesting = false;
  render();
}

function renderAdminSmsSafe() {
  if (!state._adminSmsLoaded) {
    state._adminSmsLoaded = true;
    loadAdminSms();
  }

  const form = smsEnsureForm();
  const settings = (state.adminSms && state.adminSms.settings) || {};
  const stats = smsStats();
  const log = (state.adminSms && Array.isArray(state.adminSms.log)) ? state.adminSms.log : [];
  const catalog = settings.eventsCatalog || {};
  const events = Object.keys(catalog).length ? Object.keys(catalog) : Object.keys(form.events || {});

  const used = stats && stats.usedPercent != null ? stats.usedPercent : 0;
  const barColor = used >= 100 ? 'bg-rose-500' : used >= 80 ? 'bg-amber-400' : 'bg-emerald-500';
  const activeProvider = form.provider || 'outbox';
  const isLive = !!settings.enabled && activeProvider !== 'outbox';

  const field = (label, id, hint, control) => `
    <div>
      <label for="${id}" class="block text-xs text-white/70 mb-1">${label}</label>
      ${control}
      ${hint ? `<p class="text-[11px] text-white/45 mt-1 leading-5">${hint}</p>` : ''}
    </div>
  `;

  return `
    <div class="flex items-start justify-between mb-6 flex-wrap gap-3">
      <div>
        <h1 class="text-2xl font-black flex items-center gap-2">📱 پنل پیامک</h1>
        <p class="text-xs text-white/55 mt-2 leading-6 max-w-2xl">
          هر پیامک برای فروشگاه هزینه دارد؛ این‌جا تعیین می‌کنید چه پیامکی ارسال شود، هر پیامک چقدر حساب شود و
          سقف ماهانه چقدر باشد. وقتی بودجه تمام شود، سرور به‌جای ارسال، پیام را مسدود و ثبت می‌کند.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <span id="sms-status-pill"
          class="px-3 py-1.5 rounded-full text-xs font-bold ${
            isLive
              ? 'bg-emerald-500/15 text-emerald-300'
              : settings.enabled
                ? 'bg-sky-500/15 text-sky-300'
                : 'bg-white/10 text-white/60'
          }">
          ${isLive ? 'فعال — ارسال واقعی' : settings.enabled ? 'فعال — حالت آزمایشی' : 'خاموش'}
        </span>
        <button type="button" onclick="loadAdminSms()" class="btn-ghost px-4 py-2.5 rounded-xl text-sm">🔄 بروزرسانی</button>
      </div>
    </div>

    ${settings.needsSetup ? `
      <div class="mb-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 text-sm text-amber-200 leading-6">
        جدول‌های پیامک هنوز در دیتابیس ساخته نشده‌اند. یک‌بار <span dir="ltr" class="font-mono">install.php</span>
        را اجرا کنید تا تنظیمات ذخیره شوند؛ تا آن موقع حالت آزمایشی فعال است.
      </div>
    ` : ''}
    ${smsBudgetFull() ? `
      <div class="mb-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 p-4 text-sm text-rose-200 leading-6">
        ⚠️ سقف بودجهٔ ماهانهٔ پیامک تکمیل شده است. تا آغاز ماه بعد (یا افزایش سقف) هیچ پیامکی ارسال نمی‌شود؛
        کد ورود مدیر در outbox ذخیره می‌شود تا دسترسی از دست نرود.
      </div>
    ` : ''}
    ${activeProvider === 'outbox' ? `
      <div class="mb-4 rounded-2xl bg-sky-500/10 border border-sky-500/25 p-4 text-sm text-sky-200 leading-6">
        حالت آزمایشی: پیام‌ها فقط در پوشهٔ <span dir="ltr" class="font-mono">outbox</span> ذخیره می‌شوند،
        به گوشی کسی نمی‌روند و هزینه‌ای هم ثبت نمی‌شود. برای ارسال واقعی یک سرویس‌دهنده انتخاب کنید.
      </div>
    ` : ''}
    ${!settings.enabled ? `
      <div class="mb-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 text-sm text-amber-200 leading-6">
        ارسال پیامک خاموش است: هیچ پیامکی (حتی کد ورود مدیر) به سرویس‌دهنده فرستاده نمی‌شود.
      </div>
    ` : ''}

    <div class="grid sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-5">
      <div class="glass rounded-2xl p-4">
        <p class="text-xs text-white/55 mb-1">هزینهٔ این ماه</p>
        <p id="sms-spent" class="text-xl font-black">${stats ? smsNum(stats.spent) : '—'} <span class="text-xs font-normal text-white/50">تومان</span></p>
      </div>
      <div class="glass rounded-2xl p-4">
        <p class="text-xs text-white/55 mb-1">سقف بودجه</p>
        <p id="sms-budget" class="text-xl font-black">${
          stats && stats.budget > 0 ? smsNum(stats.budget) + ' <span class="text-xs font-normal text-white/50">تومان</span>' : 'بدون سقف'
        }</p>
      </div>
      <div class="glass rounded-2xl p-4">
        <p class="text-xs text-white/55 mb-1">باقی‌ماندهٔ بودجه</p>
        <p id="sms-remaining" class="text-xl font-black">${
          stats && stats.remaining != null ? smsNum(stats.remaining) + ' <span class="text-xs font-normal text-white/50">تومان</span>' : '—'
        }</p>
      </div>
      <div class="glass rounded-2xl p-4">
        <p class="text-xs text-white/55 mb-1">پیامک‌های این ماه</p>
        <p class="text-sm font-bold mt-1">
          <span class="text-emerald-300">${stats ? smsNum((stats.counts && stats.counts.sent) || 0) : 0} ارسال</span>
          <span class="text-white/30">·</span>
          <span class="text-amber-300">${stats ? smsNum((stats.counts && stats.counts.blocked) || 0) : 0} مسدود</span>
        </p>
      </div>
    </div>

    <div class="glass rounded-2xl p-4 mb-5">
      <div class="flex items-center justify-between text-xs text-white/60 mb-2">
        <span>مصرف بودجهٔ ماهانه</span>
        <span id="sms-used-percent">${stats && stats.budget > 0 ? smsNum(used) + '٪' : 'بدون سقف'}</span>
      </div>
      <div class="h-2 rounded-full bg-white/10 overflow-hidden">
        <div id="sms-budget-bar" class="h-full ${barColor}" style="width:${stats && stats.budget > 0 ? Math.min(100, used) : 0}%"></div>
      </div>
      <p class="text-[11px] text-white/40 mt-2 leading-5">
        با تعرفهٔ فعلی هر بخش پیامک ${smsNum(settings.pricePerSms || form.pricePerSms)} تومان حساب می‌شود
        (هر ۷۰ کاراکتر فارسی معمولاً یک بخش است).
      </p>
    </div>

    <div class="glass rounded-2xl p-5 mb-5">
      <div class="flex items-center justify-between mb-4 flex-wrap gap-2">
        <h2 class="font-bold">تنظیمات ارسال</h2>
        <label class="flex items-center gap-2 cursor-pointer text-sm">
          <input type="checkbox" id="sms-enabled" class="w-4 h-4" ${form.enabled ? 'checked' : ''}
            onchange="smsToggleEnabled(this.checked)">
          <span>ارسال پیامک روشن باشد</span>
        </label>
      </div>

      <div class="grid md:grid-cols-2 gap-4">
        ${field('سرویس‌دهنده', 'sms-provider', 'برای شروع حالت آزمایشی را نگه دارید؛ هزینه‌ای ندارد.', `
          <select id="sms-provider" class="input-style w-full" onchange="smsSetProvider(this.value)">
            ${Object.keys(SMS_PROVIDER_LABELS).map(id => `
              <option value="${id}" ${activeProvider === id ? 'selected' : ''}>${SMS_PROVIDER_LABELS[id]}</option>
            `).join('')}
          </select>
        `)}

        ${field('کلید API', 'sms-api-key', settings.hasKey
          ? `کلید ذخیره شده است (${escapeHtml(settings.keyPreview)})؛ برای تغییر مقدار جدید را وارد کنید.`
          : 'کلید از سرویس‌دهندهٔ پیامک گرفته می‌شود و رمزنگاری‌شده ذخیره می‌شود.', `
          <input id="sms-api-key" type="password" autocomplete="new-password" dir="ltr"
            class="input-style w-full text-left" placeholder="${settings.hasKey ? 'کلید ذخیره شده — برای تغییر بنویسید' : 'API key'}"
            value="" oninput="smsSetField('apiKey', this.value)">
          ${settings.hasKey ? `
            <label class="flex items-center gap-2 cursor-pointer text-[11px] text-white/60 mt-2">
              <input type="checkbox" id="sms-clear-key" class="w-3.5 h-3.5" ${form.clearKey ? 'checked' : ''}
                onchange="smsClearKeyToggle(this.checked)">
              <span>کلید ذخیره شده حذف شود</span>
            </label>
          ` : ''}
        `)}

        ${field('شمارهٔ خط فرستنده', 'sms-sender', 'همان شماره‌ای که در پنل سرویس‌دهنده ثبت شده است.', `
          <input id="sms-sender" class="input-style w-full text-left" dir="ltr" value="${escapeHtml(form.sender)}"
            placeholder="10004346" oninput="smsSetField('sender', this.value)">
        `)}

        ${activeProvider === 'generic' ? field('آدرس سرویس اختصاصی', 'sms-generic-url', 'فقط https پذیرفته می‌شود؛ پیام به شکل JSON با کلید در هدر ارسال می‌شود.', `
          <input id="sms-generic-url" class="input-style w-full text-left" dir="ltr" value="${escapeHtml(form.genericUrl)}"
            placeholder="https://sms.example.com/send" oninput="smsSetField('genericUrl', this.value)">
        `) : ''}

        ${field('هزینهٔ هر بخش پیامک (تومان)', 'sms-price', 'تعرفهٔ سرویس‌دهنده؛ مبنای محاسبهٔ هزینه و کنترل بودجه.', `
          <input id="sms-price" type="number" min="0" max="1000000" class="input-style w-full text-left" dir="ltr"
            value="${escapeHtml(String(form.pricePerSms))}" oninput="smsSetField('pricePerSms', this.value)">
        `)}

        ${field('سقف بودجهٔ ماهانه (تومان)', 'sms-budget-input', 'با رسیدن به سقف، ارسال به‌طور خودکار متوقف می‌شود. صفر = بدون سقف.', `
          <input id="sms-budget-input" type="number" min="0" class="input-style w-full text-left" dir="ltr"
            value="${escapeHtml(String(form.monthlyBudget))}" oninput="smsSetField('monthlyBudget', this.value)">
        `)}

        ${field('کاراکتر هر بخش پیامک', 'sms-chars', 'معمولاً ۷۰ برای فارسی و ۱۶۰ برای انگلیسی. پیامک بلندتر چند بخش حساب می‌شود.', `
          <input id="sms-chars" type="number" min="1" max="500" class="input-style w-full text-left" dir="ltr"
            value="${escapeHtml(String(form.charsPerSegment))}" oninput="smsSetField('charsPerSegment', this.value)">
        `)}
      </div>

      <div class="mt-6">
        <h3 class="text-sm font-bold mb-1">کدام پیامک‌ها ارسال شوند؟</h3>
        <p class="text-[11px] text-white/45 mb-3 leading-5">هر کلید را خاموش کنید، همان پیامک ارسال نمی‌شود و هزینه‌ای هم ثبت نمی‌گردد.</p>
        <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
          ${events.map(key => `
            <label class="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2.5 cursor-pointer text-sm">
              <span>${escapeHtml(catalog[key] || key)}</span>
              <input type="checkbox" class="sms-event-toggle w-4 h-4" data-event="${escapeHtml(key)}"
                ${form.events && form.events[key] ? 'checked' : ''}
                onchange="smsToggleEvent('${escapeJs(key)}', this.checked)">
            </label>
          `).join('')}
        </div>
      </div>

      <div class="flex items-center gap-3 mt-6 flex-wrap">
        <button type="button" id="sms-save" onclick="smsSave()" class="btn-primary px-5 py-2.5 rounded-xl text-sm font-bold"
          ${state.adminSmsSaving ? 'disabled' : ''}>
          ${state.adminSmsSaving ? 'در حال ذخیره…' : 'ذخیرهٔ تنظیمات'}
        </button>
        <span class="text-[11px] text-white/40">ذخیره شدن تنظیمات در گزارش رویدادهای مدیر ثبت می‌شود.</span>
      </div>
    </div>

    <div class="grid lg:grid-cols-2 gap-4 mb-5">
      <div class="glass rounded-2xl p-5">
        <h2 class="font-bold mb-2">محاسبه‌گر هزینه</h2>
        <p class="text-[11px] text-white/45 mb-3 leading-5">متن پیامک را این‌جا بنویسید تا پیش از ارسال بدانید چند بخش و چند تومان می‌شود.</p>
        <textarea id="sms-preview-text" rows="3" class="input-style w-full resize-none" placeholder="متن نمونه…"
          oninput="smsPreview(this.value)">${escapeHtml(state.smsPreviewText || '')}</textarea>
        <div id="sms-preview-out" class="flex flex-wrap gap-2 mt-3">${smsPreviewHtml()}</div>
      </div>

      <div class="glass rounded-2xl p-5">
        <h2 class="font-bold mb-2">ارسال پیامک آزمایشی</h2>
        <p class="text-[11px] text-white/45 mb-3 leading-5">یک پیام واقعی به شمارهٔ خودتان می‌فرستد تا کلید و خط را بررسی کنید. بودجه رعایت می‌شود.</p>
        <div class="flex gap-2 flex-wrap">
          <input id="sms-test-phone" class="input-style flex-1 min-w-[10rem] text-left" dir="ltr" placeholder="09123456789"
            value="${escapeHtml(state.smsTestPhone || '')}" oninput="state.smsTestPhone = this.value">
          <button type="button" id="sms-test-send" onclick="smsSendTest()" class="btn-ghost px-4 py-2.5 rounded-xl text-sm"
            ${state.adminSmsTesting ? 'disabled' : ''}>
            ${state.adminSmsTesting ? 'در حال ارسال…' : 'ارسال آزمایشی'}
          </button>
        </div>
        ${state.smsTestResult ? `
          <p class="mt-3 text-xs leading-6 ${state.smsTestResult.ok ? 'text-emerald-300' : 'text-rose-300'}">
            ${state.smsTestResult.ok ? '✅' : '⚠️'} ${escapeHtml(state.smsTestResult.text)}
          </p>
        ` : ''}
      </div>
    </div>

    <div class="glass rounded-2xl p-5">
      <div class="flex items-center justify-between mb-3 flex-wrap gap-2">
        <h2 class="font-bold">آخرین تلاش‌های ارسال</h2>
        <span class="text-[11px] text-white/40">حداکثر ۳۰ رکورد · شماره‌ها برای حفظ حریم خصوصی ماسک شده‌اند</span>
      </div>

      ${log.length === 0 ? `
        <p class="text-sm text-white/50 py-6 text-center">هنوز پیامکی ثبت نشده است.</p>
      ` : `
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="text-right text-white/50 text-xs">
                <th class="py-2 px-2 font-medium">زمان</th>
                <th class="py-2 px-2 font-medium">رویداد</th>
                <th class="py-2 px-2 font-medium">گیرنده</th>
                <th class="py-2 px-2 font-medium">وضعیت</th>
                <th class="py-2 px-2 font-medium">بخش</th>
                <th class="py-2 px-2 font-medium">هزینه</th>
              </tr>
            </thead>
            <tbody id="sms-log-body">
              ${log.map(row => {
                const style = SMS_STATUS_STYLE[row.status] || { label: row.status || '—', cls: 'bg-white/10 text-white/60' };
                const reason = row.status !== 'sent' && row.response && SMS_BLOCK_REASONS[row.response]
                  ? ` <span class="text-[10px] text-white/35">(${SMS_BLOCK_REASONS[row.response]})</span>`
                  : '';
                return `
                  <tr class="border-t border-white/5 sms-log-row" data-status="${escapeHtml(row.status || '')}">
                    <td class="py-2.5 px-2 text-white/50 text-xs whitespace-nowrap">${escapeHtml(
                      window.utils && typeof utils.formatDateTime === 'function' ? utils.formatDateTime(row.createdAt) : String(row.createdAt || '')
                    )}</td>
                    <td class="py-2.5 px-2 text-xs">${escapeHtml(row.eventLabel || row.event || '')}</td>
                    <td class="py-2.5 px-2 font-mono text-xs" dir="ltr">${escapeHtml(row.phone || '')}</td>
                    <td class="py-2.5 px-2">
                      <span class="px-2 py-1 rounded-full text-[11px] ${style.cls}">${style.label}${reason}</span>
                    </td>
                    <td class="py-2.5 px-2 text-xs text-white/60">${smsNum(row.segments || 0)}</td>
                    <td class="py-2.5 px-2 text-xs ${row.cost > 0 ? 'text-white/80' : 'text-white/35'}">${smsNum(row.cost || 0)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

// ── Shop settings: identity, contact and legal information ─────────────────
// These are the values the footer, the contact page and the legal pages show.
// Until the owner fills them in, the storefront keeps its built-in placeholders
// and the legal pages keep their "sample content" warning — which is the
// honest state, not a bug to hide.

const SETTINGS_FIELD_LABELS = {
  legal_name: 'نام رسمی فروشگاه/شرکت',
  email: 'ایمیل',
  phone: 'تلفن',
  address: 'نشانی'
};

function adminSettingsForm(settings) {
  const s = settings || {};
  return {
    storeName: s.storeName || '',
    legalName: s.legalName || '',
    nationalId: s.nationalId || '',
    email: s.email || '',
    phone: s.phone || '',
    address: s.address || '',
    workingHours: s.workingHours || '',
    returnWindowDays: safeNumber(s.returnWindowDays, 7),
    instagram: s.instagram || '',
    telegram: s.telegram || '',
    whatsapp: s.whatsapp || '',
    enamadUrl: s.enamadUrl || '',
    samandehiUrl: s.samandehiUrl || ''
  };
}

function settingsEnsureForm() {
  if (!state.adminSettingsForm) {
    state.adminSettingsForm = adminSettingsForm(state.adminSettings);
  }
  return state.adminSettingsForm;
}

function settingsSetField(key, value) {
  settingsEnsureForm()[key] = value;
}

function settingsMissing() {
  const s = state.adminSettings || {};
  return Array.isArray(s.missing) ? s.missing : [];
}

async function loadAdminSettings() {
  if (!window.API || !API.admin || typeof API.admin.settings !== 'function') return;
  state.adminSettingsLoading = true;
  render();
  try {
    const data = await API.admin.settings();
    if (data && data.settings) {
      state.adminSettings = data.settings;
      state.adminSettingsForm = adminSettingsForm(data.settings);
      state._adminSettingsLoaded = true;
    }
  } catch (err) {
    toast(err.message || 'دریافت تنظیمات فروشگاه ناموفق بود', 'error');
  }
  state.adminSettingsLoading = false;
  render();
}

async function settingsSave() {
  if (!window.API || !API.admin || state.adminSettingsSaving) return;
  const form = settingsEnsureForm();

  const days = Number(form.returnWindowDays);
  if (!Number.isFinite(days) || days < 0 || days > 90) return toast('مهلت مرجوعی باید بین ۰ تا ۹۰ روز باشد', 'error');
  if (String(form.email || '').trim() !== '' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(form.email).trim())) {
    return toast('نشانی ایمیل معتبر نیست', 'error');
  }
  if (String(form.nationalId || '').trim() !== '' && !/^\d{10}$/.test(String(form.nationalId).trim())) {
    return toast('شناسهٔ ملی باید دقیقاً ۱۰ رقم باشد', 'error');
  }

  state.adminSettingsSaving = true;
  render();
  try {
    const data = await API.admin.saveSettings({
      store_name: String(form.storeName || ''),
      legal_name: String(form.legalName || ''),
      national_id: String(form.nationalId || ''),
      email: String(form.email || ''),
      phone: String(form.phone || ''),
      address: String(form.address || ''),
      working_hours: String(form.workingHours || ''),
      return_window_days: Math.round(days),
      instagram: String(form.instagram || ''),
      telegram: String(form.telegram || ''),
      whatsapp: String(form.whatsapp || ''),
      enamad_url: String(form.enamadUrl || ''),
      samandehi_url: String(form.samandehiUrl || '')
    });
    if (data && data.settings) {
      state.adminSettings = data.settings;
      state.adminSettingsForm = adminSettingsForm(data.settings);
      state._adminSettingsLoaded = true;
      // The storefront applies these on its next load; mirror them here too so
      // the panel's own footer/legal preview is not stale.
      if (typeof applySiteSettings === 'function') applySiteSettings(data.settings);
    }
    toast('تنظیمات فروشگاه ذخیره شد');
  } catch (err) {
    toast(err.message || 'ذخیرهٔ تنظیمات فروشگاه ناموفق بود', 'error');
  }
  state.adminSettingsSaving = false;
  render();
}

function renderAdminSettingsSafe() {
  if (!state._adminSettingsLoaded) {
    state._adminSettingsLoaded = true;
    loadAdminSettings();
  }

  const form = settingsEnsureForm();
  const loaded = state.adminSettings || {};
  const missing = settingsMissing();
  const complete = missing.length === 0 && state._adminSettingsLoaded;
  const updatedAt = loaded.updatedAt ? String(loaded.updatedAt).slice(0, 10) : '';

  const field = (label, id, hint, control) => `
    <div>
      <label for="${id}" class="block text-xs text-white/70 mb-1">${label}</label>
      ${control}
      ${hint ? `<p class="text-[11px] text-white/45 mt-1 leading-5">${hint}</p>` : ''}
    </div>
  `;

  return `
    <div class="flex items-start justify-between mb-6 flex-wrap gap-3">
      <div>
        <h1 class="text-2xl font-black flex items-center gap-2">⚙️ تنظیمات فروشگاه</h1>
        <p class="text-xs text-white/55 mt-2 leading-6 max-w-2xl">
          نام، تلفن، ایمیل و نشانی همین‌جا تعیین می‌شود و در فوتر، صفحهٔ تماس و صفحه‌های حقوقی سایت نمایش داده می‌شود.
          تا وقتی این اطلاعات کامل نشود، سایت وضعیت «محتوای نمونه» را نشان می‌دهد.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <span class="px-3 py-1.5 rounded-full text-xs font-bold ${complete ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}">
          ${complete ? 'اطلاعات کامل است' : `${smsNum(missing.length)} مورد ناقص`}
        </span>
        <button type="button" onclick="loadAdminSettings()" class="btn-ghost px-4 py-2.5 rounded-xl text-sm">🔄 بروزرسانی</button>
      </div>
    </div>

    ${loaded.needsSetup ? `
      <div class="mb-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 text-sm text-amber-200 leading-6">
        جدول تنظیمات هنوز ساخته نشده است. یک‌بار <span dir="ltr" class="font-mono">install.php</span> را اجرا کنید.
      </div>
    ` : ''}

    ${!complete && !loaded.needsSetup ? `
      <div class="mb-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 text-sm text-amber-200 leading-6">
        برای اینکه سایت «محتوای نمونه» نشان ندهد، این موارد لازم است:
        ${missing.map(key => `<span class="inline-block bg-white/10 rounded-full px-2 py-0.5 mx-1 text-xs">${escapeHtml(SETTINGS_FIELD_LABELS[key] || key)}</span>`).join('')}
      </div>
    ` : ''}
    ${complete ? `
      <div class="mb-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-4 text-sm text-emerald-200 leading-6">
        ✅ اطلاعات حقوقی کامل است. صفحه‌های قوانین، حریم خصوصی، بازگشت کالا و تماس با ما همین اطلاعات را نشان می‌دهند.
        ${updatedAt ? `آخرین ذخیره: <span dir="ltr" class="font-mono">${escapeHtml(updatedAt)}</span>` : ''}
      </div>
    ` : ''}

    <div class="glass rounded-2xl p-5 mb-5" id="settings-identity">
      <h2 class="font-bold mb-4">هویت فروشگاه</h2>
      <div class="grid md:grid-cols-2 gap-4">
        ${field('نام نمایشی فروشگاه', 'set-store-name', 'در هدر، فوتر و عنوان صفحه‌ها استفاده می‌شود.', `
          <input id="set-store-name" class="input-style w-full" value="${escapeHtml(form.storeName)}"
            placeholder="آریا شاپ" oninput="settingsSetField('storeName', this.value)">
        `)}
        ${field('نام رسمی / حقوقی', 'set-legal-name', 'همان نامی که در اینماد و فاکتور می‌آید.', `
          <input id="set-legal-name" class="input-style w-full" value="${escapeHtml(form.legalName)}"
            placeholder="شرکت …" oninput="settingsSetField('legalName', this.value)">
        `)}
        ${field('شناسهٔ ملی / کد اقتصادی', 'set-national-id', '۱۰ رقم، اختیاری.', `
          <input id="set-national-id" class="input-style w-full text-left" dir="ltr" inputmode="numeric" maxlength="10"
            value="${escapeHtml(form.nationalId)}" placeholder="1234567890" oninput="settingsSetField('nationalId', this.value)">
        `)}
        ${field('مهلت بازگشت کالا (روز)', 'set-return-days', 'در صفحهٔ «بازگشت کالا» و قوانین استفاده می‌شود.', `
          <input id="set-return-days" type="number" min="0" max="90" class="input-style w-full text-left" dir="ltr"
            value="${escapeHtml(String(form.returnWindowDays))}" oninput="settingsSetField('returnWindowDays', this.value)">
        `)}
      </div>
    </div>

    <div class="glass rounded-2xl p-5 mb-5" id="settings-contact">
      <h2 class="font-bold mb-4">راه‌های تماس</h2>
      <div class="grid md:grid-cols-2 gap-4">
        ${field('تلفن', 'set-phone', 'می‌توانید چند شماره را با کاما جدا کنید.', `
          <input id="set-phone" class="input-style w-full text-left" dir="ltr" value="${escapeHtml(form.phone)}"
            placeholder="021-12345678، 0912…" oninput="settingsSetField('phone', this.value)">
        `)}
        ${field('ایمیل', 'set-email', '', `
          <input id="set-email" type="email" class="input-style w-full text-left" dir="ltr" value="${escapeHtml(form.email)}"
            placeholder="info@example.com" oninput="settingsSetField('email', this.value)">
        `)}
        ${field('نشانی', 'set-address', 'نشانی دفتر یا انبار، همان‌طور که باید در سایت منتشر شود.', `
          <textarea id="set-address" rows="2" class="input-style w-full resize-none" placeholder="استان، شهر، خیابان، پلاک"
            oninput="settingsSetField('address', this.value)">${escapeHtml(form.address)}</textarea>
        `)}
        ${field('ساعات پاسخگویی', 'set-hours', '', `
          <input id="set-hours" class="input-style w-full" value="${escapeHtml(form.workingHours)}"
            placeholder="شنبه تا پنجشنبه، ۹ تا ۱۸" oninput="settingsSetField('workingHours', this.value)">
        `)}
      </div>
    </div>

    <div class="glass rounded-2xl p-5 mb-5" id="settings-social">
      <h2 class="font-bold mb-4">شبکه‌های اجتماعی و نمادها</h2>
      <p class="text-[11px] text-white/45 mb-4 leading-5">آدرس‌ها باید با http یا https شروع شوند؛ خالی یعنی آیکون آن شبکه در فوتر نمایش داده نشود.</p>
      <div class="grid md:grid-cols-2 gap-4">
        ${field('اینستاگرام', 'set-instagram', '', `
          <input id="set-instagram" class="input-style w-full text-left" dir="ltr" value="${escapeHtml(form.instagram)}"
            placeholder="https://instagram.com/…" oninput="settingsSetField('instagram', this.value)">
        `)}
        ${field('تلگرام', 'set-telegram', '', `
          <input id="set-telegram" class="input-style w-full text-left" dir="ltr" value="${escapeHtml(form.telegram)}"
            placeholder="https://t.me/…" oninput="settingsSetField('telegram', this.value)">
        `)}
        ${field('واتس‌اپ', 'set-whatsapp', '', `
          <input id="set-whatsapp" class="input-style w-full text-left" dir="ltr" value="${escapeHtml(form.whatsapp)}"
            placeholder="https://wa.me/…" oninput="settingsSetField('whatsapp', this.value)">
        `)}
        ${field('لینک اینماد', 'set-enamad', 'پس از دریافت نماد، آدرس صفحهٔ اعتماد را بگذارید.', `
          <input id="set-enamad" class="input-style w-full text-left" dir="ltr" value="${escapeHtml(form.enamadUrl)}"
            placeholder="https://trustseal.enamad.ir/…" oninput="settingsSetField('enamadUrl', this.value)">
        `)}
        ${field('لینک ساماندهی', 'set-samandehi', '', `
          <input id="set-samandehi" class="input-style w-full text-left" dir="ltr" value="${escapeHtml(form.samandehiUrl)}"
            placeholder="https://samandehi.ir/…" oninput="settingsSetField('samandehiUrl', this.value)">
        `)}
      </div>
    </div>

    <div class="flex items-center gap-3 flex-wrap">
      <button type="button" id="settings-save" onclick="settingsSave()" class="btn-primary px-5 py-2.5 rounded-xl text-sm font-bold"
        ${state.adminSettingsSaving ? 'disabled' : ''}>
        ${state.adminSettingsSaving ? 'در حال ذخیره…' : 'ذخیرهٔ تنظیمات'}
      </button>
      <button type="button" onclick="window.open('index.html', '_blank')" class="btn-ghost px-4 py-2.5 rounded-xl text-sm">
        👁 دیدن سایت با این اطلاعات
      </button>
      <span class="text-[11px] text-white/40">تغییرات بعد از باز شدن دوبارهٔ سایت اعمال می‌شود.</span>
    </div>
  `;
}


// ── E-mail panel: SMTP account, per-event switches and delivery log ────────
// The SMS tab is about money; this one is about deliverability. The shop's own
// SMTP account lives here instead of in a config file, so the owner can fix a
// broken mailbox without touching the server. The backend (includes/mailer.php)
// is authoritative; this tab mirrors it.

const EMAIL_TRANSPORT_LABELS = {
  outbox: 'آزمایشی (ذخیره در outbox، بدون ارسال)',
  smtp: 'SMTP (سرور ایمیل اختصاصی)',
  mail: 'تابع mail() هاست'
};

const EMAIL_STATUS_STYLE = {
  sent: { label: 'ارسال شد', cls: 'bg-emerald-500/15 text-emerald-300' },
  failed: { label: 'ناموفق', cls: 'bg-rose-500/15 text-rose-300' },
  blocked: { label: 'مسدود شد', cls: 'bg-amber-500/15 text-amber-300' },
  queued: { label: 'در صف', cls: 'bg-sky-500/15 text-sky-300' }
};

const EMAIL_BLOCK_REASONS = {
  event_disabled: 'رویداد خاموش است',
  disabled: 'ارسال خاموش است',
  invalid_recipient: 'نشانی نامعتبر',
  outbox: 'حالت آزمایشی'
};

function emailStats() {
  return (state.adminEmail && state.adminEmail.stats) || null;
}

function emailFailureCount() {
  const stats = emailStats();
  return stats && stats.counts ? safeNumber(stats.counts.failed, 0) : 0;
}

function emailFormFromSettings(settings) {
  const s = settings || {};
  return {
    enabled: !!s.enabled,
    transport: s.transport || 'outbox',
    host: s.host || '',
    port: safeNumber(s.port, 587),
    encryption: s.encryption || 'tls',
    username: s.username || '',
    password: '',
    clearPassword: false,
    fromAddress: s.fromAddress || '',
    fromName: s.fromName || '',
    events: Object.assign({}, s.events || {})
  };
}

function emailEnsureForm() {
  if (!state.emailForm) {
    state.emailForm = emailFormFromSettings(state.adminEmail && state.adminEmail.settings);
  }
  return state.emailForm;
}

function emailSetField(key, value) {
  emailEnsureForm()[key] = value;
}

function emailSetTransport(value) {
  emailEnsureForm().transport = value;
  render();
}

function emailSetEncryption(value) {
  emailEnsureForm().encryption = value;
  render();
}

function emailToggleEnabled(checked) {
  emailEnsureForm().enabled = !!checked;
  render();
}

function emailClearPasswordToggle(checked) {
  emailEnsureForm().clearPassword = !!checked;
  render();
}

function emailToggleEvent(key, checked) {
  const form = emailEnsureForm();
  form.events = form.events || {};
  form.events[key] = !!checked;
}

async function loadAdminEmail() {
  if (!window.API || !API.admin || typeof API.admin.email !== 'function') return;
  state.adminEmailLoading = true;
  render();
  try {
    const data = await API.admin.email();
    if (data) {
      state.adminEmail = {
        settings: data.settings || null,
        stats: data.stats || null,
        log: Array.isArray(data.log) ? data.log : []
      };
      state.emailForm = emailFormFromSettings(data.settings);
      state._adminEmailLoaded = true;
    }
  } catch (err) {
    toast(err.message || 'دریافت تنظیمات ایمیل ناموفق بود', 'error');
  }
  state.adminEmailLoading = false;
  render();
}

async function emailRefreshStats() {
  if (!window.API || !API.admin || typeof API.admin.email !== 'function') return;
  try {
    const data = await API.admin.email();
    if (data) {
      state.adminEmail = {
        settings: data.settings || (state.adminEmail && state.adminEmail.settings) || null,
        stats: data.stats || null,
        log: Array.isArray(data.log) ? data.log : []
      };
      state._adminEmailLoaded = true;
    }
  } catch (err) {
    /* the caller already reports a message */
  }
}

async function emailSave() {
  if (!window.API || !API.admin || state.adminEmailSaving) return;
  const form = emailEnsureForm();

  const port = Number(form.port);
  if (!Number.isFinite(port) || port < 1 || port > 65535) return toast('پورت را بین ۱ تا ۶۵۵۳۵ وارد کنید', 'error');
  if (form.transport === 'smtp' && !String(form.host || '').trim()) return toast('آدرس سرور SMTP را وارد کنید', 'error');
  if (form.transport !== 'outbox' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(form.fromAddress || '').trim())) {
    return toast('نشانی ایمیل فرستنده معتبر نیست', 'error');
  }

  state.adminEmailSaving = true;
  render();
  try {
    const data = await API.admin.saveEmail({
      enabled: !!form.enabled,
      transport: form.transport,
      host: String(form.host || ''),
      port: Math.round(port),
      encryption: form.encryption,
      username: String(form.username || ''),
      password: String(form.password || ''),
      clear_password: !!form.clearPassword,
      from_address: String(form.fromAddress || ''),
      from_name: String(form.fromName || ''),
      events: Object.assign({}, form.events)
    });
    state.adminEmail = {
      settings: data.settings || null,
      stats: data.stats || (state.adminEmail && state.adminEmail.stats) || null,
      log: (state.adminEmail && state.adminEmail.log) || []
    };
    state.emailForm = emailFormFromSettings(data.settings);
    state._adminEmailLoaded = true;
    toast('تنظیمات ایمیل ذخیره شد');
    await emailRefreshStats();
  } catch (err) {
    toast(err.message || 'ذخیرهٔ تنظیمات ایمیل ناموفق بود', 'error');
  }
  state.adminEmailSaving = false;
  render();
}

async function emailSendTest() {
  if (!window.API || !API.admin || state.adminEmailTesting) return;
  const to = String(state.emailTestTo || '').trim();

  state.adminEmailTesting = true;
  state.emailTestResult = null;
  render();
  try {
    const data = await API.admin.testEmail({ to: to });
    const result = (data && data.result) || {};
    state.emailTestResult = {
      ok: !!result.ok,
      status: result.status || '',
      text: result.ok ? 'ایمیل آزمایشی ارسال شد.' : result.message || 'ارسال آزمایشی ناموفق بود.'
    };
    await emailRefreshStats();
  } catch (err) {
    state.emailTestResult = { ok: false, status: 'failed', text: err.message || 'ارسال آزمایشی ناموفق بود' };
  }
  state.adminEmailTesting = false;
  render();
}

function renderAdminEmailSafe() {
  if (!state._adminEmailLoaded) {
    state._adminEmailLoaded = true;
    loadAdminEmail();
  }

  const form = emailEnsureForm();
  const settings = (state.adminEmail && state.adminEmail.settings) || {};
  const stats = emailStats();
  const log = (state.adminEmail && Array.isArray(state.adminEmail.log)) ? state.adminEmail.log : [];
  const catalog = settings.eventsCatalog || {};
  const events = Object.keys(catalog).length ? Object.keys(catalog) : Object.keys(form.events || {});
  const transport = form.transport || 'outbox';
  const isLive = !!settings.enabled && transport !== 'outbox';
  const counts = (stats && stats.counts) || {};
  const failures = safeNumber(counts.failed, 0);

  const field = (label, id, hint, control) => `
    <div>
      <label for="${id}" class="block text-xs text-white/70 mb-1">${label}</label>
      ${control}
      ${hint ? `<p class="text-[11px] text-white/45 mt-1 leading-5">${hint}</p>` : ''}
    </div>
  `;

  return `
    <div class="flex items-start justify-between mb-6 flex-wrap gap-3">
      <div>
        <h1 class="text-2xl font-black flex items-center gap-2">✉️ پنل ایمیل</h1>
        <p class="text-xs text-white/55 mt-2 leading-6 max-w-2xl">
          حساب SMTP فروشگاه این‌جا تنظیم می‌شود: کدام ایمیل‌ها بروند، با چه سروری و از طرف چه نشانی.
          اگر چیزی اشتباه باشد، در جدول پایین همان لحظه دیده می‌شود؛ لازم نیست به فایل تنظیمات سرور دست بزنید.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <span id="email-status-pill"
          class="px-3 py-1.5 rounded-full text-xs font-bold ${
            isLive
              ? 'bg-emerald-500/15 text-emerald-300'
              : settings.enabled
                ? 'bg-sky-500/15 text-sky-300'
                : 'bg-white/10 text-white/60'
          }">
          ${isLive ? 'فعال — ارسال واقعی' : settings.enabled ? 'فعال — حالت آزمایشی' : 'خاموش'}
        </span>
        <button type="button" onclick="loadAdminEmail()" class="btn-ghost px-4 py-2.5 rounded-xl text-sm">🔄 بروزرسانی</button>
      </div>
    </div>

    ${settings.needsSetup ? `
      <div class="mb-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 text-sm text-amber-200 leading-6">
        جدول‌های ایمیل هنوز در دیتابیس ساخته نشده‌اند. یک‌بار <span dir="ltr" class="font-mono">install.php</span>
        را اجرا کنید تا تنظیمات ذخیره شوند؛ تا آن موقع حالت آزمایشی فعال است.
      </div>
    ` : ''}
    ${transport === 'outbox' ? `
      <div class="mb-4 rounded-2xl bg-sky-500/10 border border-sky-500/25 p-4 text-sm text-sky-200 leading-6">
        حالت آزمایشی: ایمیل‌ها فقط در پوشهٔ <span dir="ltr" class="font-mono">outbox</span> ذخیره می‌شوند و
        به هیچ صندوقی نمی‌رسند. برای ارسال واقعی SMTP را انتخاب و تنظیم کنید.
      </div>
    ` : ''}
    ${!settings.enabled ? `
      <div class="mb-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 text-sm text-amber-200 leading-6">
        ارسال ایمیل خاموش است: لینک بازیابی رمز و اطلاع‌رسانی سفارش‌ها جایی نمی‌رود.
      </div>
    ` : ''}
    ${failures > 0 ? `
      <div class="mb-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 p-4 text-sm text-rose-200 leading-6">
        ⚠️ ${smsNum(failures)} ایمیل ناموفق در این ماه ثبت شده است. آخرین دلیل را در جدول پایین ببینید؛
        معمولاً رمز عبور، پورت یا گواهی SSL سرور است.
      </div>
    ` : ''}

    <div class="grid sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-5">
      <div class="glass rounded-2xl p-4">
        <p class="text-xs text-white/55 mb-1">ارسال‌شدهٔ این ماه</p>
        <p id="email-sent" class="text-xl font-black text-emerald-300">${smsNum(counts.sent || 0)}</p>
      </div>
      <div class="glass rounded-2xl p-4">
        <p class="text-xs text-white/55 mb-1">ناموفق</p>
        <p id="email-failed" class="text-xl font-black ${failures > 0 ? 'text-rose-300' : 'text-white/70'}">${smsNum(failures)}</p>
      </div>
      <div class="glass rounded-2xl p-4">
        <p class="text-xs text-white/55 mb-1">مسدود</p>
        <p class="text-xl font-black text-amber-300">${smsNum(counts.blocked || 0)}</p>
      </div>
      <div class="glass rounded-2xl p-4">
        <p class="text-xs text-white/55 mb-1">روش ارسال</p>
        <p id="email-transport" class="text-sm font-bold mt-1">${EMAIL_TRANSPORT_LABELS[transport] || transport}</p>
      </div>
    </div>

    <div class="glass rounded-2xl p-5 mb-5">
      <div class="flex items-center justify-between mb-4 flex-wrap gap-2">
        <h2 class="font-bold">تنظیمات SMTP</h2>
        <label class="flex items-center gap-2 cursor-pointer text-sm">
          <input type="checkbox" id="email-enabled" class="w-4 h-4" ${form.enabled ? 'checked' : ''}
            onchange="emailToggleEnabled(this.checked)">
          <span>ارسال ایمیل روشن باشد</span>
        </label>
      </div>

      <div class="grid md:grid-cols-2 gap-4">
        ${field('روش ارسال', 'email-transport-select', 'برای شروع حالت آزمایشی را نگه دارید.', `
          <select id="email-transport-select" class="input-style w-full" onchange="emailSetTransport(this.value)">
            ${Object.keys(EMAIL_TRANSPORT_LABELS).map(id => `
              <option value="${id}" ${transport === id ? 'selected' : ''}>${EMAIL_TRANSPORT_LABELS[id]}</option>
            `).join('')}
          </select>
        `)}

        ${transport === 'smtp' ? field('سرور SMTP', 'email-host', 'مثلاً smtp.gmail.com یا mail.yourdomain.com', `
          <input id="email-host" class="input-style w-full text-left" dir="ltr" value="${escapeHtml(form.host)}"
            placeholder="smtp.example.com" oninput="emailSetField('host', this.value)">
        `) : ''}

        ${transport === 'smtp' ? field('پورت', 'email-port', '۵۸۷ برای STARTTLS، ۴۶۵ برای SSL، ۲۵ برای بدون رمز.', `
          <input id="email-port" type="number" min="1" max="65535" class="input-style w-full text-left" dir="ltr"
            value="${escapeHtml(String(form.port))}" oninput="emailSetField('port', this.value)">
        `) : ''}

        ${transport === 'smtp' ? field('اتصال امن', 'email-encryption', '', `
          <select id="email-encryption" class="input-style w-full" onchange="emailSetEncryption(this.value)">
            <option value="tls" ${form.encryption === 'tls' ? 'selected' : ''}>STARTTLS (پیشنهادی)</option>
            <option value="ssl" ${form.encryption === 'ssl' ? 'selected' : ''}>SSL / TLS مستقیم</option>
            <option value="none" ${form.encryption === 'none' ? 'selected' : ''}>بدون رمزنگاری (فقط شبکهٔ داخلی)</option>
          </select>
        `) : ''}

        ${transport === 'smtp' ? field('نام کاربری', 'email-username', 'اگر سرور بدون احراز هویت کار می‌کند خالی بگذارید.', `
          <input id="email-username" class="input-style w-full text-left" dir="ltr" value="${escapeHtml(form.username)}"
            placeholder="shop@example.com" oninput="emailSetField('username', this.value)">
        `) : ''}

        ${transport === 'smtp' ? field('رمز عبور', 'email-password', settings.hasPassword
          ? `رمز ذخیره شده است (${escapeHtml(settings.passwordPreview)})؛ برای تغییر مقدار جدید را وارد کنید.`
          : 'رمز ایمیل رمزنگاری‌شده ذخیره می‌شود و هرگز به مرورگر برنمی‌گردد.', `
          <input id="email-password" type="password" autocomplete="new-password" dir="ltr"
            class="input-style w-full text-left" placeholder="${settings.hasPassword ? 'رمز ذخیره شده — برای تغییر بنویسید' : 'password'}"
            value="" oninput="emailSetField('password', this.value)">
          ${settings.hasPassword ? `
            <label class="flex items-center gap-2 cursor-pointer text-[11px] text-white/60 mt-2">
              <input type="checkbox" id="email-clear-password" class="w-3.5 h-3.5" ${form.clearPassword ? 'checked' : ''}
                onchange="emailClearPasswordToggle(this.checked)">
              <span>رمز ذخیره شده حذف شود</span>
            </label>
          ` : ''}
        `) : ''}

        ${field('نشانی فرستنده', 'email-from', 'همان نشانی‌ای که مشتری در صندوق پستی می‌بیند.', `
          <input id="email-from" class="input-style w-full text-left" dir="ltr" value="${escapeHtml(form.fromAddress)}"
            placeholder="no-reply@example.com" oninput="emailSetField('fromAddress', this.value)">
        `)}

        ${field('نام فرستنده', 'email-from-name', '', `
          <input id="email-from-name" class="input-style w-full" value="${escapeHtml(form.fromName)}"
            placeholder="آریا شاپ" oninput="emailSetField('fromName', this.value)">
        `)}
      </div>

      <div class="mt-6">
        <h3 class="text-sm font-bold mb-1">کدام ایمیل‌ها ارسال شوند؟</h3>
        <p class="text-[11px] text-white/45 mb-3 leading-5">هر کلید را خاموش کنید، همان ایمیل ارسال نمی‌شود و در جدول با وضعیت «مسدود» ثبت می‌گردد.</p>
        <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
          ${events.map(key => `
            <label class="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2.5 cursor-pointer text-sm">
              <span>${escapeHtml(catalog[key] || key)}</span>
              <input type="checkbox" class="email-event-toggle w-4 h-4" data-event="${escapeHtml(key)}"
                ${form.events && form.events[key] ? 'checked' : ''}
                onchange="emailToggleEvent('${escapeJs(key)}', this.checked)">
            </label>
          `).join('')}
        </div>
      </div>

      <div class="flex items-center gap-3 mt-6 flex-wrap">
        <button type="button" id="email-save" onclick="emailSave()" class="btn-primary px-5 py-2.5 rounded-xl text-sm font-bold"
          ${state.adminEmailSaving ? 'disabled' : ''}>
          ${state.adminEmailSaving ? 'در حال ذخیره…' : 'ذخیرهٔ تنظیمات'}
        </button>
        <span class="text-[11px] text-white/40">ذخیره شدن تنظیمات در گزارش رویدادهای مدیر ثبت می‌شود.</span>
      </div>
    </div>

    <div class="glass rounded-2xl p-5 mb-5">
      <h2 class="font-bold mb-2">ارسال ایمیل آزمایشی</h2>
      <p class="text-[11px] text-white/45 mb-3 leading-5">
        یک ایمیل واقعی می‌فرستد تا سرور، رمز و گواهی بررسی شوند. خالی بگذارید تا به ایمیل خودتان برود.
      </p>
      <div class="flex gap-2 flex-wrap">
        <input id="email-test-to" class="input-style flex-1 min-w-[12rem] text-left" dir="ltr" placeholder="you@example.com"
          value="${escapeHtml(state.emailTestTo || '')}" oninput="state.emailTestTo = this.value">
        <button type="button" id="email-test-send" onclick="emailSendTest()" class="btn-ghost px-4 py-2.5 rounded-xl text-sm"
          ${state.adminEmailTesting ? 'disabled' : ''}>
          ${state.adminEmailTesting ? 'در حال ارسال…' : 'ارسال آزمایشی'}
        </button>
      </div>
      ${state.emailTestResult ? `
        <p class="mt-3 text-xs leading-6 ${state.emailTestResult.ok ? 'text-emerald-300' : 'text-rose-300'}">
          ${state.emailTestResult.ok ? '✅' : '⚠️'} ${escapeHtml(state.emailTestResult.text)}
        </p>
      ` : ''}
    </div>

    <div class="glass rounded-2xl p-5">
      <div class="flex items-center justify-between mb-3 flex-wrap gap-2">
        <h2 class="font-bold">آخرین تلاش‌های ارسال</h2>
        <span class="text-[11px] text-white/40">حداکثر ۳۰ رکورد · نشانی‌ها ماسک شده‌اند</span>
      </div>

      ${log.length === 0 ? `
        <p class="text-sm text-white/50 py-6 text-center">هنوز ایمیلی ثبت نشده است.</p>
      ` : `
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="text-right text-white/50 text-xs">
                <th class="py-2 px-2 font-medium">زمان</th>
                <th class="py-2 px-2 font-medium">رویداد</th>
                <th class="py-2 px-2 font-medium">گیرنده</th>
                <th class="py-2 px-2 font-medium">روش</th>
                <th class="py-2 px-2 font-medium">وضعیت</th>
              </tr>
            </thead>
            <tbody id="email-log-body">
              ${log.map(row => {
                const style = EMAIL_STATUS_STYLE[row.status] || { label: row.status || '—', cls: 'bg-white/10 text-white/60' };
                const reason = row.status !== 'sent' && row.response && EMAIL_BLOCK_REASONS[row.response]
                  ? ` <span class="text-[10px] text-white/35">(${EMAIL_BLOCK_REASONS[row.response]})</span>`
                  : '';
                return `
                  <tr class="border-t border-white/5 email-log-row" data-status="${escapeHtml(row.status || '')}">
                    <td class="py-2.5 px-2 text-white/50 text-xs whitespace-nowrap">${escapeHtml(
                      window.utils && typeof utils.formatDateTime === 'function' ? utils.formatDateTime(row.createdAt) : String(row.createdAt || '')
                    )}</td>
                    <td class="py-2.5 px-2 text-xs">${escapeHtml(row.eventLabel || row.event || '')}</td>
                    <td class="py-2.5 px-2 font-mono text-xs" dir="ltr">${escapeHtml(row.recipient || '')}</td>
                    <td class="py-2.5 px-2 text-xs text-white/55">${escapeHtml(EMAIL_TRANSPORT_LABELS[row.transport] || row.transport || '')}</td>
                    <td class="py-2.5 px-2">
                      <span class="px-2 py-1 rounded-full text-[11px] ${style.cls}">${style.label}${reason}</span>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

function renderAdminSupportSafe() {
  if (!state._adminTicketsLoaded) {
    state._adminTicketsLoaded = true;
    loadAdminTickets();
  }

  const allTickets = Array.isArray(state.tickets) ? state.tickets : [];

  let filtered = allTickets;
  if (state.supportFilter.status) {
    filtered = filtered.filter(t => t.status === state.supportFilter.status);
  }
  if (state.supportFilter.priority) {
    filtered = filtered.filter(t => (t.priority || 'normal') === state.supportFilter.priority);
  }
  if (state.supportFilter.view === 'urgent') {
    filtered = filtered.filter(t => (t.priority || 'normal') === 'urgent');
  }

  filtered = [...filtered].sort((a, b) => {
    const pa = a.priority === 'urgent' ? 1 : 0;
    const pb = b.priority === 'urgent' ? 1 : 0;
    if (pa !== pb) return pb - pa;
    return new Date(b.created_at || 0) - new Date(a.created_at || 0);
  });

  if (!state.adminSupportSelectedTicketId && filtered.length > 0) {
    state.adminSupportSelectedTicketId = filtered[0].id;
  }
  const activeTicket = filtered.find(t => t.id === state.adminSupportSelectedTicketId) || filtered[0] || null;
  const activeMessages = activeTicket ? getTicketMessages(activeTicket) : [];

  const statusButtons = [
    { value: '', label: 'همه' },
    { value: 'open', label: 'باز' },
    { value: 'closed', label: 'بسته' }
  ];

  const priorityButtons = [
    { value: '', label: 'همه' },
    { value: 'urgent', label: 'فوری' },
    { value: 'normal', label: 'عادی' }
  ];

  return `
    <div class="animate-fade">
      <h1 class="text-2xl lg:text-3xl font-black mb-4">پشتیبانی و تیکت‌ها 💬</h1>

      <div class="glass rounded-2xl p-4 mb-4 flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div class="flex flex-wrap gap-2">
          <span class="text-xs text-white/60">وضعیت:</span>
          ${statusButtons
            .map(
              b => `
            <button
              type="button"
              class="px-3 py-1.5 rounded-xl text-xs font-medium ${
                state.supportFilter.status === b.value ? 'bg-violet-500 text-white' : 'glass hover:bg-white/10'
              }"
              onclick="state.supportFilter.status='${b.value}'; render()"
            >
              ${b.label}
            </button>
          `
            )
            .join('')}
        </div>

        <div class="flex flex-wrap gap-2">
          <span class="text-xs text-white/60">اولویت:</span>
          ${priorityButtons
            .map(
              b => `
            <button
              type="button"
              class="px-3 py-1.5 rounded-xl text-xs font-medium ${
                state.supportFilter.priority === b.value ? 'bg-amber-500 text-white' : 'glass hover:bg-white/10'
              }"
              onclick="state.supportFilter.priority='${b.value}'; render()"
            >
              ${b.label}
            </button>
          `
            )
            .join('')}
        </div>
      </div>

      <div class="grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4">
        <!-- Tickets list -->
        <aside class="glass rounded-2xl p-3 max-h-[70vh] overflow-y-auto">
          ${
            filtered.length === 0
              ? `<div class="text-sm text-white/60 p-4 text-center">تیکتی یافت نشد.</div>`
              : filtered
                  .map(t => {
                    const isActive = activeTicket && activeTicket.id === t.id;
                    const isUrgent = (t.priority || 'normal') === 'urgent';
                    const statusLabel =
                      t.status === 'closed' ? 'بسته' : 'باز';
                    return `
                      <button
                        type="button"
                        class="w-full text-right mb-2 px-3 py-2 rounded-xl text-xs ${
                          isActive ? 'bg-white/10' : 'glass hover:bg-white/10'
                        }"
                        onclick="state.adminSupportSelectedTicketId='${t.id}'; render()"
                      >
                        <div class="flex items-center justify-between mb-1">
                          <span class="font-semibold line-clamp-1">${escapeHtml(t.subject || 'بدون عنوان')}</span>
                          ${
                            isUrgent
                              ? `<span class="px-1.5 py-0.5 rounded-full bg-rose-500/30 text-rose-100 text-[10px]">فوری</span>`
                              : ''
                          }
                        </div>
                        <div class="flex items-center justify-between text-[10px] text-white/60">
                          <span>${escapeHtml(t.user_name || t.userName || 'کاربر')}</span>
                          <span>${utils.formatDateTime(t.created_at || t.createdAt || '')}</span>
                          <span>${statusLabel}</span>
                        </div>
                      </button>
                    `;
                  })
                  .join('')
          }
        </aside>

        <!-- Active ticket / chat -->
        <section class="glass rounded-2xl p-4 flex flex-col max-h-[70vh]">
          ${
            !activeTicket
              ? `<div class="flex-1 flex items-center justify-center text-sm text-white/60">
                  تیکتی برای نمایش انتخاب نشده است.
                </div>`
              : `
            <div class="border-b border-white/10 pb-3 mb-3 flex items-center justify-between">
              <div>
                <h2 class="text-sm font-bold mb-1 line-clamp-1">${escapeHtml(activeTicket.subject || 'بدون عنوان')}</h2>
                <p class="text-[11px] text-white/60">
                  ${escapeHtml(activeTicket.user_name || activeTicket.userName || 'کاربر')} •
                  ${utils.formatDateTime(activeTicket.created_at || activeTicket.createdAt || '')}
                </p>
              </div>
              <div class="flex items-center gap-2 text-[11px]">
                <span class="px-2 py-1 rounded-lg bg-white/5 text-white/70">
                  ${
                    activeTicket.status === 'closed'
                      ? 'بسته'
                      : 'باز'
                  }
                </span>
                ${
                  activeTicket.status !== 'closed'
                    ? `<button
                        type="button"
                        class="px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                        onclick="closeTicket(state.tickets.find(t => t.id === '${activeTicket.id}'))"
                      >
                        بستن تیکت
                      </button>`
                    : ''
                }
              </div>
            </div>

            <div class="flex-1 overflow-y-auto space-y-2 mb-3">
              ${
                activeMessages.length === 0
                  ? `<div class="text-xs text-white/60 text-center py-4">پیامی ثبت نشده است.</div>`
                  : activeMessages
                      .map(m => {
                        const isAdmin = (m.from || 'user') === 'admin';
                        return `
                          <div class="flex ${isAdmin ? 'justify-start' : 'justify-end'}">
                            <div class="max-w-[80%] rounded-2xl px-3 py-2 text-xs ${
                              isAdmin ? 'bg-white/10 text-white' : 'bg-violet-500 text-white'
                            }">
                              <div class="mb-1 text-[10px] opacity-70">
                                ${isAdmin ? 'پشتیبانی' : escapeHtml(activeTicket.user_name || activeTicket.userName || 'کاربر')}
                                • ${utils.formatDateTime(m.at || '')}
                              </div>
                              <div class="whitespace-pre-line">${escapeHtml(m.text)}</div>
                            </div>
                          </div>
                        `;
                      })
                      .join('')
              }
            </div>

            <div class="border-t border-white/10 pt-3 mt-auto space-y-2">
              <div class="flex flex-wrap gap-2 mb-1">
                ${
                  (Array.isArray(state.supportQuickReplies) ? state.supportQuickReplies : [])
                    .map(
                      q => `
                    <button
                      type="button"
                      class="px-2 py-1 rounded-xl text-[11px] glass hover:bg-white/10"
                      onclick="addTicketMessage(state.tickets.find(t => t.id === '${activeTicket.id}'), { from: 'admin', text: '${(q.text || '').replace(/'/g, "\\'")}' })"
                    >
                      ${q.label}
                    </button>
                  `
                    )
                    .join('')
                }
              </div>

              <form
                class="flex items-center gap-2"
                onsubmit="
                  event.preventDefault();
                  const input = this.querySelector('textarea');
                  const val = input.value;
                  addTicketMessage(state.tickets.find(t => t.id === '${activeTicket.id}'), { from: 'admin', text: val }).then(ok => { if(ok) input.value=''; });
                "
              >
                <textarea
                  class="flex-1 input-style resize-none text-xs"
                  rows="2"
                  placeholder="پاسخ خود را بنویسید..."
                ></textarea>
                <button
                  type="submit"
                  class="px-3 py-2 rounded-xl bg-violet-500 text-white text-xs font-semibold hover:bg-violet-600"
                >
                  ارسال
                </button>
              </form>
            </div>
          `
          }
        </section>
      </div>

      <div class="mt-4">
        ${renderAdminSupportQuickReplies()}
      </div>
    </div>
  `;
}

// ═══════════════════════════════════════════════════════════════
// ADMIN PRODUCTS - ULTIMATE EDITOR v10.3
// ویژگی‌ها: Fixed Delete Button (با الهام از admin panel.js)
// ═══════════════════════════════════════════════════════════════

// ========== CONSTANTS & CONFIG ==========
const AUTO_SAVE_DELAY = 300000; // 5 دقیقه
const MAX_HISTORY = 50;

// ========== GLOBAL EDITOR STATE ==========
window.__articleEditor = window.__articleEditor || {
  history: [],
  historyIndex: -1,
  autoSaveTimer: null,
  lastSavedContent: '',
  isDirty: false,
  selectedImage: null,
  previewMode: false,
  activeTool: null,
  seo: {
    title: '',
    description: '',
    keywords: '',
    slug: '',
    canonical: '',
    robots: 'index,follow',
    og_title: '',
    og_description: '',
    og_slug: '',
    twitter_title: '',
    twitter_description: '',
    redirect_old_url: '',
    schema_json: ''
  }
};

// ========== UTILITIES ==========
function safeNumber(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function escapeHtml(str) {
  if (str == null) return '';
  return String(str).replace(/[&<>"']/g, (s) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[s]));
}

function escapeJs(str) {
  return (str || '').replace(/'/g, "\\'").replace(/\n/g, '\\n');
}

// ========== HISTORY MANAGEMENT ==========
function saveToHistory(editor) {
  if (!editor) return;

  const content = editor.innerHTML;
  const editorState = window.__articleEditor;

  if (editorState.history[editorState.historyIndex] === content) return;

  if (editorState.historyIndex < editorState.history.length - 1) {
    editorState.history = editorState.history.slice(0, editorState.historyIndex + 1);
  }

  editorState.history.push(content);
  editorState.historyIndex++;

  if (editorState.history.length > MAX_HISTORY) {
    editorState.history.shift();
    editorState.historyIndex--;
  }

  editorState.isDirty = true;
  updateDirtyState(true);
}

function undo() {
  const editor = document.getElementById('article-editor-content');
  const editorState = window.__articleEditor;
  if (!editor || editorState.historyIndex <= 0) return;

  editorState.historyIndex--;
  editor.innerHTML = editorState.history[editorState.historyIndex];
  editorState.isDirty = editor.innerHTML !== editorState.lastSavedContent;
  updateDirtyState(editorState.isDirty);
  updateActiveTool();
}

function redo() {
  const editor = document.getElementById('article-editor-content');
  const editorState = window.__articleEditor;
  if (!editor || editorState.historyIndex >= editorState.history.length - 1) return;

  editorState.historyIndex++;
  editor.innerHTML = editorState.history[editorState.historyIndex];
  editorState.isDirty = editor.innerHTML !== editorState.lastSavedContent;
  updateDirtyState(editorState.isDirty);
  updateActiveTool();
}

function updateDirtyState(isDirty) {
  const indicator = document.getElementById('article-dirty-indicator');
  if (!indicator) return;

  if (isDirty) {
    indicator.innerHTML = '● ویرایش نشده';
    indicator.className = 'text-amber-400 text-xs mr-2';
  } else {
    indicator.innerHTML = '✓ ذخیره شده';
    indicator.className = 'text-emerald-400 text-xs mr-2';
  }
}

// ========== ACTIVE TOOL MANAGEMENT ==========
function updateActiveTool() {
  const editor = document.getElementById('article-editor-content');
  const editorState = window.__articleEditor;
  if (!editor) return;

  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) {
    editorState.activeTool = null;
    updateToolbarButtons();
    return;
  }

  const range = sel.getRangeAt(0);
  let container = range.commonAncestorContainer;
  if (container.nodeType === 3) container = container.parentElement;

  let activeTool = null;
  
  if (document.queryCommandState('bold')) activeTool = 'bold';
  else if (document.queryCommandState('italic')) activeTool = 'italic';
  else if (document.queryCommandState('underline')) activeTool = 'underline';
  
  if (container) {
    if (container.closest('blockquote')) activeTool = 'blockquote';
  }
  
  if (document.queryCommandState('justifyLeft')) activeTool = 'align-left';
  else if (document.queryCommandState('justifyCenter')) activeTool = 'align-center';
  else if (document.queryCommandState('justifyRight')) activeTool = 'align-right';
  else if (document.queryCommandState('justifyFull')) activeTool = 'align-justify';

  editorState.activeTool = activeTool;
  updateToolbarButtons();
}

function updateToolbarButtons() {
  const editorState = window.__articleEditor;
  document.querySelectorAll('.tool-btn').forEach(btn => {
    const cmd = btn.getAttribute('data-cmd');
    if (!cmd) return;
    
    if (editorState.activeTool === cmd) {
      btn.classList.add('active-tool');
    } else {
      btn.classList.remove('active-tool');
    }
  });
}

// ========== AUTO-SAVE ==========
function scheduleAutoSave() {
  const editor = document.getElementById('article-editor-content');
  const editorState = window.__articleEditor;
  if (!editor) return;

  if (editorState.autoSaveTimer) clearTimeout(editorState.autoSaveTimer);

  editorState.autoSaveTimer = setTimeout(() => {
    const content = editor.innerHTML;
    if (content !== editorState.lastSavedContent) {
      state.productDraft.article = content;
      editorState.lastSavedContent = content;
      editorState.isDirty = false;
      updateDirtyState(false);
      toast('✅ مقاله به طور خودکار ذخیره شد', 'success', 2000);
    }
  }, AUTO_SAVE_DELAY);
}

// ========== PREVIEW MODE ==========
function togglePreview() {
  const editorState = window.__articleEditor;
  editorState.previewMode = !editorState.previewMode;
  render();
}

// ========== TEXT SIZE SLIDER ==========
function changeTextSize(direction) {
  const editor = document.getElementById('article-editor-content');
  if (!editor) return;

  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;

  const range = sel.getRangeAt(0);
  let container = range.commonAncestorContainer;
  if (container.nodeType === 3) container = container.parentElement;

  let targetElement = container;
  if (container.nodeType === 1 && container !== editor) {
    targetElement = container;
  } else {
    const span = document.createElement('span');
    range.surroundContents(span);
    targetElement = span;
  }

  const currentSize = parseFloat(window.getComputedStyle(targetElement).fontSize) || 16;
  const newSize = direction === 'increase' ? currentSize + 2 : Math.max(12, currentSize - 2);
  
  targetElement.style.fontSize = newSize + 'px';
  
  saveToHistory(editor);
  updateEditorState();
}

function setTextSize(size) {
  const editor = document.getElementById('article-editor-content');
  if (!editor) return;

  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;

  const range = sel.getRangeAt(0);
  let container = range.commonAncestorContainer;
  if (container.nodeType === 3) container = container.parentElement;

  let targetElement = container;
  if (container.nodeType === 1 && container !== editor) {
    targetElement = container;
  } else {
    const span = document.createElement('span');
    range.surroundContents(span);
    targetElement = span;
  }

  targetElement.style.fontSize = size + 'px';
  
  saveToHistory(editor);
  updateEditorState();
}

// ========== SEPARATOR ==========
function insertSeparator() {
  const html = `<hr class="custom-separator" style="border: none; height: 2px; background: #4f46e5; margin: 20px 0; border-radius: 2px;">`;
  insertHtmlAtCaret(html);
}

// ========== TABLE MODAL ==========
function openTableModal() {
  state.confirmModal = {
    type: 'insertTable',
    title: 'درج جدول',
    icon: '📊',
    message: `
      <div class="space-y-4">
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="table-rows" class="block text-xs text-white/70 mb-1">تعداد سطرها</label>
            <input id="table-rows" type="number" min="1" max="10" value="3" class="input-style w-full">
          </div>
          <div>
            <label for="table-cols" class="block text-xs text-white/70 mb-1">تعداد ستون‌ها</label>
            <input id="table-cols" type="number" min="1" max="8" value="3" class="input-style w-full">
          </div>
        </div>
        <div>
          <label class="flex items-center gap-2 text-sm">
            <input type="checkbox" id="table-header" checked>
            <span>ردیف عنوان داشته باشد</span>
          </label>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="table-width" class="block text-xs text-white/70 mb-1">عرض جدول</label>
            <select id="table-width" class="input-style w-full">
              <option value="100%">۱۰۰٪</option>
              <option value="90%">۹۰٪</option>
              <option value="80%">۸۰٪</option>
              <option value="70%">۷۰٪</option>
              <option value="60%">۶۰٪</option>
              <option value="50%">۵۰٪</option>
              <option value="auto">Auto</option>
            </select>
          </div>
          <div>
            <label for="table-border" class="block text-xs text-white/70 mb-1">حاشیه</label>
            <select id="table-border" class="input-style w-full">
              <option value="1">دارد</option>
              <option value="0">ندارد</option>
            </select>
          </div>
        </div>
      </div>
    `,
    confirmText: 'درج جدول',
    confirmClass: 'btn-primary',
    onConfirm: () => {
      const rows = Math.min(10, Math.max(1, Number(document.getElementById('table-rows')?.value) || 3));
      const cols = Math.min(8, Math.max(1, Number(document.getElementById('table-cols')?.value) || 3));
      const hasHeader = document.getElementById('table-header')?.checked;
      const width = document.getElementById('table-width')?.value || '100%';
      const border = document.getElementById('table-border')?.value === '1';

      insertTable(rows, cols, hasHeader, width, border);
      state.confirmModal = null;
      render();
    }
  };
  render();
}

function insertTable(rows, cols, hasHeader, width, border) {
  const editor = document.getElementById('article-editor-content');
  if (!editor) return;

  let html = `<div class="table-wrapper" style="overflow-x:auto; margin:16px 0;">`;
  html += `<table style="width:${width}; border-collapse:collapse; ${border ? 'border:1px solid rgba(255,255,255,0.2);' : ''}">`;

  for (let r = 0; r < rows; r++) {
    html += '<tr>';
    for (let c = 0; c < cols; c++) {
      const isHeader = hasHeader && r === 0;
      const tag = isHeader ? 'th' : 'td';
      const style = isHeader ? 'background:rgba(255,255,255,0.1); font-weight:bold;' : '';
      html += `<${tag} style="padding:10px; ${border ? 'border:1px solid rgba(255,255,255,0.2);' : ''} ${style}">${isHeader ? `عنوان ${c+1}` : `متن ${c+1}`}</${tag}>`;
    }
    html += '</tr>';
  }

  html += '</table></div><p></p>';

  insertHtmlAtCaret(html);
  
  setTimeout(() => {
    editor.innerHTML = editor.innerHTML;
  }, 10);
  
  saveToHistory(editor);
  scheduleAutoSave();
}

// ========== INSERT HTML AT CARET ==========
function insertHtmlAtCaret(html) {
  const editor = document.getElementById("article-editor-content"); 
  if (!editor) return;
  
  editor.focus();

  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) { 
    editor.insertAdjacentHTML('beforeend', html); 
    saveToHistory(editor);
    return;
  }
  
  const range = sel.getRangeAt(0);
  if (!editor.contains(range.commonAncestorContainer)) { 
    editor.insertAdjacentHTML('beforeend', html); 
    saveToHistory(editor);
    return;
  }
  
  const frag = range.createContextualFragment(html);
  range.deleteContents(); 
  range.insertNode(frag); 
  sel.collapseToEnd();
  
  saveToHistory(editor);
}

// ========== LINK MODAL ==========
function openLinkModal() {
  const sel = window.getSelection();
  const selectedText = sel.toString();

  if (!selectedText || selectedText.trim().length === 0) {
    toast('ابتدا متن مورد نظر برای لینک را انتخاب کنید', 'warning');
    return;
  }

  // ذخیره موقعیت فعلی
  const range = sel.getRangeAt(0);
  const savedRange = range.cloneRange();

  state.confirmModal = {
    type: 'insertLink',
    title: 'درج لینک',
    icon: '🔗',
    message: `
      <div class="space-y-4">
        <div class="glass rounded-xl p-3 mb-2">
          <p class="text-xs text-white/60 mb-1">متن انتخاب شده:</p>
          <p class="text-sm text-white bg-white/5 p-2 rounded-lg">${escapeHtml(selectedText)}</p>
        </div>
        <div>
          <label for="link-url" class="block text-xs text-white/70 mb-1">آدرس لینک *</label>
          <input id="link-url" class="input-style w-full" placeholder="https://example.com" dir="ltr" value="https://">
        </div>
        <div>
          <label for="link-title" class="block text-xs text-white/70 mb-1">عنوان لینک (اختیاری)</label>
          <input id="link-title" class="input-style w-full" placeholder="عنوان برای سئو">
        </div>
        <div class="flex gap-3">
          <label class="flex items-center gap-2 text-sm">
            <input type="checkbox" id="link-target" checked>
            <span>در تب جدید باز شود</span>
          </label>
          <label class="flex items-center gap-2 text-sm">
            <input type="checkbox" id="link-nofollow">
            <span>nofollow</span>
          </label>
        </div>
      </div>
    `,
    confirmText: 'درج لینک',
    confirmClass: 'btn-primary',
    onConfirm: () => {
      const url = document.getElementById('link-url')?.value;
      const title = document.getElementById('link-title')?.value;
      const target = document.getElementById('link-target')?.checked ? '_blank' : '_self';
      const nofollow = document.getElementById('link-nofollow')?.checked;

      if (!url) {
        toast('آدرس لینک الزامی است', 'warning');
        return;
      }

      // بازیابی انتخاب
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(savedRange);

      // اعمال لینک
      document.execCommand('createLink', false, url);
      
      // تنظیم ویژگی‌های اضافی
      setTimeout(() => {
        const editor = document.getElementById('article-editor-content');
        const links = editor.querySelectorAll('a');
        links.forEach(a => {
          if (a.href === url || a.href === url + '/' || a.href.endsWith(url)) {
            if (title) a.title = title;
            a.target = target;
            a.setAttribute('rel', nofollow ? 'nofollow noopener' : 'noopener');
          }
        });
        saveToHistory(editor);
      }, 50);

      state.confirmModal = null;
      render();
    },
    onCancel: () => {
      state.confirmModal = null;
      render();
    }
  };
  render();
}

// ========== APPLY TEXT FORMAT ==========
function applyTextFormat(cmd, value) {
  const editor = document.getElementById("article-editor-content"); 
  if (!editor) return; 

  editor.focus();
  saveToHistory(editor);

  if (cmd === 'createLink') {
    openLinkModal();
    return;
  }

  if (cmd === 'bold' || cmd === 'italic' || cmd === 'underline') {
    document.execCommand(cmd, false, null);
  }
  else if (cmd === 'blockquote') {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      
      let container = range.commonAncestorContainer;
      if (container.nodeType === 3) container = container.parentElement;
      
      if (container && container.closest('blockquote')) {
        toast('نمی‌توانید داخل نقل قول، نقل قول دیگری ایجاد کنید', 'warning');
        return;
      }
      
      const blockquote = document.createElement('blockquote');
      blockquote.className = 'custom-blockquote';
      
      if (range.collapsed) {
        blockquote.innerHTML = '<p><br></p>';
        range.insertNode(blockquote);
      } else {
        const contents = range.extractContents();
        blockquote.appendChild(contents);
        range.insertNode(blockquote);
      }
      
      const newRange = document.createRange();
      newRange.setStart(blockquote, 0);
      newRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(newRange);
    }
  }
  else if (cmd === 'align-left') {
    document.execCommand('justifyLeft', false, null);
  }
  else if (cmd === 'align-center') {
    document.execCommand('justifyCenter', false, null);
  }
  else if (cmd === 'align-right') {
    document.execCommand('justifyRight', false, null);
  }
  else if (cmd === 'align-justify') {
    document.execCommand('justifyFull', false, null);
  }
  else if (cmd === 'separator') {
    insertSeparator();
  }
  else if (cmd === 'undo') {
    undo();
    return;
  }
  else if (cmd === 'redo') {
    redo();
    return;
  }
  else if (cmd === 'dir-rtl') {
    editor.setAttribute('dir', 'rtl');
  }
  else if (cmd === 'dir-ltr') {
    editor.setAttribute('dir', 'ltr');
  }
  else if (cmd === 'table') {
    openTableModal();
    return;
  }

  updateEditorState();
  updateActiveTool();
  scheduleAutoSave();
}

// ========== VIDEO HELPERS (پیش‌نمایش داخل پنل ادمین - مجزا از پخش‌کننده سایت) ==========
function openAdminVideoPreview(videoIndex) { 
  state.adminVideoPreview = { index: videoIndex, file: state.productDraft.videos[videoIndex] }; 
  render(); 
}

function closeAdminVideoPreview() { 
  const video = document.querySelector('video');
  if (video) {
    video.pause();
    video.currentTime = 0;
    video.src = '';
    video.load();
  }
  state.adminVideoPreview = null; 
  render(); 
}

function renderAdminVideoPreviewModal() {
  if (!state.adminVideoPreview) return '';
  
  const file = state.adminVideoPreview.file;
  let url = '';
  
  if (file && file instanceof File) {
    url = URL.createObjectURL(file);
  } else {
    url = file || '';
  }
  
  return `
    <div class="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-4 video-player-overlay" onclick="if(event.target===this) closeAdminVideoPreview()">
      <div class="glass-strong rounded-3xl p-4 max-w-2xl w-full animate-scale">
        <div class="flex justify-between items-center mb-3">
          <h3 class="text-lg font-bold">🎥 پخش ویدیو</h3>
          <button onclick="closeAdminVideoPreview()" class="text-white/70 hover:text-white text-xl" type="button"><i class="ri-close-line text-xl"></i></button>
        </div>
        <div class="w-full">
          <video controls class="w-full rounded-xl">
            <source src="${url}" type="${file && file.type ? file.type : 'video/mp4'}">
            مرورگر شما از پخش این ویدیو پشتیبانی نمی‌کند.
          </video>
        </div>
      </div>
    </div>
  `;
}

// ========== ICON LOADER + FALLBACK ==========
(function initToolbarIcons() {
  function ensureRemixCss() {
    const href = "https://cdn.jsdelivr.net/npm/remixicon@4.3.0/fonts/remixicon.css";
    const exists = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
      .some(l => l.href && l.href.indexOf('remixicon') !== -1);
    if (!exists) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.crossOrigin = 'anonymous';
      document.head.appendChild(link);
      return link;
    }
    return null;
  }

  const ICON_FALLBACK = {
    'ri-bold': 'B','ri-italic': '𝑖','ri-underline': 'U̲',
    'ri-double-quotes-l': '❝','ri-link': '🔗','ri-align-left': '⬅️','ri-align-center': '↔️','ri-align-right': '➡️',
    'ri-align-justify': '≡','ri-arrow-go-back-line': '↶','ri-arrow-go-forward-line': '↷',
    'ri-separator': '─','ri-table-line': '📊', 'ri-eye-line': '👁️',
    'ri-arrow-right-line': '→', 'ri-arrow-left-line': '←', 'ri-font-size': 'Aa',
    'ri-box-3-line': '📦', 'ri-search-line': '🔍', 'ri-video-line': '🎥'
  };

  function remixIconsAvailable() {
    try {
      const el = document.createElement('i');
      el.className = 'ri-bold';
      el.style.position = 'absolute';
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      document.body.appendChild(el);
      const cs = window.getComputedStyle(el);
      const fontFamily = cs.getPropertyValue('font-family') || '';
      document.body.removeChild(el);
      return /remix/i.test(fontFamily);
    } catch (e) {
      return false;
    }
  }

  function applyIconFallback(root = document) {
    try {
      const icons = root.querySelectorAll('i[class*="ri-"]');
      icons.forEach(i => {
        if (i.getAttribute('data-fallback-applied') === '1') return;
        const cs = window.getComputedStyle(i);
        const fontFamily = cs.getPropertyValue('font-family') || '';
        const isRemix = /remix/i.test(fontFamily);
        if (!isRemix) {
          const cls = Array.from(i.classList).find(c => c.startsWith('ri-'));
          const fallback = ICON_FALLBACK[cls];
          if (fallback) {
            i.innerHTML = `<span aria-hidden="true" class="icon-fallback">${fallback}</span>`;
            i.setAttribute('data-fallback-applied', '1');
          }
        }
      });
    } catch (e) {}
  }

  try {
    const observer = new MutationObserver((mutations) => {
      if (observer._timeout) clearTimeout(observer._timeout);
      observer._timeout = setTimeout(() => { applyIconFallback(document); }, 80);
    });

    const injectedLink = ensureRemixCss();

    if (injectedLink) {
      let loaded = false;
      injectedLink.addEventListener('load', () => {
        loaded = true;
        setTimeout(() => {
          if (!remixIconsAvailable()) applyIconFallback(document);
          if (document.body) {
            observer.observe(document.body, { childList: true, subtree: true });
          }
        }, 120);
      });
      setTimeout(() => {
        if (!loaded) {
          if (!remixIconsAvailable()) applyIconFallback(document);
          if (document.body) {
            observer.observe(document.body, { childList: true, subtree: true });
          }
        }
      }, 1000);
    } else {
      setTimeout(() => {
        if (!remixIconsAvailable()) applyIconFallback(document);
        if (document.body) {
          observer.observe(document.body, { childList: true, subtree: true });
        }
      }, 80);
    }
  } catch (e) {}

  window.__applyIconFallback = function(root) { applyIconFallback(root || document); };
})();

// ---------- State init / Draft ----------
function initProductDraft() {
  if (!state.productDraft) {
    state.productDraft = {
      title: '', category: '', price: 0, stock: 0, description: '',
      mainImage: '', gallery: [], original_price: 0, article: '', videos: [], _synced: null,
      seo_title: '', seo_description: '', seo_keywords: '', slug: '',
      seo_canonical: '', seo_robots: 'index,follow',
      og_title: '', og_description: '', og_slug: '',
      twitter_title: '', twitter_description: '',
      redirect_old_url: '', schema_json: ''
    };
  } else {
    if (typeof state.productDraft.article === 'undefined') state.productDraft.article = "";
    if (!Array.isArray(state.productDraft.videos)) state.productDraft.videos = [];
  }
  if (typeof state.productFilterCategory === 'undefined') state.productFilterCategory = 'all';
}

function syncDraftFromEditing() {
  const p = state.editProduct;
  if (!p) return;
  const d = state.productDraft;
  if (d._synced === 'locked') return;
  d.title = p.title || '';
  d.category = p.category || '';
  d.price = safeNumber(p.price);
  d.stock = safeNumber(p.stock);
  d.description = p.description || '';
  d.mainImage = p.main_image || p.image || '';
  d.gallery = Array.isArray(p.images) ? [...p.images] : [];
  d.original_price = safeNumber(p.original_price);
  d.article = p.article || '';
  d.videos = Array.isArray(p.videos) ? [...p.videos] : [];
  d.seo_title = p.seo_title || '';
  d.seo_description = p.seo_description || '';
  d.seo_keywords = p.seo_keywords || '';
  d.slug = p.slug || '';
  d.seo_canonical = p.seo_canonical || '';
  d.seo_robots = p.seo_robots || 'index,follow';
  d.og_title = p.og_title || '';
  d.og_description = p.og_description || '';
  d.og_slug = p.og_slug || '';
  d.twitter_title = p.twitter_title || '';
  d.twitter_description = p.twitter_description || '';
  d.redirect_old_url = p.redirect_old_url || '';
  d.schema_json = p.schema_json || '';
  d._synced = 'locked';
}

// ---------- File readers ----------
function readImageFile(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

// تبدیل فایل‌های ویدیویی به data URL (base64) تا مثل تصاویر قابل ذخیره‌سازی
// در IndexedDB/دیتابیس و قابل پخش در صفحه محصول باشند (قبلاً به‌صورت آبجکت
// File خام نگه‌داری می‌شدند که نه ذخیره می‌شد و نه در صفحه محصول قابل پخش بود)
async function handleVideoFilesUpload(files) {
  const list = [...files];
  const MAX_MB = 25;

  for (const f of list) {
    if (f.size > MAX_MB * 1024 * 1024) {
      toast(`ویدیوی «${f.name}» بزرگ‌تر از ${MAX_MB} مگابایت است و رد شد`, 'warning');
      continue;
    }
    try {
      const dataUrl = await readImageFile(f); // همان تابع، برای هر نوع فایل کار می‌کند
      state.productDraft.videos.push(dataUrl);
      renderProductModalOnly();
    } catch (e) {
      toast(`خطا در خواندن ویدیوی «${f.name}»`, 'error');
    }
  }

  if (list.length) toast(`${list.length} ویدیو اضافه شد`, 'success');
  const input = document.getElementById('video-upload-input');
  if (input) input.value = '';
}
window.handleVideoFilesUpload = handleVideoFilesUpload;

// ---------- Modal partial render (رفع رفرش) ----------
function renderProductModalOnly() {
  const modal = document.querySelector(".modal-overlay");
  if (!modal) return;
  
  // فقط محتوای مودال رو آپدیت کن، نه کل مودال
  const modalContent = modal.querySelector('.glass-strong');
  if (modalContent) {
    const newContent = renderProductModal().match(/<div class="glass-strong[^>]*>[\s\S]*<\/div>/)?.[0] || '';
    if (newContent) {
      modalContent.outerHTML = newContent;
    }
  }
}

// ---------- Image helpers (رفع رفرش) ----------
async function handleMainImageFiles(files) {
  const file = files[0];
  if (!file) return;
  const dataUrl = await readImageFile(file);
  state.productDraft.mainImage = dataUrl;
  toast('تصویر اصلی تنظیم شد', 'success');
  renderProductModalOnly(); // فقط مودال رفرش میشه، نه کل صفحه
}

async function handleGalleryFiles(files) {
  const allowed = Math.max(0, 10 - state.productDraft.gallery.length);
  const list = [...files].slice(0, allowed);
  for (const f of list) {
    const dataUrl = await readImageFile(f);
    state.productDraft.gallery.push(dataUrl);
  }
  if (list.length) toast(`${list.length} تصویر اضافه شد`, 'success');
  renderProductModalOnly(); // فقط مودال رفرش میشه
}

function removeGalleryItem(i) { 
  state.productDraft.gallery.splice(i, 1); 
  renderProductModalOnly(); // فقط مودال رفرش میشه
}

function moveGalleryItem(i, dir) {
  const g = state.productDraft.gallery; 
  const ni = i + dir;
  if (ni < 0 || ni >= g.length) return;
  const [item] = g.splice(i, 1); 
  g.splice(ni, 0, item); 
  renderProductModalOnly(); // فقط مودال رفرش میشه
}

// ---------- Video helpers (رفع رفرش) ----------
function moveVideoItem(i, dir) {
  const v = state.productDraft.videos || []; 
  const ni = i + dir;
  if (ni < 0 || ni >= v.length) return;
  const [item] = v.splice(i, 1); 
  v.splice(ni, 0, item); 
  renderProductModalOnly(); // فقط مودال رفرش میشه
}

// ---------- Product filter ----------
function setProductFilterCategory(val) { state.productFilterCategory = val; render(); }

// ---------- Admin list (with category filter) ----------
function renderAdminProductsEditor() {
  initProductDraft(); if (state.editProduct) syncDraftFromEditing();
  const categoriesOptions = [
    `<option value="all"${state.productFilterCategory === 'all' ? ' selected' : ''}>همه</option>`,
    `<option value="uncategorized"${state.productFilterCategory === 'uncategorized' ? ' selected' : ''}>بدون دسته</option>`,
    ...state.categories.map(cat => `<option value="${cat.id}"${state.productFilterCategory === String(cat.id) ? ' selected' : ''}>${escapeHtml(cat.title)}</option>`)
  ].join('');
  const filteredProducts = (state.products || []).filter(p => {
    const cat = p.category || '';
    if (state.productFilterCategory === 'all') return true;
    if (state.productFilterCategory === 'uncategorized') return !cat;
    return String(cat) === String(state.productFilterCategory);
  });

  return `
    <div class="animate-fade">
      <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-6">
        <div>
          <h1 class="text-2xl lg:text-3xl font-black">محصولات (${filteredProducts.length})</h1>
          <p class="text-sm text-white/60 mt-1">مدیریت محصولات و مقالات</p>
        </div>

        <div class="flex items-center gap-3">
          <label for="adm-f4" class="text-sm text-white/70">فیلتر دسته:</label>
          <select onchange="setProductFilterCategory(this.value)" class="input-style" id="adm-f4">${categoriesOptions}</select>

          <button onclick="
            state.editProduct = {}; 
            state.productDraft = { 
              title:'', category:'', price:0, stock:0, description:'',
              mainImage:'', gallery:[], original_price:0, article:'', videos: [], _synced: null,
              seo_title:'', seo_description:'', seo_keywords:'', slug:'',
              seo_canonical:'', seo_robots:'index,follow',
              og_title:'', og_description:'', og_slug:'',
              twitter_title:'', twitter_description:'',
              redirect_old_url:'', schema_json:''
            }; 
            render();
          " class="btn-primary px-4 py-2 rounded-xl flex items-center gap-2 text-sm font-semibold" type="button">
            <i class="ri-add-line text-base"></i><span>افزودن محصول</span>
          </button>
        </div>
      </div>

      ${filteredProducts.length > 0 ? `
        <div class="grid gap-4">
          ${filteredProducts.map((product, i) => {
            const imgSrc = product.image || product.main_image || '';
            const hasImage = !!imgSrc;
            const price = Number(product.price || 0);
            const original = Number(product.original_price || 0);
            const hasDiscount = original > price && price > 0;
            const discountPercent = hasDiscount ? Math.round(((original - price) / original) * 100) : 0;
            return `
              <div class="glass rounded-2xl p-5 flex items-center gap-4 animate-fade" style="animation-delay:${i * 0.05}s">
                <div class="w-16 h-16 bg-white/5 rounded-xl flex items-center justify-center overflow-hidden flex-shrink-0">
                  ${ hasImage ? `<img src="${imgSrc}" alt="${escapeHtml(product.title)}" class="w-full h-full object-cover">` : `<span class="text-3xl">📦</span>` }
                </div>

                <div class="flex-1 min-w-0">
                  <h3 class="font-bold truncate">${escapeHtml(product.title)}</h3>
                  <p class="text-white/60 text-sm">${state.categories.find(c => c.id === product.category)?.title || 'بدون دسته'}</p>
                  ${product.slug ? `<p class="text-white/60 text-xs mt-1">/${product.slug}</p>` : ''}
                </div>

                <div class="text-left hidden sm:block">
                  ${ hasDiscount ? `
                      <div class="flex items-center gap-2">
                        <span class="text-emerald-400 font-bold">${utils.formatPrice(price)}</span>
                        <span class="price-original text-xs">${utils.formatPrice(original)}</span>
                      </div>
                      <div class="mt-1"><span class="badge badge-discount text-[10px]">${discountPercent}% تخفیف</span></div>
                    ` : `<p class="text-emerald-400 font-bold">${utils.formatPrice(price)}</p>` }
                  <p class="text-xs text-white/60 mt-1">موجودی: ${product.stock || 0}</p>
                </div>

                <div class="flex gap-2">
                  <button onclick="
                    state.editProduct = state.products.find(p => p.id === '${product.id}');
                    state.productDraft = { 
                      title:'', category:'', price:0, stock:0, description:'',
                      mainImage:'', gallery:[], original_price:0, article:'', videos: [], _synced: null,
                      seo_title:'', seo_description:'', seo_keywords:'', slug:'',
                      seo_canonical:'', seo_robots:'index,follow',
                      og_title:'', og_description:'', og_slug:'',
                      twitter_title:'', twitter_description:'',
                      redirect_old_url:'', schema_json:''
                    };
                    render();
                  " class="p-3 glass rounded-xl hover:bg-white/10 transition-all" type="button"><i class="ri-edit-line text-base"></i></button>

                  <button onclick="confirmDeleteProduct('${product.id}', '${escapeJs(product.title)}')" class="p-3 glass rounded-xl hover:bg-rose-500/20 text-rose-400 transition-all" type="button"><i class="ri-delete-bin-line text-base"></i></button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : `
        <div class="glass rounded-3xl p-16 text-center">
          <div class="mb-6 animate-float flex items-center justify-center">
            <span class="text-7xl">📦</span>
          </div>
          <h3 class="text-2xl font-bold mb-4">محصولی ثبت نشده است</h3>
          <p class="text-white/60 mb-6">اولین محصول خود را اضافه کنید</p>
          <button onclick="
            state.editProduct = {}; 
            state.productDraft = { 
              title:'', category:'', price:0, stock:0, description:'',
              mainImage:'', gallery:[], original_price:0, article:'', videos: [], _synced: null,
              seo_title:'', seo_description:'', seo_keywords:'', slug:'',
              seo_canonical:'', seo_robots:'index,follow',
              og_title:'', og_description:'', og_slug:'',
              twitter_title:'', twitter_description:'',
              redirect_old_url:'', schema_json:''
            }; 
            render();
          " class="btn-primary px-8 py-4 rounded-xl font-bold" type="button">افزودن محصول</button>
        </div>
      `}
    </div>
  `;
}

// ---------- Product Modal (با placeholder برای قیمت) ----------
function renderProductModal() {
  const isEdit = state.editProduct && state.editProduct.id;
  const product = state.editProduct || {};
  initProductDraft(); if (state.editProduct) syncDraftFromEditing();
  const d = state.productDraft;
  const price = d.price || product.price || '';
  const original = d.original_price || product.original_price || '';
  const hasDiscount = original > price && price > 0;
  const discountPercent = hasDiscount ? Math.round(((original - price) / original) * 100) : 0;

  return `
    <div class="fixed inset-0 z-[100] flex items-center justify-center p-4 modal-overlay">
      <div class="glass-strong rounded-3xl p-6 lg:p-8 max-w-lg w-full max-h-[90%] overflow-y-auto animate-scale">
        <h2 class="text-xl font-black mb-6">${isEdit ? '✏️ ویرایش محصول' : '➕ محصول جدید'}</h2>
        <form onsubmit="event.preventDefault(); submitProductForm(this);">
          <div class="space-y-5">
            <div>
              <label for="adm-title" class="block text-sm text-white/70 mb-2">عنوان محصول *</label>
              <input type="text" name="title" required value="${escapeHtml(d.title)}" class="w-full input-style" placeholder="عنوان محصول را وارد کنید" oninput="state.productDraft.title = this.value" id="adm-title">
            </div>

            <div class="grid grid-cols-2 gap-4">
              <div>
                <label for="adm-price" class="block text-sm text-white/70 mb-2">قیمت *</label>
                <input type="number" name="price" required value="${price}" class="w-full input-style" dir="ltr" placeholder="قیمت را وارد کنید"
                  onfocus="if(this.value == 0) this.value=''"
                  onblur="if(this.value === '') { this.value = ''; state.productDraft.price = ''; }"
                  oninput="state.productDraft.price = Number(this.value)" id="adm-price">
              </div>

              <div>
                <label for="adm-original-price" class="block text-sm text-white/70 mb-2">قیمت اصلی</label>
                <input type="number" name="original_price" value="${original}" class="w-full input-style" dir="ltr" placeholder="قیمت اصلی را وارد کنید"
                  onfocus="if(this.value == 0) this.value=''"
                  onblur="if(this.value === '') { this.value = ''; state.productDraft.original_price = ''; }"
                  oninput="state.productDraft.original_price = Number(this.value)" id="adm-original-price">
                ${ hasDiscount ? `<p class="text-xs text-emerald-400 mt-1">${discountPercent}% تخفیف</p>` : `<p class="text-xs text-white/60 mt-1">در صورت وارد کردن قیمت اصلی بالاتر، تخفیف محاسبه می‌شود.</p>` }
              </div>
            </div>

            <div class="grid grid-cols-2 gap-4">
              <div>
                <label for="adm-stock" class="block text-sm text-white/70 mb-2">موجودی *</label>
                <input type="number" name="stock" required value="${d.stock}" class="w-full input-style" dir="ltr" placeholder="موجودی را وارد کنید"
                  onfocus="if(this.value == 0) this.value=''"
                  onblur="if(this.value === '') { this.value = ''; state.productDraft.stock = ''; }"
                  oninput="state.productDraft.stock = Number(this.value)" id="adm-stock">
              </div>

              <div>
                <label for="adm-category" class="block text-sm text-white/70 mb-2">دسته‌بندی</label>
                <select name="category" class="w-full input-style" onchange="state.productDraft.category = this.value" id="adm-category">
                  <option value="">بدون دسته</option>
                  ${state.categories.map(cat => `<option value="${cat.id}" ${d.category === cat.id ? 'selected' : ''}>${escapeHtml(cat.title)}</option>`).join('')}
                </select>
              </div>
            </div>

            <div>
              <label for="main-image-input" class="block text-sm text-white/70 mb-2">تصویر اصلی</label>
              <div class="glass rounded-2xl p-4 flex flex-col items-center justify-center gap-3 cursor-pointer border border-dashed border-white/20 hover:border-violet-400 transition" onclick="document.getElementById('main-image-input').click()">
                ${ d.mainImage ? `
                  <div class="w-full max-h-56 rounded-xl overflow-hidden mb-3"><img src="${d.mainImage}" class="w-full h-full object-cover"></div>
                  <div class="flex gap-2">
                    <button type="button" class="btn-ghost px-4 py-2 rounded-xl text-sm" onclick="event.stopPropagation(); state.productDraft.mainImage=''; renderProductModalOnly();">حذف</button>
                    <button type="button" class="btn-primary px-4 py-2 rounded-xl text-sm" onclick="event.stopPropagation(); document.getElementById('main-image-input').click()">تغییر تصویر</button>
                  </div>` : `<div class="text-4xl">📷</div><p class="text-sm text-white/70 text-center">برای انتخاب تصویر کلیک کنید</p>` }
                <input id="main-image-input" type="file" accept="image/*" class="hidden" onchange="handleMainImageFiles(this.files)">
              </div>
            </div>

            <div>
              <div class="block text-sm text-white/70 mb-2">گالری تصاویر</div>
              <div class="flex gap-3 overflow-x-auto pb-2">
                ${ d.gallery.length === 0 ? `<p class="text-white/60 text-sm">هنوز تصویری اضافه نشده.</p>` : d.gallery.map((img, i) => `
                  <div class="glass rounded-xl p-2 flex-shrink-0 w-32">
                    <div class="w-full h-24 rounded-lg overflow-hidden mb-2"><img src="${img}" class="w-full h-full object-cover"></div>
                    <div class="flex items-center justify-between gap-1">
                      <button type="button" class="btn-ghost px-2 py-1 rounded-lg text-[10px]" onclick="removeGalleryItem(${i})">حذف</button>
                    </div>
                  </div>`).join('') }
              </div>

              <div class="glass rounded-2xl p-4 mt-3 flex flex-col items-center justify-center gap-3 cursor-pointer border border-dashed border-white/20 hover:border-violet-400 transition" onclick="document.getElementById('gallery-image-input').click()">
                <div class="text-3xl">🖼️</div>
                <p class="text-sm text-white/70 text-center">برای افزودن تصاویر کلیک کنید</p>
                <input id="gallery-image-input" type="file" accept="image/*" multiple class="hidden" onchange="handleGalleryFiles(this.files)">
              </div>
            </div>

            <div>
              <div class="block text-sm text-white/70 mb-2">مقاله محصول</div>
              <button type="button" onclick="openArticleEditor()" class="btn-primary w-full py-3 rounded-xl font-semibold flex items-center justify-center gap-2"><span>✏️</span><span>افزودن / ویرایش مقاله</span></button>
              ${ d.article ? `<p class="text-xs text-emerald-400 mt-2 truncate">مقاله ثبت شده ✔</p>` : `<p class="text-xs text-white/60 mt-2">مقاله‌ای ثبت نشده.</p>` }
            </div>

            <div>
              <div class="block text-sm text-white/70 mb-2">ویدیوهای محصول</div>
              <div class="flex flex-col gap-3">
                ${ d.videos.length === 0 ? `<p class="text-white/60 text-sm">ویدیویی اضافه نشده.</p>` : d.videos.map((vid, i) => `
                  <div class="glass rounded-xl p-3 flex items-center justify-between gap-3">
                    <div class="flex items-center gap-3 min-w-0 flex-1">
                      <div class="w-10 h-10 bg-black/10 rounded overflow-hidden flex items-center justify-center text-[10px] shrink-0">${escapeHtml((vid.name||'ویدیو').slice(0,10))}</div>
                      <div class="text-xs truncate flex-1 min-w-0">${escapeHtml(vid.name||'ویدیو')}</div>
                    </div>
                    <div class="flex gap-2 flex-shrink-0">
                      <button class="btn-ghost text-[11px] px-3 py-1 rounded-lg" type="button" onclick="openAdminVideoPreview(${i})">مشاهده</button>
                      <button class="btn-ghost text-[11px] px-3 py-1 rounded-lg" type="button" onclick="state.productDraft.videos.splice(${i},1); renderProductModalOnly();">حذف</button>
                    </div>
                  </div>`).join('') }
              </div>

              <div class="glass rounded-2xl p-4 mt-3 flex flex-col items-center justify-center gap-3 cursor-pointer border border-dashed border-white/20 hover:border-violet-400 transition" onclick="document.getElementById('video-upload-input').click()">
                <div class="text-3xl">🎥</div>
                <p class="text-sm text-white/70 text-center">برای افزودن ویدیو کلیک کنید</p>
                <input id="video-upload-input" type="file" accept="video/*" multiple class="hidden" onchange="handleVideoFilesUpload(this.files)">
              </div>
            </div>

          </div>

          <div class="flex gap-4 mt-8">
            ${ isEdit ? `<button type="button" class="flex-1 btn-danger py-4 rounded-xl font-semibold flex items-center justify-center gap-2" onclick="confirmDeleteProductFromModal('${product.id}', '${escapeJs(product.title)}')">🗑️<span>حذف محصول</span></button>` : '' }
            <button type="button" onclick="clearProductDraft()" class="flex-1 btn-ghost py-4 rounded-xl font-semibold">انصراف</button>
            <button type="submit" class="flex-1 btn-primary py-4 rounded-xl font-semibold" ${state.loading ? 'disabled' : ''}>${state.loading ? '⏳' : isEdit ? 'بروزرسانی' : 'ذخیره'}</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

// ---------- Product actions (با الهام از admin panel.js) ----------
function confirmDeleteProduct(id, title) {
  state.confirmModal = {
    type: 'delete-product', 
    title: 'حذف محصول', 
    message: `آیا از حذف «${escapeHtml(title)}» مطمئن هستید؟`, 
    icon: '🗑️',
    confirmText: 'حذف', 
    confirmClass: 'btn-danger',
    onConfirm: () => { 
      deleteProduct(id); 
      state.confirmModal = null; 
      state.editProduct = null; 
      state.productDraft = null; 
      render(); 
    }
  };
  render();
}

// تابع جدید برای حذف از داخل مودال (با الهام از deleteCategoryWithConfirm در admin panel.js)
function confirmDeleteProductFromModal(id, title) {
  // بستن مودال فعلی
  state.editProduct = null;
  state.productDraft = null;
  
  // نمایش مودال تایید حذف
  state.confirmModal = {
    type: 'delete-product', 
    title: 'حذف محصول', 
    message: `آیا از حذف «${escapeHtml(title)}» مطمئن هستید؟`, 
    icon: '🗑️',
    confirmText: 'حذف', 
    confirmClass: 'btn-danger',
    onConfirm: () => { 
      deleteProduct(id); 
      state.confirmModal = null; 
      render(); 
    }
  };
  render();
}

function validateProductForm(formEl) {
  const title = (formEl.title.value || '').trim();
  const price = Number(formEl.price.value || 0);
  const stock = Number(formEl.stock.value || 0);
  const mainImage = state.productDraft.mainImage;
  const errors = [];
  if (!title) errors.push('نام محصول الزامی است.');
  if (price < 0) errors.push('قیمت نمی‌تواند منفی باشد.');
  if (stock < 0) errors.push('موجودی نمی‌تواند منفی باشد.');
  if (!mainImage) errors.push('تصویر اصلی محصول الزامی است.');
  return { ok: errors.length === 0, errors };
}
function submitProductForm(formEl) {
  event.preventDefault(); initProductDraft();
  const { ok, errors } = validateProductForm(formEl);
  if (!ok) { toast(errors[0], 'warning'); return; }
  const price = Number(formEl.price.value || 0);
  const original_price = Number(formEl.original_price.value || 0);
  const payload = {
    article: state.productDraft.article || "",
    videos: state.productDraft.videos || [],
    title: formEl.title.value.trim(), category: formEl.category.value || '', price,
    stock: Number(formEl.stock.value || 0), description: formEl.description ? formEl.description.value || '' : '',
    main_image: state.productDraft.mainImage, image: state.productDraft.mainImage,
    images: state.productDraft.gallery.filter(Boolean), original_price: original_price > 0 ? original_price : 0
  };
  if (state.editProduct && state.editProduct.id) {
    const updated = updateProduct(state.editProduct.id, payload);
    if (updated) toast('تغییرات محصول ذخیره شد ✨', 'success');
    state.editProduct = null; state.productDraft = null; render(); return;
  }
  const created = createProduct(payload);
  if (created) toast('محصول ذخیره شد ✅', 'success');
  state.editProduct = null; state.productDraft = null; render();
}
function clearProductDraft() { 
  state.productDraft = { 
    title:'', category:'', price:0, stock:0, description:'', 
    mainImage:'', gallery:[], original_price:0, article: "", videos: [], _synced: null,
    seo_title:'', seo_description:'', seo_keywords:'', slug:'',
    seo_canonical:'', seo_robots:'index,follow',
    og_title:'', og_description:'', og_slug:'',
    twitter_title:'', twitter_description:'',
    redirect_old_url:'', schema_json:''
  }; 
  state.editProduct = null; 
  render(); 
}

// ---------- Article editor core ----------
function openArticleEditor() { 
  initProductDraft(); 
  
  const editorState = window.__articleEditor;
  const content = state.productDraft.article || "";
  editorState.history = [content];
  editorState.historyIndex = 0;
  editorState.lastSavedContent = content;
  editorState.isDirty = false;
  editorState.previewMode = false;
  editorState.activeTool = null;
  editorState.seo = {
    title: state.productDraft.seo_title || '',
    description: state.productDraft.seo_description || '',
    keywords: state.productDraft.seo_keywords || '',
    slug: state.productDraft.slug || '',
    canonical: state.productDraft.seo_canonical || '',
    robots: state.productDraft.seo_robots || 'index,follow',
    og_title: state.productDraft.og_title || '',
    og_description: state.productDraft.og_description || '',
    og_slug: state.productDraft.og_slug || '',
    twitter_title: state.productDraft.twitter_title || '',
    twitter_description: state.productDraft.twitter_description || '',
    redirect_old_url: state.productDraft.redirect_old_url || '',
    schema_json: state.productDraft.schema_json || ''
  };
  
  state.articleEditor = content; 
  state._prevEditProduct = state.editProduct || null; 
  state.editProduct = null; 
  state.currentScreen = "article-editor"; 
  render(); 
}
function initArticleEditor() { if (typeof state.articleEditor === "undefined") state.articleEditor = ""; }

// ---------- SEO Settings (پیشرفته) ----------
function updateSeoField(field, value) {
  const editorState = window.__articleEditor;
  if (!editorState.seo) editorState.seo = {};
  editorState.seo[field] = value;
  
  // به‌روزرسانی خودکار JSON-LD
  if (field === 'title' || field === 'description' || field === 'slug' || field === 'price') {
    generateSchemaJson();
  }
}

function generateSchemaJson() {
  const editorState = window.__articleEditor;
  if (!editorState.seo) return;
  
  const product = state.editProduct || {};
  const baseUrl = window.location.origin || 'https://example.com';
  const slug = editorState.seo.slug || product.slug || 'product';
  
  const schema = {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": editorState.seo.title || product.title || '',
    "description": editorState.seo.description || product.description || '',
    "url": `${baseUrl}/product/${slug}`,
    "sku": product.id || '',
    "brand": {
      "@type": "Brand",
      "name": config?.store_name || 'فروشگاه'
    },
    "offers": {
      "@type": "Offer",
      "price": product.price || 0,
      "priceCurrency": "IRR",
      "availability": product.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock"
    }
  };
  
  editorState.seo.schema_json = JSON.stringify(schema, null, 2);
}

function saveSeoSettings() {
  const editorState = window.__articleEditor;
  if (editorState.seo) {
    state.productDraft.seo_title = editorState.seo.title;
    state.productDraft.seo_description = editorState.seo.description;
    state.productDraft.seo_keywords = editorState.seo.keywords;
    state.productDraft.slug = editorState.seo.slug;
    state.productDraft.seo_canonical = editorState.seo.canonical;
    state.productDraft.seo_robots = editorState.seo.robots;
    state.productDraft.og_title = editorState.seo.og_title;
    state.productDraft.og_description = editorState.seo.og_description;
    state.productDraft.og_slug = editorState.seo.og_slug;
    state.productDraft.twitter_title = editorState.seo.twitter_title;
    state.productDraft.twitter_description = editorState.seo.twitter_description;
    state.productDraft.redirect_old_url = editorState.seo.redirect_old_url;
    state.productDraft.schema_json = editorState.seo.schema_json;
    
    toast('✅ تنظیمات سئو ذخیره شد', 'success');
  }
}

// ---------- Editor styles ----------
(function injectEditorStyles() {
  if (document.getElementById('admin-product-editor-styles')) return;
  const css = `
    /* استایل انتخاب متن */
    ::selection {
      background: #3b82f6 !important;
      color: white !important;
    }
    ::-moz-selection {
      background: #3b82f6 !important;
      color: white !important;
    }
    
    /* نوار ابزار sticky مدرن */
    .article-toolbar-sticky {
      position: sticky;
      top: 0;
      z-index: 100;
      background: rgba(20, 25, 35, 0.95);
      backdrop-filter: blur(16px) saturate(180%);
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      padding: 12px 20px;
      margin-bottom: 24px;
      border-radius: 0;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
    }
    
    /* نوار ابزار اصلی */
    .article-toolbar { 
      display: flex; 
      gap: 10px; 
      align-items: center; 
      flex-wrap: nowrap; 
      overflow-x: auto; 
      overflow-y: hidden;
      -webkit-overflow-scrolling: touch; 
      scrollbar-width: thin;
      scrollbar-color: rgba(255,255,255,0.3) transparent;
      padding: 4px 0;
    }
    
    .article-toolbar::-webkit-scrollbar {
      height: 8px;
      display: block;
    }
    .article-toolbar::-webkit-scrollbar-track {
      background: rgba(255,255,255,0.05);
      border-radius: 10px;
    }
    .article-toolbar::-webkit-scrollbar-thumb {
      background: rgba(255,255,255,0.2);
      border-radius: 10px;
    }
    .article-toolbar::-webkit-scrollbar-thumb:hover {
      background: rgba(255,255,255,0.3);
    }
    
    .article-toolbar:not(:hover) {
      overflow-x: hidden;
    }
    
    .article-toolbar .tool-group { display: flex; gap: 6px; min-width: max-content; }
    .article-toolbar .tool-btn { 
      flex: 0 0 auto; 
      min-width: 44px; 
      height: 44px; 
      display: inline-flex; 
      align-items: center; 
      justify-content: center; 
      border-radius: 12px; 
      padding: 8px; 
      font-size: 18px;
      transition: all 0.2s ease;
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.03);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.1);
      color: rgba(255, 255, 255, 0.9);
    }
    .article-toolbar .tool-btn:hover { 
      background: rgba(255, 255, 255, 0.12);
      transform: translateY(-1px);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
      border-color: rgba(255, 255, 255, 0.1);
    }
    .article-toolbar .tool-btn.active-tool { 
      background: linear-gradient(145deg, #4f46e5, #7c3aed);
      border-color: #a78bfa;
      box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.3);
      color: white;
    }
    
    /* باکس ویرایشگر سفید */
    .editor-white-box {
      background: white;
      color: #1a1a1a;
      border-radius: 16px;
      padding: 24px;
      box-shadow: 0 20px 40px rgba(0,0,0,0.08), 0 6px 12px rgba(0,0,0,0.05);
      border: 1px solid rgba(0,0,0,0.05);
    }
    .editor-white-box #article-editor-content {
      color: #1a1a1a;
      background: white;
      min-height: 500px;
      line-height: 1.8;
    }
    .editor-white-box blockquote {
      color: #333;
      border-right-color: #8b5cf6;
      background: rgba(139, 92, 246, 0.05);
    }
    
    /* استایل نقل قول با آیکون */
    .custom-blockquote {
      position: relative;
      background: rgba(139, 92, 246, 0.05);
      border-right: 4px solid #8b5cf6;
      padding: 20px 48px 20px 20px;
      margin: 20px 0;
      border-radius: 12px;
      font-style: italic;
      color: inherit;
      box-shadow: 0 4px 12px rgba(0,0,0,0.05);
    }
    .custom-blockquote::before {
      content: '"';
      position: absolute;
      right: 16px;
      top: 12px;
      font-size: 48px;
      color: #8b5cf6;
      opacity: 0.2;
      font-family: serif;
      line-height: 1;
      font-weight: bold;
    }
    
    /* پیش‌نمایش */
    .preview-mode-active {
      background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);
      color: white;
      padding: 6px 16px;
      border-radius: 30px;
      font-size: 13px;
      font-weight: 500;
      margin-right: 16px;
      box-shadow: 0 4px 12px rgba(79, 70, 229, 0.3);
    }
    
    /* استایل‌های ریسپانسیو */
    @media (max-width: 768px) {
      .article-toolbar-sticky { padding: 8px 12px; }
      .article-toolbar .tool-btn { min-width: 40px; height: 40px; font-size: 16px; }
      .editor-white-box { padding: 16px; }
      .editor-white-box #article-editor-content { min-height: 350px; }
    }
    @media (max-width: 480px) {
      .article-toolbar .tool-btn { min-width: 36px; height: 36px; font-size: 15px; }
      .editor-white-box { padding: 12px; }
      .editor-white-box #article-editor-content { min-height: 300px; font-size: 14px; }
    }
  `;
  const style = document.createElement('style');
  style.id = 'admin-product-editor-styles';
  style.appendChild(document.createTextNode(css));
  document.head.appendChild(style);
})();

// ---------- Save handlers ----------
function saveArticleFromEditor() {
  const editor = document.getElementById("article-editor-content");
  const content = editor ? editor.innerHTML : (state.articleEditor || "");
  initProductDraft(); 
  state.productDraft.article = content;
  
  // ذخیره تنظیمات سئو
  const editorState = window.__articleEditor;
  if (editorState.seo) {
    state.productDraft.seo_title = editorState.seo.title;
    state.productDraft.seo_description = editorState.seo.description;
    state.productDraft.seo_keywords = editorState.seo.keywords;
    state.productDraft.slug = editorState.seo.slug;
    state.productDraft.seo_canonical = editorState.seo.canonical;
    state.productDraft.seo_robots = editorState.seo.robots;
    state.productDraft.og_title = editorState.seo.og_title;
    state.productDraft.og_description = editorState.seo.og_description;
    state.productDraft.og_slug = editorState.seo.og_slug;
    state.productDraft.twitter_title = editorState.seo.twitter_title;
    state.productDraft.twitter_description = editorState.seo.twitter_description;
    state.productDraft.redirect_old_url = editorState.seo.redirect_old_url;
    state.productDraft.schema_json = editorState.seo.schema_json;
  }
  
  editorState.lastSavedContent = content;
  editorState.isDirty = false;
  editorState.previewMode = false;
  editorState.activeTool = null;
  
  state.currentScreen = null; 
  state.editProduct = state._prevEditProduct || state.editProduct || {}; 
  state._prevEditProduct = null; 
  render(); 
}

function saveArticleOnly() {
  const editor = document.getElementById("article-editor-content");
  const content = editor ? editor.innerHTML : (state.articleEditor || "");
  initProductDraft(); 
  state.productDraft.article = content; 
  state.articleEditor = content;
  
  // ذخیره تنظیمات سئو
  const editorState = window.__articleEditor;
  if (editorState.seo) {
    state.productDraft.seo_title = editorState.seo.title;
    state.productDraft.seo_description = editorState.seo.description;
    state.productDraft.seo_keywords = editorState.seo.keywords;
    state.productDraft.slug = editorState.seo.slug;
    state.productDraft.seo_canonical = editorState.seo.canonical;
    state.productDraft.seo_robots = editorState.seo.robots;
    state.productDraft.og_title = editorState.seo.og_title;
    state.productDraft.og_description = editorState.seo.og_description;
    state.productDraft.og_slug = editorState.seo.og_slug;
    state.productDraft.twitter_title = editorState.seo.twitter_title;
    state.productDraft.twitter_description = editorState.seo.twitter_description;
    state.productDraft.redirect_old_url = editorState.seo.redirect_old_url;
    state.productDraft.schema_json = editorState.seo.schema_json;
  }
  
  editorState.lastSavedContent = content;
  editorState.isDirty = false;
  updateDirtyState(false);
  
  toast('✅ مقاله ذخیره شد', 'success'); 
  render();
}

// ---------- Toolbar helpers ----------
(function toolbarHelpers() {
  function normalizeToolbarIcons() {
    const toolbar = document.querySelector('.article-toolbar');
    if (!toolbar) return;
    try {
      toolbar.querySelectorAll('button, label').forEach(btn => {
        if (btn.querySelector('i') || btn.querySelector('.icon-fallback')) return;
        const title = (btn.getAttribute('title') || '').toLowerCase();
        const map = { 
          'bold':'ri-bold','italic':'ri-italic','underline':'ri-underline',
          'blockquote':'ri-double-quotes-l','link':'ri-link',
          'separator':'ri-separator','align left':'ri-align-left','align center':'ri-align-center',
          'align right':'ri-align-right','justify':'ri-align-justify','undo':'ri-arrow-go-back-line',
          'redo':'ri-arrow-go-forward-line', 'table':'ri-table-line',
          'preview':'ri-eye-line', 'font size':'ri-font-size', 
          'decrease':'ri-subtract-line', 'increase':'ri-add-line',
          'rtl':'ri-arrow-right-line', 'ltr':'ri-arrow-left-line'
        };
        for (const k in map) if (title.indexOf(k) !== -1) { 
          const i = document.createElement('i'); 
          i.className = map[k]; 
          btn.insertBefore(i, btn.firstChild); 
          break; 
        }
      });
    } catch (e) {}
    
    if (window.__applyIconFallback) window.__applyIconFallback();
  }
  setTimeout(normalizeToolbarIcons, 120);
  
  try {
    const obs = new MutationObserver(normalizeToolbarIcons);
    if (document.body) {
      obs.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) {}
})();

// ---------- Editor layout tweaks ----------
(function injectArticleLayoutStyles() {
  if (document.getElementById('admin-product-article-layout-styles')) return;
  const css = `
    .article-editor-wrapper { display:block; }
    .article-main-column { width:100%; }
    @media (min-width: 1024px) {
      .article-main-column { width:100%; }
    }
  `;
  const s = document.createElement('style'); 
  s.id = 'admin-product-article-layout-styles'; 
  s.appendChild(document.createTextNode(css)); 
  document.head.appendChild(s);
})();

// ---------- Render Article Editor (بدون عکس) ----------
function renderArticleEditor() {
  initArticleEditor();
  const content = state.articleEditor || "";
  const isDirty = window.__articleEditor ? window.__articleEditor.isDirty : false;
  const previewMode = window.__articleEditor ? window.__articleEditor.previewMode : false;
  const seo = window.__articleEditor ? window.__articleEditor.seo : { 
    title: '', description: '', keywords: '', slug: '',
    canonical: '', robots: 'index,follow',
    og_title: '', og_description: '', og_slug: '',
    twitter_title: '', twitter_description: '',
    redirect_old_url: '', schema_json: ''
  };

  return `
    <div class="p-4 lg:p-6 max-w-7xl mx-auto animate-fade">
      <!-- نوار ابزار sticky در هدر -->
      <div class="article-toolbar-sticky">
        <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div class="flex items-center">
            <h2 class="text-lg sm:text-xl font-black">ویرایشگر مقاله محصول</h2>
            <span id="article-dirty-indicator" class="${isDirty ? 'text-amber-400' : 'text-emerald-400'} text-xs mr-2 whitespace-nowrap">
              ${isDirty ? '● ویرایش نشده' : '✓ ذخیره شده'}
            </span>
            ${previewMode ? '<span class="preview-mode-active">🔍 حالت پیش‌نمایش</span>' : ''}
          </div>
          <div class="flex gap-2 flex-wrap">
            <button class="btn-ghost px-3 py-2 rounded-lg text-sm flex items-center gap-1" type="button" onclick="undo()" title="بازگردانی">
              <i class="ri-arrow-go-back-line"></i> <span class="hidden sm:inline">بازگردانی</span>
            </button>
            <button class="btn-ghost px-3 py-2 rounded-lg text-sm flex items-center gap-1" type="button" onclick="redo()" title="جلو">
              <i class="ri-arrow-go-forward-line"></i> <span class="hidden sm:inline">جلو</span>
            </button>
            <button class="btn-ghost px-3 py-2 rounded-lg text-sm flex items-center gap-1" type="button" onclick="togglePreview()" title="پیش‌نمایش">
              <i class="ri-eye-line"></i> <span class="hidden sm:inline">پیش‌نمایش</span>
            </button>
            <button class="btn-ghost px-3 py-2 rounded-lg text-sm" type="button" onclick="saveArticleOnly()">ذخیره</button>
            <button class="btn-primary px-3 py-2 rounded-lg text-sm" type="button" onclick="saveArticleFromEditor()">ذخیره و بازگشت</button>
          </div>
        </div>

        <!-- نوار ابزار اصلی (بدون دکمه عکس) -->
        <div class="article-toolbar overflow-x-auto">
          <div class="tool-group flex gap-1 min-w-max" role="toolbar">
            <button class="btn-ghost tool-btn" type="button" onclick="applyTextFormat('bold')" title="Bold" data-cmd="bold"><i class="ri-bold"></i></button>
            <button class="btn-ghost tool-btn" type="button" onclick="applyTextFormat('italic')" title="Italic" data-cmd="italic"><i class="ri-italic"></i></button>
            <button class="btn-ghost tool-btn" type="button" onclick="applyTextFormat('underline')" title="Underline" data-cmd="underline"><i class="ri-underline"></i></button>

            <span class="w-px h-6 bg-white/10 mx-1"></span>

            <button class="btn-ghost tool-btn" type="button" onclick="setTextSize(24)" title="سایز بزرگ" data-cmd="size-large"><i class="ri-font-size"></i> +</button>
            <button class="btn-ghost tool-btn" type="button" onclick="setTextSize(18)" title="سایز متوسط" data-cmd="size-medium"><i class="ri-font-size"></i> =</button>
            <button class="btn-ghost tool-btn" type="button" onclick="setTextSize(14)" title="سایز کوچک" data-cmd="size-small"><i class="ri-font-size"></i> -</button>
            <button class="btn-ghost tool-btn" type="button" onclick="changeTextSize('increase')" title="افزایش سایز" data-cmd="size-increase"><i class="ri-add-line"></i></button>
            <button class="btn-ghost tool-btn" type="button" onclick="changeTextSize('decrease')" title="کاهش سایز" data-cmd="size-decrease"><i class="ri-subtract-line"></i></button>

            <span class="w-px h-6 bg-white/10 mx-1"></span>

            <button class="btn-ghost tool-btn" type="button" onclick="applyTextFormat('align-left')" title="Align left" data-cmd="align-left"><i class="ri-align-left"></i></button>
            <button class="btn-ghost tool-btn" type="button" onclick="applyTextFormat('align-center')" title="Align center" data-cmd="align-center"><i class="ri-align-center"></i></button>
            <button class="btn-ghost tool-btn" type="button" onclick="applyTextFormat('align-right')" title="Align right" data-cmd="align-right"><i class="ri-align-right"></i></button>
            <button class="btn-ghost tool-btn" type="button" onclick="applyTextFormat('align-justify')" title="Justify" data-cmd="align-justify"><i class="ri-align-justify"></i></button>

            <span class="w-px h-6 bg-white/10 mx-1"></span>

            <button class="btn-ghost tool-btn" type="button" onclick="applyTextFormat('blockquote')" title="Blockquote" data-cmd="blockquote"><i class="ri-double-quotes-l"></i></button>

            <button class="btn-ghost tool-btn" type="button" onclick="applyTextFormat('createLink')" title="Insert link" data-cmd="link"><i class="ri-link"></i></button>
            <button class="btn-ghost tool-btn" type="button" onclick="applyTextFormat('separator')" title="Separator" data-cmd="separator"><i class="ri-separator"></i></button>
            <button class="btn-ghost tool-btn" type="button" onclick="applyTextFormat('table')" title="Insert table" data-cmd="table"><i class="ri-table-line"></i></button>

            <span class="w-px h-6 bg-white/10 mx-1"></span>

            <button class="btn-ghost tool-btn" type="button" onclick="applyTextFormat('dir-rtl')" title="RTL" data-cmd="rtl"><i class="ri-arrow-right-line"></i></button>
            <button class="btn-ghost tool-btn" type="button" onclick="applyTextFormat('dir-ltr')" title="LTR" data-cmd="ltr"><i class="ri-arrow-left-line"></i></button>
          </div>
        </div>
      </div>

      <div class="article-editor-wrapper">
        <div class="glass rounded-xl mb-4 article-main-column">
          <div class="editor-white-box">
            ${previewMode ? `
              <div class="preview-mode">
                ${content}
              </div>
            ` : `
              <div 
                id="article-editor-content" 
                class="w-full min-h-[400px] sm:min-h-[520px] prose max-w-none text-sm outline-none" 
                contenteditable="true" 
                oninput="state.articleEditor = this.innerHTML; saveToHistory(this); scheduleAutoSave()" 
                onkeyup="updateActiveTool()"
                onmouseup="updateActiveTool()"
                onpaste="setTimeout(() => { updateEditorState(); saveToHistory(this); updateActiveTool(); }, 50)"
                spellcheck="true" 
                dir="rtl"
              >${content}</div>
            `}
          </div>
        </div>

        <!-- تنظیمات سئو پیشرفته -->
        <div class="glass rounded-xl p-5 mt-6">
          <h3 class="text-sm font-bold mb-3 flex items-center gap-2">
            <i class="ri-search-line text-lg"></i> تنظیمات پیشرفته سئو
          </h3>
          
          <div class="space-y-4">
            <!-- بخش ۱: اطلاعات اصلی -->
            <div class="glass p-4 rounded-lg">
              <h4 class="text-xs font-semibold text-white/70 mb-3">اطلاعات اصلی</h4>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label for="adm-f10" class="block text-xs text-white/70 mb-1">عنوان سئو (Title)</label>
                  <input type="text" class="input-style w-full text-sm" value="${escapeHtml(seo.title || '')}" placeholder="حداکثر ۶۰ کاراکتر" maxlength="60" oninput="updateSeoField('title', this.value)" id="adm-f10">
                  <p class="text-[10px] text-white/60 mt-1">${(seo.title || '').length}/60 کاراکتر</p>
                </div>
                <div>
                  <label for="adm-f11" class="block text-xs text-white/70 mb-1">توضیحات متا (Meta Description)</label>
                  <textarea class="input-style w-full text-sm" rows="2" placeholder="حداکثر ۱۶۰ کاراکتر" maxlength="160" oninput="updateSeoField('description', this.value)" id="adm-f11">${escapeHtml(seo.description || '')}</textarea>
                  <p class="text-[10px] text-white/60 mt-1">${(seo.description || '').length}/160 کاراکتر</p>
                </div>
                <div>
                  <label for="adm-f12" class="block text-xs text-white/70 mb-1">کلمات کلیدی (Keywords)</label>
                  <input type="text" class="input-style w-full text-sm" value="${escapeHtml(seo.keywords || '')}" placeholder="مثال: گوشی, موبایل, شیائومی" oninput="updateSeoField('keywords', this.value)" id="adm-f12">
                </div>
                <div>
                  <label for="adm-f13" class="block text-xs text-white/70 mb-1">آدرس یکتا (URL Slug)</label>
                  <input type="text" class="input-style w-full text-sm" value="${escapeHtml(seo.slug || '')}" placeholder="example-product" dir="ltr" oninput="updateSeoField('slug', this.value)" id="adm-f13">
                </div>
              </div>
            </div>

            <!-- بخش ۲: تنظیمات پیشرفته -->
            <div class="glass p-4 rounded-lg">
              <h4 class="text-xs font-semibold text-white/70 mb-3">تنظیمات پیشرفته</h4>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label for="adm-f14" class="block text-xs text-white/70 mb-1">آدرس کنونیکال (Canonical)</label>
                  <input type="url" class="input-style w-full text-sm" value="${escapeHtml(seo.canonical || '')}" placeholder="https://example.com/product" dir="ltr" oninput="updateSeoField('canonical', this.value)" id="adm-f14">
                </div>
                <div>
                  <label for="adm-f15" class="block text-xs text-white/70 mb-1">دستورالعمل روبات‌ها (Robots)</label>
                  <select class="input-style w-full text-sm" onchange="updateSeoField('robots', this.value)" id="adm-f15">
                    <option value="index,follow" ${seo.robots === 'index,follow' ? 'selected' : ''}>index, follow (پیش‌فرض)</option>
                    <option value="noindex,follow" ${seo.robots === 'noindex,follow' ? 'selected' : ''}>noindex, follow</option>
                    <option value="index,nofollow" ${seo.robots === 'index,nofollow' ? 'selected' : ''}>index, nofollow</option>
                    <option value="noindex,nofollow" ${seo.robots === 'noindex,nofollow' ? 'selected' : ''}>noindex, nofollow</option>
                  </select>
                </div>
              </div>
            </div>

            <!-- بخش ۳: شبکه‌های اجتماعی -->
            <div class="glass p-4 rounded-lg">
              <h4 class="text-xs font-semibold text-white/70 mb-3">شبکه‌های اجتماعی</h4>
              
              <div class="mb-3">
                <h5 class="text-xs text-white/60 mb-2">Open Graph (فیسبوک، لینکدین)</h5>
                <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label for="adm-f16" class="block text-xs text-white/70 mb-1">عنوان OG</label>
                    <input type="text" class="input-style w-full text-sm" value="${escapeHtml(seo.og_title || '')}" placeholder="عنوان اختصاصی" oninput="updateSeoField('og_title', this.value)" id="adm-f16">
                  </div>
                  <div>
                    <label for="adm-f17" class="block text-xs text-white/70 mb-1">توضیحات OG</label>
                    <input type="text" class="input-style w-full text-sm" value="${escapeHtml(seo.og_description || '')}" placeholder="توضیحات اختصاصی" oninput="updateSeoField('og_description', this.value)" id="adm-f17">
                  </div>
                  <div>
                    <label for="adm-f18" class="block text-xs text-white/70 mb-1">اسلاگ OG</label>
                    <input type="text" class="input-style w-full text-sm" value="${escapeHtml(seo.og_slug || '')}" placeholder="آدرس اختصاصی" dir="ltr" oninput="updateSeoField('og_slug', this.value)" id="adm-f18">
                  </div>
                </div>
              </div>

              <div>
                <h5 class="text-xs text-white/60 mb-2">Twitter Card</h5>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label for="adm-f19" class="block text-xs text-white/70 mb-1">عنوان توییتر</label>
                    <input type="text" class="input-style w-full text-sm" value="${escapeHtml(seo.twitter_title || '')}" placeholder="عنوان اختصاصی" oninput="updateSeoField('twitter_title', this.value)" id="adm-f19">
                  </div>
                  <div>
                    <label for="adm-f20" class="block text-xs text-white/70 mb-1">توضیحات توییتر</label>
                    <input type="text" class="input-style w-full text-sm" value="${escapeHtml(seo.twitter_description || '')}" placeholder="توضیحات اختصاصی" oninput="updateSeoField('twitter_description', this.value)" id="adm-f20">
                  </div>
                </div>
              </div>
            </div>

            <!-- بخش ۴: ریدایرکت و اسکیما -->
            <div class="glass p-4 rounded-lg">
              <h4 class="text-xs font-semibold text-white/70 mb-3">ریدایرکت و اسکیما</h4>
              <div class="grid grid-cols-1 gap-3">
                <div>
                  <label for="adm-f21" class="block text-xs text-white/70 mb-1">ریدایرکت ۳۰۱ (آدرس قدیمی)</label>
                  <input type="url" class="input-style w-full text-sm" value="${escapeHtml(seo.redirect_old_url || '')}" placeholder="/old-product" dir="ltr" oninput="updateSeoField('redirect_old_url', this.value)" id="adm-f21">
                  <p class="text-[10px] text-white/60 mt-1">آدرس قدیمی به این آدرس جدید هدایت می‌شود</p>
                </div>
                <div>
                  <label for="adm-f22" class="block text-xs text-white/70 mb-1">اسکیمای JSON-LD (تولید خودکار)</label>
                  <textarea class="input-style w-full text-sm" rows="3" readonly placeholder="اسکیما به صورت خودکار تولید می‌شود" id="adm-f22">${escapeHtml(seo.schema_json || '')}</textarea>
                  <button class="btn-ghost text-xs px-3 py-1 rounded-lg mt-1" onclick="generateSchemaJson()">تولید مجدد اسکیما</button>
                </div>
              </div>
            </div>

            <div class="flex justify-end">
              <button class="btn-primary px-6 py-3 rounded-xl text-sm font-semibold" onclick="saveSeoSettings()">ذخیره تنظیمات سئو</button>
            </div>
          </div>
        </div>
      </div>
    </div>
    ${renderAdminVideoPreviewModal()}
  `;
}

// ---------- Attach controls after render ----------
(function ensureAttachAfterRender() {
  try {
    const obs = new MutationObserver(() => {
      const editor = document.getElementById('article-editor-content');
      if (editor && window.__articleEditor && !window.__articleEditor.previewMode) { 
        if (window.__applyIconFallback) window.__applyIconFallback(editor); 
        updateActiveTool();
      }
    });
    if (document.body) {
      obs.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) {}
})();

// ---------- Update editor state ----------
function updateEditorState() { 
  const editor = document.getElementById("article-editor-content"); 
  if (!editor) return; 
  state.articleEditor = editor.innerHTML; 
}

// ========== EXPOSE FUNCTIONS GLOBALLY ==========
window.undo = undo;
window.redo = redo;
window.togglePreview = togglePreview;
window.saveToHistory = saveToHistory;
window.scheduleAutoSave = scheduleAutoSave;
window.openTableModal = openTableModal;
window.openLinkModal = openLinkModal;
window.applyTextFormat = applyTextFormat;
window.openArticleEditor = openArticleEditor;
window.renderArticleEditor = renderArticleEditor;
window.updateEditorState = updateEditorState;
window.saveArticleOnly = saveArticleOnly;
window.saveArticleFromEditor = saveArticleFromEditor;
window.updateActiveTool = updateActiveTool;
window.changeTextSize = changeTextSize;
window.setTextSize = setTextSize;
window.insertSeparator = insertSeparator;
window.updateSeoField = updateSeoField;
window.saveSeoSettings = saveSeoSettings;
window.generateSchemaJson = generateSchemaJson;
window.openVideoPlayer = openVideoPlayer;
window.closeVideoPlayer = closeVideoPlayer;
window.handleMainImageFiles = handleMainImageFiles;
window.handleGalleryFiles = handleGalleryFiles;
window.removeGalleryItem = removeGalleryItem;
window.renderProductModalOnly = renderProductModalOnly;
window.confirmDeleteProduct = confirmDeleteProduct;
window.confirmDeleteProductFromModal = confirmDeleteProductFromModal;
window.clearProductDraft = clearProductDraft;
window.setProductFilterCategory = setProductFilterCategory;
window.renderAdminProductsEditor = renderAdminProductsEditor;
window.renderProductModal = renderProductModal;

// ---------- End of file ----------

// ═══════════════════════════════════════════════════════════════
// DATABASE EXPORT PANEL
// ═══════════════════════════════════════════════════════════════

function showDbExportPanel() {
  state.confirmModal = {
    type: 'db-export',
    title: '🗄️ مدیریت دیتابیس',
    icon: '🗄️',
    message: `
      <div class="space-y-4 text-sm">
        <p class="text-white/70">داده‌های فروشگاه را به فرمت‌های مختلف دریافت کنید:</p>

        <div class="grid grid-cols-2 gap-3">
          <button type="button" onclick="downloadDbSQL()" 
            class="glass rounded-xl p-4 hover:bg-white/10 transition-colors text-center">
            <div class="text-2xl mb-2">🗃️</div>
            <div class="font-semibold">دانلود SQL</div>
            <div class="text-xs text-white/50 mt-1">قابل import در phpMyAdmin</div>
          </button>
          <button type="button" onclick="downloadDbJSON()"
            class="glass rounded-xl p-4 hover:bg-white/10 transition-colors text-center">
            <div class="text-2xl mb-2">📋</div>
            <div class="font-semibold">دانلود JSON</div>
            <div class="text-xs text-white/50 mt-1">فرمت استاندارد</div>
          </button>
        </div>

        <div class="glass rounded-xl p-4">
          <div class="font-semibold mb-3">📊 آمار دیتابیس:</div>
          <div id="db-stats-container" class="space-y-2">
            <div class="text-white/50 text-xs animate-pulse">در حال بارگذاری...</div>
          </div>
        </div>

        <div class="glass rounded-xl p-4 bg-blue-500/10 border border-blue-500/20">
          <div class="font-semibold text-blue-300 mb-2">🔗 اتصال به MySQL</div>
          <p class="text-xs text-white/60">برای اتصال به MySQL واقعی، فایل <code class="text-violet-300">api/db.php</code> را روی سرور قرار دهید و در <code class="text-violet-300">arya_db.js</code> مقدار <code class="text-violet-300">USE_BACKEND = true</code> کنید.</p>
        </div>

        <div class="glass rounded-xl p-4 bg-emerald-500/10 border border-emerald-500/20">
          <div class="font-semibold text-emerald-300 mb-2">📥 آموزش phpMyAdmin</div>
          <ol class="text-xs text-white/60 space-y-1 list-decimal list-inside">
            <li>فایل SQL را دانلود کنید</li>
            <li>وارد phpMyAdmin شوید</li>
            <li>یک دیتابیس جدید بسازید</li>
            <li>تب Import را بزنید</li>
            <li>فایل SQL را آپلود کنید</li>
          </ol>
        </div>
      </div>
    `,
    confirmText: 'بستن',
    confirmClass: 'btn-ghost',
    onConfirm: () => { state.confirmModal = null; render(); }
  };
  render();

  // Load DB stats after render — server counts are authoritative
  setTimeout(async () => {
    const container = document.getElementById('db-stats-container');
    if (!container) return;
    try {
      let stats = state.adminOverview || null;
      if (!stats && window.API) {
        try { stats = await API.admin.overview(); } catch (e) { stats = null; }
      }
      if (stats) {
        const icons = { products:'📦', orders:'🛒', users:'👥', categories:'🗂️', tickets:'💬', reviews:'⭐', admins:'⚙️' };
        const labels = { products:'محصولات', orders:'سفارشات', users:'کاربران', categories:'دسته‌بندی‌ها', tickets:'تیکت‌ها', reviews:'نظرات', admins:'مدیران' };
        container.innerHTML = Object.keys(labels).map(k => `
          <div class="flex items-center justify-between text-xs">
            <span class="flex items-center gap-2"><span>${icons[k]}</span><span>${labels[k]}</span></span>
            <span class="font-bold text-violet-400">${Number(stats[k] || 0)} رکورد</span>
          </div>
        `).join('');
        return;
      }
      container.innerHTML = '<p class="text-xs text-white/50">آمار سرور در دسترس نیست.</p>';
    } catch (e) {
      if (container) container.innerHTML = '<p class="text-xs text-white/50">خطا در بارگذاری آمار</p>';
    }
  }, 200);
}

async function downloadDbSQL() {
  toast('در حال آماده‌سازی فایل SQL...', 'info');
  try {
    let sql;
    if (window.AryaDB) {
      await AryaDB.syncState();
      sql = await AryaDB.exportToSQL();
    } else {
      sql = _generateBasicSQL();
    }
    const blob = new Blob([sql], { type: 'application/sql' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'arya_store_' + new Date().toISOString().slice(0,10) + '.sql';
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast('✅ فایل SQL دانلود شد');
  } catch(e) {
    toast('خطا: ' + e.message, 'error');
  }
}

async function downloadDbJSON() {
  toast('در حال آماده‌سازی فایل JSON...', 'info');
  try {
    let data;
    if (window.AryaDB) {
      await AryaDB.syncState();
      data = await AryaDB.exportToJSON();
    } else {
      data = JSON.stringify({
        products: state.products || [],
        orders: state.orders || [],
        categories: state.categories || [],
        tickets: state.tickets || [],
        reviews: state.reviews || [],
        users: (() => { try { return JSON.parse(localStorage.getItem('arya_users_v1')||'[]').map(u => { const c={...u}; delete c.passwordHash; return c; }); } catch { return []; } })(),
      }, null, 2);
    }
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'arya_store_' + new Date().toISOString().slice(0,10) + '.json';
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast('✅ فایل JSON دانلود شد');
  } catch(e) {
    toast('خطا: ' + e.message, 'error');
  }
}

function _generateBasicSQL() {
  const esc = v => v == null ? 'NULL' : `'${String(v).replace(/\\/g,'\\\\').replace(/'/g,"''").replace(/\n/g,'\\n')}'`;
  let sql = `-- AryaStore Export\n-- ${new Date().toISOString()}\nSET NAMES utf8mb4;\n\n`;

  // Products
  sql += `CREATE TABLE IF NOT EXISTS \`products\` (\n  \`id\` VARCHAR(64) PRIMARY KEY,\n  \`title\` VARCHAR(500),\n  \`price\` DECIMAL(18,0),\n  \`stock\` INT,\n  \`category\` VARCHAR(64),\n  \`description\` TEXT,\n  \`image\` TEXT,\n  \`article\` LONGTEXT,\n  \`created_at\` DATETIME\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;\n\n`;
  const prods = state.products || [];
  if (prods.length) {
    sql += `INSERT INTO \`products\` (\`id\`,\`title\`,\`price\`,\`stock\`,\`category\`,\`description\`,\`image\`,\`created_at\`) VALUES\n`;
    sql += prods.map(p => `(${esc(p.id)},${esc(p.title)},${esc(p.price)},${esc(p.stock)},${esc(p.category)},${esc(p.description)},${esc(p.image||p.main_image)},${esc(p.created_at)})`).join(',\n') + ';\n\n';
  }

  // Orders
  sql += `CREATE TABLE IF NOT EXISTS \`orders\` (\n  \`id\` VARCHAR(64) PRIMARY KEY,\n  \`user_name\` VARCHAR(255),\n  \`user_phone\` VARCHAR(20),\n  \`address\` TEXT,\n  \`items\` LONGTEXT,\n  \`total\` DECIMAL(18,0),\n  \`status\` VARCHAR(50),\n  \`created_at\` DATETIME\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;\n\n`;
  const ords = state.orders || [];
  if (ords.length) {
    sql += `INSERT INTO \`orders\` (\`id\`,\`user_name\`,\`user_phone\`,\`address\`,\`items\`,\`total\`,\`status\`,\`created_at\`) VALUES\n`;
    sql += ords.map(o => `(${esc(o.id)},${esc(o.user_name)},${esc(o.user_phone)},${esc(o.address)},${esc(JSON.stringify(o.items||[]))},${esc(o.total)},${esc(o.status)},${esc(o.created_at)})`).join(',\n') + ';\n\n';
  }

  return sql;
}

window.showDbExportPanel = showDbExportPanel;
window.downloadDbSQL = downloadDbSQL;
window.downloadDbJSON = downloadDbJSON;

// ═══════════════════════════════════════════════════════════════
// مدیریت کاربران مدیر (جایگزین ثبت‌نام عمومی حذف‌شده)
// این بخش با api.php (admin.admins / admin.admins.create / update / delete) کار می‌کند
// در ارتباط است. فقط مدیرِ از قبل واردشده می‌تواند حساب مدیر جدید بسازد؛
// هیچ فرم ثبت‌نام عمومی‌ای در سایت وجود ندارد.
// ═══════════════════════════════════════════════════════════════

state.adminUsersList = state.adminUsersList || [];
state.adminUsersLoading = state.adminUsersLoading || false;
state.adminUserFormOpen = state.adminUserFormOpen || false;

async function loadAdminUsersList() {
  state.adminUsersLoading = true;
  render();
  try {
    const data = await API.admin.admins();
    state.adminUsersList = (data && data.admins) || [];
  } catch (e) {
    toast('ارتباط با سرور برقرار نشد', 'error');
  }
  state.adminUsersLoading = false;
  render();
}

function renderAdminUsersManagement() {
  if (!state._adminUsersLoaded) {
    state._adminUsersLoaded = true;
    loadAdminUsersList();
  }

  const list = state.adminUsersList || [];

  return `
    <div class="flex items-center justify-between mb-6 flex-wrap gap-3">
      <h1 class="text-2xl font-black">کاربران مدیر</h1>
      <div class="flex gap-2">
        <button onclick="loadAdminUsersList()" type="button" class="btn-ghost px-4 py-2.5 rounded-xl text-sm">🔄 بروزرسانی</button>
        <button onclick="state.adminUserFormOpen = !state.adminUserFormOpen; render()" type="button" class="btn-primary px-5 py-2.5 rounded-xl text-sm font-bold">
          ${state.adminUserFormOpen ? 'بستن فرم' : '+ حساب مدیر جدید'}
        </button>
      </div>
    </div>

    <div class="glass rounded-xl p-3 mb-5 text-xs text-white/50">
      ℹ️ حساب‌های مدیر فقط از همین بخش (یا مستقیماً از phpMyAdmin) قابل ایجاد هستند.
      هیچ فرم ثبت‌نام عمومی‌ای در سایت وجود ندارد.
    </div>

    ${state.adminUserFormOpen ? `
      <div class="glass rounded-2xl p-5 mb-6">
        <form onsubmit="submitNewAdminUser(event)" class="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div>
            <label for="adm-name" class="block text-white/70 mb-1">نام</label>
            <input name="name" class="input-style w-full" required id="adm-name">
          </div>
          <div>
            <label for="adm-email" class="block text-white/70 mb-1">ایمیل</label>
            <input name="email" type="email" class="input-style w-full" dir="ltr" required id="adm-email">
          </div>
          <div>
            <label for="adm-phone" class="block text-white/70 mb-1">شماره موبایل</label>
            <input name="phone" class="input-style w-full" dir="ltr" placeholder="09123456789" id="adm-phone">
          </div>
          <div>
            <label for="adm-password" class="block text-white/70 mb-1">رمز عبور (حداقل ۸ کاراکتر)</label>
            <input name="password" type="password" class="input-style w-full" required minlength="8" id="adm-password">
          </div>
          <div class="md:col-span-2">
            <label for="adm-two-factor-password" class="block text-white/70 mb-1">رمز دومرحله‌ای (اختیاری — اگر خالی بماند، غیرفعال است)</label>
            <input name="two_factor_password" type="password" class="input-style w-full" placeholder="خالی = بدون تایید دومرحله‌ای" id="adm-two-factor-password">
          </div>
          <div>
            <label for="adm-role" class="block text-xs text-white/60 mb-1">نقش</label>
            <select name="role" class="input-style w-full" id="adm-role">
              <option value="admin">مدیر</option>
              <option value="support">پشتیبانی</option>
            </select>
          </div>
          <div class="md:col-span-2 flex gap-3">
            <button type="submit" class="btn-primary px-6 py-3 rounded-xl font-bold">ایجاد حساب</button>
          </div>
        </form>
      </div>
    ` : ''}

    <div class="glass rounded-2xl overflow-x-auto">
      ${state.adminUsersLoading ? `
        <div class="p-10 text-center text-white/50">در حال بارگذاری...</div>
      ` : list.length === 0 ? `
        <div class="p-10 text-center text-white/50">حساب مدیری یافت نشد.</div>
      ` : `
        <table class="w-full text-sm">
          <thead>
            <tr class="text-white/50 text-right border-b border-white/10">
              <th class="p-3">نام</th><th class="p-3">ایمیل</th><th class="p-3">موبایل</th>
              <th class="p-3">نقش</th><th class="p-3">دومرحله‌ای</th><th class="p-3">عملیات</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(u => `
              <tr class="border-b border-white/5 hover:bg-white/5">
                <td class="p-3">${escapeHtml(u.name || '')}</td>
                <td class="p-3 text-white/60">${escapeHtml(u.email || '')}</td>
                <td class="p-3 text-white/60">${escapeHtml(u.phone || '-')}</td>
                <td class="p-3">${u.role === 'superadmin' ? '👑 مدیر اصلی' : 'مدیر'}</td>
                <td class="p-3">${Number(u.two_factor_enabled) === 1 ? '✅ فعال' : '—'}</td>
                <td class="p-3">
                  <div class="flex gap-2">
                    <button onclick="openEditAdminUserModal('${u.id}')" type="button" class="btn-ghost px-3 py-1.5 rounded-lg text-xs">ویرایش</button>
                    <button onclick="deleteAdminUserConfirm('${u.id}', '${(u.name || '').replace(/'/g, '')}')" type="button" class="btn-ghost text-rose-400 px-3 py-1.5 rounded-lg text-xs">حذف</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `}
    </div>
  `;
}

async function submitNewAdminUser(event) {
  event.preventDefault();
  const f = event.target;
  // NOTE: f.name is the <form>'s own attribute — read inputs via f.elements.
  const el = (n) => (f.elements && f.elements[n] ? f.elements[n] : null);
  const val = (n) => (el(n) && typeof el(n).value === 'string' ? el(n).value.trim() : '');

  const payload = {
    name: val('name'),
    email: val('email'),
    phone: val('phone'),
    password: el('password') ? el('password').value : '',
    role: val('role') || 'admin',
    secondaryPassword: el('two_factor_password') ? el('two_factor_password').value : ''
  };

  try {
    await API.admin.createAdmin(payload);
    toast('✅ حساب مدیر جدید ایجاد شد');
    state.adminUserFormOpen = false;
    loadAdminUsersList();
  } catch (e) {
    toast(e.message || 'ایجاد حساب ناموفق بود', 'error');
  }
}

function openEditAdminUserModal(id) {
  const u = (state.adminUsersList || []).find(x => x.id === id);
  if (!u) return;

  state.confirmModal = {
    title: 'ویرایش حساب مدیر',
    icon: '✏️',
    message: `
      <div class="space-y-3 text-right text-sm">
        <div>
          <label for="edit-admin-name" class="block text-white/60 mb-1 text-xs">نام</label>
          <input id="edit-admin-name" class="input-style w-full" value="${escapeHtml(u.name || '')}">
        </div>
        <div>
          <label for="edit-admin-phone" class="block text-white/60 mb-1 text-xs">شماره موبایل</label>
          <input id="edit-admin-phone" class="input-style w-full" dir="ltr" value="${escapeHtml(u.phone || '')}">
        </div>
        <div>
          <label for="edit-admin-password" class="block text-white/60 mb-1 text-xs">رمز عبور جدید (اختیاری)</label>
          <input id="edit-admin-password" type="password" class="input-style w-full" placeholder="خالی = بدون تغییر">
        </div>
        <div>
          <label for="edit-admin-2fa" class="block text-white/60 mb-1 text-xs">رمز دومرحله‌ای (خالی = غیرفعال کردن)</label>
          <input id="edit-admin-2fa" type="password" class="input-style w-full" placeholder="خالی بگذارید یا مقدار جدید">
        </div>
      </div>
    `,
    confirmText: 'ذخیره',
    confirmClass: 'btn-primary',
    onConfirm: () => saveEditedAdminUser(id)
  };
  render();
}

async function saveEditedAdminUser(id) {
  const nameEl = document.getElementById('edit-admin-name');
  const phoneEl = document.getElementById('edit-admin-phone');
  const passEl = document.getElementById('edit-admin-password');
  const tfaEl = document.getElementById('edit-admin-2fa');

  const payload = { id: id };
  if (nameEl && nameEl.value.trim()) payload.name = nameEl.value.trim();
  if (phoneEl && phoneEl.value.trim()) payload.phone = phoneEl.value.trim();
  if (passEl && passEl.value) payload.password = passEl.value;
  // Empty means "disable the second factor" on the server as well.
  if (tfaEl) payload.secondaryPassword = tfaEl.value || '';

  try {
    await API.admin.updateAdmin(payload);
    state.confirmModal = null;
    toast('✅ حساب بروزرسانی شد');
    loadAdminUsersList();
  } catch (e) {
    state.confirmModal = null;
    toast(e.message || 'ویرایش ناموفق بود', 'error');
    render();
  }
}

function deleteAdminUserConfirm(id, name) {
  state.confirmModal = {
    title: 'حذف حساب مدیر',
    icon: '🗑️',
    message: `آیا از حذف حساب «${escapeHtml(name)}» مطمئن هستید؟`,
    confirmText: 'حذف',
    confirmClass: 'btn-danger',
    onConfirm: async () => {
      try {
        await API.admin.deleteAdmin(id);
        state.confirmModal = null;
        toast('حساب حذف شد');
        loadAdminUsersList();
      } catch (e) {
        state.confirmModal = null;
        toast(e.message || 'حذف ناموفق بود', 'error');
        render();
      }
    }
  };
  render();
}

window.loadAdminUsersList = loadAdminUsersList;
window.renderAdminUsersManagement = renderAdminUsersManagement;
window.submitNewAdminUser = submitNewAdminUser;
window.openEditAdminUserModal = openEditAdminUserModal;
window.saveEditedAdminUser = saveEditedAdminUser;
window.deleteAdminUserConfirm = deleteAdminUserConfirm;