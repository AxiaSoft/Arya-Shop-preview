// ═══════════════════════════════════════════════════════════════
// HOME PAGE (ری‌دیزاین‌شده - همان استایل سایت با انیمیشن و جزئیات بیشتر)
// File: assets/js/pages.js
// ═══════════════════════════════════════════════════════════════

// زمان پایان پیشنهادهای ویژه امروز (تا پایان روز جاری) — فقط یک‌بار محاسبه می‌شود
function getHomeDealsDeadline() {
  if (!state.homeDealsEndsAt) {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    state.homeDealsEndsAt = end.getTime();
  }
  return state.homeDealsEndsAt;
}

function formatCountdownPart(n) {
  return String(Math.max(0, n)).padStart(2, '0');
}

function renderHomeCountdownHTML() {
  const remaining = Math.max(0, getHomeDealsDeadline() - Date.now());
  const h = Math.floor(remaining / 3600000);
  const m = Math.floor((remaining % 3600000) / 60000);
  const s = Math.floor((remaining % 60000) / 1000);
  return `
    <span class="bg-black/30 rounded-lg px-2 py-1 font-mono">${formatCountdownPart(h)}</span>
    <span class="opacity-60">:</span>
    <span class="bg-black/30 rounded-lg px-2 py-1 font-mono">${formatCountdownPart(m)}</span>
    <span class="opacity-60">:</span>
    <span class="bg-black/30 rounded-lg px-2 py-1 font-mono">${formatCountdownPart(s)}</span>
  `;
}

function startHomeCountdownTimer() {
  if (state._homeCountdownInterval) {
    clearInterval(state._homeCountdownInterval);
    state._homeCountdownInterval = null;
  }
  const el = document.getElementById('home-deals-countdown');
  if (!el) return; // این بخش در صفحه فعلی وجود ندارد
  state._homeCountdownInterval = setInterval(() => {
    const target = document.getElementById('home-deals-countdown');
    if (!target) {
      clearInterval(state._homeCountdownInterval);
      state._homeCountdownInterval = null;
      return;
    }
    target.innerHTML = renderHomeCountdownHTML();
  }, 1000);
}
window.startHomeCountdownTimer = startHomeCountdownTimer;

// درصد «فروخته‌شده» برای نوار فوریت (بر اساس نسبت فروش به موجودی، با کف مشخص برای جذابیت بصری)
function estimateSoldPercent(p) {
  const sold = Number(p.sales) || 0;
  const stock = Number(p.stock) || 0;
  const total = sold + stock;
  if (total <= 0) return 35;
  const pct = Math.round((sold / total) * 100);
  return Math.min(96, Math.max(18, pct));
}

function scrollDealsCarousel(dir) {
  const el = document.getElementById('home-deals-track');
  if (!el) return;
  el.scrollBy({ left: dir * 320, behavior: 'smooth' });
}
window.scrollDealsCarousel = scrollDealsCarousel;

function renderHomePage() {
  const IMAGE_BASE = 'assets/img/photo/';

  const discountedProducts = (state.products || [])
    .filter(p => p.original_price && p.original_price > p.price)
    .slice(0, 10);

  const aboutBlocks = Array.isArray(state.aboutBlocks)
    ? state.aboutBlocks
    : [
        {
          id: 'about1',
          title: 'مجموعه آکسیاسافت',
          text: 'ما در آکسیاسافت روی ساخت فروشگاه‌های مدرن، سریع و امن تمرکز کرده‌ایم تا تجربه خرید لذت‌بخشی بسازیم.',
          image: 'p1.png'
        },
        {
          id: 'about2',
          title: 'تجربه کاربری ممتاز',
          text: 'طراحی رابط کاربری و تجربه کاربری در اولویت ماست تا کاربران بدون سردرگمی به هدف خود برسند.',
          image: 'p2.png'
        },
        {
          id: 'about3',
          title: 'پشتیبانی و توسعه مداوم',
          text: 'سیستم‌ها به صورت مداوم به‌روزرسانی می‌شوند تا همیشه در بالاترین سطح کیفیت و امنیت باقی بمانند.',
          image: 'p3.png'
        }
      ];

  setTimeout(startHomeCountdownTimer, 0);

  return `
    ${renderHeader()}
    
    <main id="main-content" class="overflow-x-hidden">
      
      <!-- Hero Section -->
      <section class="relative overflow-hidden">
        <div class="bg-hero-gradient py-20 lg:py-32 rounded-b-[4rem] lg:rounded-b-[6rem] relative">
          <div class="absolute inset-0 bg-black/20"></div>

          <!-- عناصر تزئینی شناور -->
          <div class="absolute -top-10 right-10 w-40 h-40 rounded-full bg-white/10 blur-3xl animate-float" style="animation-duration:6s"></div>
          <div class="absolute bottom-0 left-10 w-56 h-56 rounded-full bg-violet-400/10 blur-3xl animate-float" style="animation-duration:8s;animation-delay:1s"></div>
          <div class="absolute top-1/3 left-1/4 w-24 h-24 rounded-full bg-cyan-300/10 blur-2xl animate-pulse-slow"></div>

          <div class="max-w-7xl mx-auto px-4 lg:px-8 text-center relative z-10">
            <div class="inline-flex items-center gap-2 glass px-4 py-1.5 rounded-full text-xs lg:text-sm mb-6 animate-fade-up">
              <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>فروشگاه آنلاین معتبر و امن</span>
            </div>

            <h1 class="text-4xl md:text-5xl lg:text-7xl font-black mb-6 animate-fade-up">
              ${config.hero_title}
            </h1>

            <p class="text-lg lg:text-xl text-white/90 mb-10 max-w-2xl mx-auto animate-fade-up" style="animation-delay:0.1s">
              ${config.hero_subtitle}
            </p>

            <div class="flex flex-col sm:flex-row gap-4 justify-center animate-fade-up" style="animation-delay:0.2s">
              <button onclick="goTo('shop')" class="btn-primary px-10 py-5 rounded-2xl font-bold text-lg flex items-center gap-3 hover:scale-105 transition-transform">
                <span>🛍️</span>
                <span>شروع خرید</span>
              </button>
            </div>

            <div class="flex flex-wrap items-center justify-center gap-3 lg:gap-6 mt-10 animate-fade-up" style="animation-delay:0.3s">
              <div class="flex items-center gap-2 text-white/80 text-xs lg:text-sm">
                <span class="text-lg">🚚</span><span>ارسال سریع سراسری</span>
              </div>
              <span class="w-1 h-1 rounded-full bg-white/30 hidden sm:block"></span>
              <div class="flex items-center gap-2 text-white/80 text-xs lg:text-sm">
                <span class="text-lg">🔒</span><span>پرداخت ۱۰۰٪ امن</span>
              </div>
              <span class="w-1 h-1 rounded-full bg-white/30 hidden sm:block"></span>
              <div class="flex items-center gap-2 text-white/80 text-xs lg:text-sm">
                <span class="text-lg">⭐</span><span>رضایت مشتریان</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Features Section -->
      <section id="features" class="py-8 lg:py-12">
        <div class="max-w-7xl mx-auto px-4 lg:px-8">
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6">

            ${[
              { icon: '🚚', title: 'ارسال رایگان', desc: 'سفارش بالای ۵۰۰ هزار' },
              { icon: '✅', title: 'ضمانت اصالت', desc: 'تضمین کیفیت کالا' },
              { icon: '💳', title: 'پرداخت امن', desc: 'درگاه معتبر بانکی' },
              { icon: '💬', title: 'پشتیبانی ۲۴/۷', desc: 'همیشه در کنار شما' },
            ].map((f, i) => `
              <div class="glass rounded-2xl p-5 lg:p-7 text-center card group animate-fade" style="animation-delay:${i * 0.1}s">
                <div class="text-4xl lg:text-5xl mb-3 inline-block transition-transform duration-300 group-hover:scale-125 group-hover:-rotate-6">${f.icon}</div>
                <h3 class="font-bold text-sm lg:text-base mb-1">${f.title}</h3>
                <p class="text-white/50 text-xs lg:text-sm">${f.desc}</p>
              </div>
            `).join('')}

          </div>
        </div>
      </section>

      <!-- Categories Section -->
      <section class="py-12 lg:py-16">
        <div class="max-w-7xl mx-auto px-4 lg:px-8">

          <div class="text-center mb-10 animate-fade-up">
            <h2 class="text-2xl lg:text-3xl font-black mb-3">دسته‌بندی محصولات</h2>
            <p class="text-white/60">انتخاب بر اساس نیاز شما</p>
          </div>

          <div class="grid grid-cols-3 md:grid-cols-6 gap-4">
            ${(state.categories || [])
              .map(
                (cat, i) => `
              <button 
                onclick="state.productFilter.category='${utils.escapeHtml(cat.id)}'; goTo('shop')"
                class="glass rounded-2xl p-5 lg:p-6 text-center card animate-fade hover:shadow-lg hover:shadow-violet-500/10 transition-shadow group"
                style="animation-delay:${i * 0.06}s"
              >
                ${cat.icon ? `<div class="text-2xl lg:text-3xl mb-2 transition-transform group-hover:scale-110">${utils.escapeHtml(cat.icon || "")}</div>` : ''}
                <h3 class="font-semibold text-xs lg:text-sm">${utils.escapeHtml(cat.title)}</h3>
              </button>
            `
              )
              .join('')}
          </div>

        </div>
      </section>

      <!-- Flash Deals (سبک شگفت‌انگیز دیجی‌کالا، هماهنگ با دیزاین سایت) -->
      ${
        discountedProducts.length > 0
          ? `
      <section class="py-12 lg:py-16">
        <div class="max-w-7xl mx-auto px-4 lg:px-8">

          <div class="relative overflow-hidden rounded-3xl bg-gradient-to-l from-rose-600 via-pink-600 to-violet-700 p-5 lg:p-7 mb-6 shadow-xl shadow-rose-500/10">
            <div class="absolute -top-8 -left-8 w-32 h-32 rounded-full bg-white/10 blur-2xl animate-pulse-slow"></div>
            <div class="relative flex flex-col sm:flex-row items-center justify-between gap-4">
              <div class="flex items-center gap-4">
                <div class="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center text-2xl animate-bounce" style="animation-duration:2.5s">⚡</div>
                <div>
                  <h2 class="text-xl lg:text-2xl font-black flex items-center gap-2">
                    پیشنهادهای شگفت‌انگیز امروز
                  </h2>
                  <p class="text-white/80 text-xs lg:text-sm mt-0.5">فقط تا پایان امروز، تخفیف‌های ویژه</p>
                </div>
              </div>

              <div class="flex items-center gap-3">
                <div class="flex items-center gap-1 text-white text-sm lg:text-base" id="home-deals-countdown">
                  ${renderHomeCountdownHTML()}
                </div>
              </div>
            </div>
          </div>

          <div class="flex items-center justify-between mb-4">
            <button onclick="goTo('shop')" class="text-violet-400 hover:text-violet-300 text-sm font-medium flex items-center gap-1">
              مشاهده همه <span>←</span>
            </button>
            <div class="hidden lg:flex items-center gap-2">
              <button onclick="scrollDealsCarousel(1)" type="button" class="w-9 h-9 glass rounded-xl flex items-center justify-center hover:bg-white/10">→</button>
              <button onclick="scrollDealsCarousel(-1)" type="button" class="w-9 h-9 glass rounded-xl flex items-center justify-center hover:bg-white/10">←</button>
            </div>
          </div>

          <div id="home-deals-track" class="flex gap-4 overflow-x-auto snap-x snap-mandatory pb-4 no-scrollbar">
            ${discountedProducts
              .map((p, i) => {
                const discount = utils.calculateDiscount(p.original_price, p.price);
                const soldPct = estimateSoldPercent(p);
                const img = p.image || p.main_image || (p.images && p.images[0]) || '';
                return `
              <div
                class="snap-start flex-shrink-0 w-40 sm:w-48 lg:w-52 glass rounded-2xl overflow-hidden group cursor-pointer transition-all duration-300 hover:-translate-y-1.5 hover:shadow-2xl hover:shadow-violet-500/20 animate-fade"
                style="animation-delay:${i * 0.05}s"
                onclick="state.selectedProduct = state.products.find(x => x.id === '${p.id}'); if (state.selectedProduct) goTo('product')"
              >
                <div class="relative aspect-square bg-white/5 overflow-hidden">
                  ${img
                    ? `<img src="${utils.escapeHtml(img)}" class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" loading="lazy" decoding="async" alt="${utils.escapeHtml(p.title || '')}">`
                    : `<div class="w-full h-full flex items-center justify-center text-5xl">📦</div>`
                  }
                  ${discount > 0 ? `
                    <span class="absolute top-2 right-2 bg-gradient-to-r from-rose-500 to-pink-600 text-white text-[11px] font-black px-2 py-1 rounded-lg shadow-lg">
                      ${discount}%-
                    </span>
                  ` : ''}
                </div>
                <div class="p-3">
                  <h3 class="text-xs font-medium line-clamp-2 min-h-[2rem] mb-2">${utils.escapeHtml(p.title)}</h3>
                  <div class="flex items-center gap-1.5 mb-1">
                    ${p.original_price > p.price ? `<span class="text-white/60 text-[10px] line-through">${utils.formatPrice(p.original_price)}</span>` : ''}
                  </div>
                  <div class="text-emerald-400 font-bold text-sm mb-2">${utils.formatPrice(p.price)}</div>
                  <div class="h-1.5 bg-white/10 rounded-full overflow-hidden mb-1">
                    <div class="h-full bg-gradient-to-r from-rose-500 to-orange-400 rounded-full transition-all duration-700" style="width:${soldPct}%"></div>
                  </div>
                  <p class="text-[10px] text-white/60">${soldPct}٪ فروخته شده</p>
                </div>
              </div>
            `;
              })
              .join('')}
          </div>

        </div>
      </section>
      `
          : ''
      }

      <!-- About Section -->
      <section class="py-16 lg:py-24">
        <div class="max-w-7xl mx-auto px-4 lg:px-8">

          <h2 class="text-2xl lg:text-3xl font-black text-center mb-12 animate-fade-up">معرفی مجموعه</h2>

          <div class="space-y-20">
            ${aboutBlocks
              .map(
                (b, i) => `
              <div class="grid grid-cols-1 md:grid-cols-2 gap-10 items-center animate-fade" style="animation-delay:${i * 0.1}s">

                <div class="relative about-image-wrapper flex justify-center ${i % 2 === 1 ? 'md:order-2' : ''}">
                  <div class="about-3d-square square-purple w-24 h-24 -top-6 -left-6"></div>
                  <div class="about-3d-square square-red w-28 h-28 -bottom-6 -right-6"></div>

                  <div class="w-56 h-56 lg:w-72 lg:h-72 rounded-3xl overflow-hidden shadow-2xl relative z-10 transition-transform duration-500 hover:scale-[1.03]">
                    ${utils.responsiveImage({
                      webp: [IMAGE_BASE + b.image.replace('.png', '-480.webp') + ' 480w', IMAGE_BASE + b.image.replace('.png', '-960.webp') + ' 960w'],
                      fallback: IMAGE_BASE + b.image.replace('.png', '-960.jpg'),
                      alt: 'پیشنهاد ویژه فروشگاه آریا',
                      className: 'w-full h-full object-cover',
                      sizes: '(max-width: 768px) 100vw, 33vw',
                      width: 960, height: 960
                    })}
                  </div>
                </div>

                <div class="text-right ${i % 2 === 1 ? 'md:order-1' : ''}">
                  <h3 class="text-xl lg:text-2xl font-black mb-4">${b.title}</h3>
                  <p class="text-white/70 leading-relaxed">${b.text}</p>
                </div>

              </div>
            `
              )
              .join('')}
          </div>

        </div>
      </section>

      <!-- CTA Section -->
      <section class="py-16 lg:py-24">
        <div class="max-w-7xl mx-auto px-4 lg:px-8">

          <div class="bg-hero-gradient rounded-3xl lg:rounded-[2.5rem] p-10 lg:p-20 text-center relative overflow-hidden">
            <div class="absolute inset-0 bg-black/10"></div>
            <div class="absolute -bottom-10 -right-10 w-48 h-48 rounded-full bg-white/10 blur-3xl animate-float" style="animation-duration:7s"></div>

            <div class="relative z-10">
              <h2 class="text-3xl lg:text-5xl font-black mb-5">همین الان خرید کنید!</h2>
              <p class="text-lg lg:text-xl text-white/90 mb-10 max-w-xl mx-auto">
                از تخفیف‌های استثنایی و ارسال رایگان بهره‌مند شوید
              </p>

              <button onclick="goTo('shop')" class="btn-ghost bg-white/10 hover:bg-white/20 px-10 py-5 rounded-2xl font-bold text-lg hover:scale-105 transition-transform">
                🛍️ رفتن به فروشگاه
              </button>
            </div>

          </div>

        </div>
      </section>

    </main>

    ${renderFooter()}
  `;
}


// ═══════════════════════════════════════════════════════════════
// USER AUTH SYSTEM — server-side sessions (P0 remediation)
//
// Replaces the previous browser-only auth (Base64 "hashes" in localStorage,
// client-generated OTP, free password reset). All credentials are now
// verified by api.php and the session lives in an HttpOnly cookie.
// ═══════════════════════════════════════════════════════════════

(function () {
  const BLOCKED = !window.API;

  state.authTab = state.authTab || 'login';
  state.authMode = state.authMode || 'email';
  state.authError = state.authError || '';
  state.authNotice = state.authNotice || '';
  state.authBusy = state.authBusy || false;
  state.authStrength = 0;

  // ── Helpers ──
  function field(form, name) {
    if (!form) return '';
    const el = form.elements ? form.elements[name] : null;
    if (el && typeof el.value === 'string') return el.value;
    return '';
  }

  function resetMessages() {
    state.authError = '';
    state.authNotice = '';
  }

  function applyUser(user) {
    state.user = user;
    state.currentUser = user;
    state.isAdmin = false;
    state.loggedIn = true;
    if (window.AppState) {
      AppState.set({ user: user, currentUser: user, isAdmin: false, loggedIn: true });
    }
  }

  function requireApi() {
    if (BLOCKED) {
      state.authError = 'ارتباط با سرور API برقرار نیست. صفحه را دوباره بارگذاری کنید.';
      render();
      return false;
    }
    return true;
  }

  function togglePassVis(inputId, btn) {
    const el = document.getElementById(inputId);
    if (!el) return;
    el.type = el.type === 'password' ? 'text' : 'password';
    btn.textContent = el.type === 'password' ? '👁' : '🙈';
  }
  window.togglePassVis = togglePassVis;

  function calcStrength(p) {
    let s = 0;
    if (p.length >= 8) s++;
    if (p.length >= 12) s++;
    if (/[A-Z]/.test(p)) s++;
    if (/\d/.test(p)) s++;
    if (/[^A-Za-z0-9]/.test(p)) s++;
    return s;
  }

  function onPassInput(val) {
    state.authStrength = calcStrength(val || '');
    const bars = document.querySelectorAll('.auth-strength-bar');
    const cols = ['', 'bg-rose-500', 'bg-amber-500', 'bg-yellow-400', 'bg-emerald-400', 'bg-emerald-500'];
    bars.forEach(function (b, i) {
      b.className = 'auth-strength-bar flex-1 h-1.5 rounded-full transition-all ' +
        ((i + 1) <= state.authStrength ? (cols[state.authStrength] || 'bg-emerald-500') : 'bg-white/10');
    });
    const lbl = document.getElementById('auth-strength-label');
    if (lbl) {
      const labels = ['', 'خیلی ضعیف', 'ضعیف', 'متوسط', 'قوی', 'خیلی قوی'];
      const textCols = ['', 'text-rose-400', 'text-amber-400', 'text-yellow-400', 'text-emerald-400', 'text-emerald-400'];
      lbl.textContent = labels[state.authStrength] || '';
      lbl.className = 'text-xs mt-1 ' + (textCols[state.authStrength] || '');
    }
  }
  window.onPassInput = onPassInput;

  // ── LOGIN ──
  async function handleUserLogin(form) {
    const identifier = field(form, 'identifier').trim();
    const password = field(form, 'password');
    resetMessages();

    if (!identifier || !password) {
      state.authError = 'ایمیل/شماره موبایل و رمز عبور الزامی است.';
      render();
      return;
    }
    if (!requireApi()) return;

    state.authBusy = true;
    render();
    try {
      const data = await window.API.auth.login({ identifier: identifier, password: password });
      applyUser(data.user);
      state.authTab = 'login';
      toast('✅ خوش آمدید');
      goTo('profile');
      setTimeout(function () { utils.scrollTop(); }, 0);
    } catch (err) {
      state.authError = err.message || 'ورود ناموفق بود.';
    } finally {
      state.authBusy = false;
      render();
    }
  }

  // ── REGISTER ──
  async function handleUserRegister(form) {
    // NOTE: `form.name` is the form's own HTML attribute, not the input named
    // "name" — always read fields through form.elements (bug fixed here).
    const payload = {
      name: field(form, 'name').trim(),
      email: field(form, 'email').trim(),
      phone: field(form, 'phone').trim(),
      password: field(form, 'password'),
      password2: field(form, 'password2')
    };
    resetMessages();

    if (payload.password !== payload.password2) {
      state.authError = 'رمزهای عبور یکسان نیستند.';
      render();
      return;
    }
    if (!requireApi()) return;

    state.authBusy = true;
    render();
    try {
      const data = await window.API.auth.register({
        name: payload.name,
        email: payload.email,
        phone: payload.phone,
        password: payload.password
      });
      applyUser(data.user);
      toast('✅ ثبت‌نام موفق! خوش آمدید.');
      goTo('profile');
      setTimeout(function () { utils.scrollTop(); }, 0);
    } catch (err) {
      state.authError = err.message || 'ثبت‌نام ناموفق بود.';
    } finally {
      state.authBusy = false;
      render();
    }
  }

  // ── FORGOT PASSWORD (no account enumeration, no client-side reset) ──
  async function handleUserForgot(form) {
    const identifier = field(form, 'identifier').trim();
    resetMessages();

    if (!identifier) {
      state.authError = 'ایمیل یا شماره موبایل را وارد کنید.';
      render();
      return;
    }
    if (!requireApi()) return;

    state.authBusy = true;
    render();
    try {
      const data = await window.API.auth.forgot({ identifier: identifier });
      state.authTab = 'login';
      state.authNotice = (data && data.message) || 'اگر حسابی با این مشخصات وجود داشته باشد، لینک بازیابی ارسال می‌شود.';
    } catch (err) {
      state.authError = err.message || 'درخواست بازیابی ناموفق بود.';
    } finally {
      state.authBusy = false;
      render();
    }
  }

  // ── RESET PASSWORD (token arrives by e-mail / secure outbox) ──
  async function handleUserReset(form) {
    const token = (state.resetToken || field(form, 'token')).trim();
    const password = field(form, 'password');
    const password2 = field(form, 'password2');
    resetMessages();

    if (!token) {
      state.authError = 'توکن بازیابی یافت نشد. لینک ایمیل را دوباره باز کنید.';
      render();
      return;
    }
    if (password !== password2) {
      state.authError = 'رمزهای عبور یکسان نیستند.';
      render();
      return;
    }
    if (!requireApi()) return;

    state.authBusy = true;
    render();
    try {
      const data = await window.API.auth.reset({ token: token, password: password });
      state.resetToken = '';
      state.authTab = 'login';
      state.authNotice = (data && data.message) || 'رمز عبور تغییر کرد. اکنون وارد شوید.';
      if (typeof location !== 'undefined' && location.hash.indexOf('#/reset') === 0) {
        try { history.replaceState({}, '', location.pathname + '#/login'); } catch (e) {}
      }
    } catch (err) {
      state.authError = err.message || 'تغییر رمز عبور ناموفق بود.';
    } finally {
      state.authBusy = false;
      render();
    }
  }

  window.handleUserLogin = handleUserLogin;
  window.handleUserRegister = handleUserRegister;
  window.handleUserForgot = handleUserForgot;
  window.handleUserReset = handleUserReset;

  // ── RENDER ──
  function renderLoginPage() {
    const tab = state.authTab === 'register' || state.authTab === 'forgot' || state.authTab === 'reset'
      ? state.authTab
      : 'login';
    const err = state.authError || '';
    const notice = state.authNotice || '';
    const busy = state.authBusy === true;
    const dis = busy ? 'disabled' : '';

    const messages = `
      ${err ? `<div class="glass rounded-xl px-4 py-3 border border-rose-500/30 bg-rose-500/10" role="alert"><p class="text-rose-300 text-sm">${err}</p></div>` : ''}
      ${notice ? `<div class="glass rounded-xl px-4 py-3 border border-emerald-500/30 bg-emerald-500/10" role="status"><p class="text-emerald-300 text-sm">${notice}</p></div>` : ''}
    `;

    const tabBar = `
      <div class="flex gap-2 mb-6" role="tablist">
        <button type="button" role="tab" aria-selected="${tab === 'login'}"
          onclick="state.authTab='login'; state.authError=''; state.authNotice=''; render()"
          class="flex-1 py-2.5 rounded-xl text-sm font-semibold transition-all ${tab === 'login' ? 'bg-violet-500 text-white shadow-lg shadow-violet-500/30' : 'glass text-white/60 hover:bg-white/10'}">
          ورود
        </button>
        <button type="button" role="tab" aria-selected="${tab === 'register'}"
          onclick="state.authTab='register'; state.authError=''; state.authNotice=''; render()"
          class="flex-1 py-2.5 rounded-xl text-sm font-semibold transition-all ${tab === 'register' ? 'bg-violet-500 text-white shadow-lg shadow-violet-500/30' : 'glass text-white/60 hover:bg-white/10'}">
          ثبت‌نام
        </button>
      </div>
    `;

    let formContent = '';

    if (tab === 'login') {
      formContent = `
        ${tabBar}
        <form onsubmit="event.preventDefault(); handleUserLogin(this);" class="space-y-4" novalidate>
          <div>
            <label class="block text-sm text-white/70 mb-2" for="login-identifier">ایمیل یا شماره موبایل</label>
            <input id="login-identifier" name="identifier" class="input-style w-full" dir="ltr"
              placeholder="user@email.com یا 09..." autocomplete="username" required ${dis}>
          </div>
          <div>
            <div class="flex items-center justify-between mb-2">
              <label class="text-sm text-white/70" for="login-pass">رمز عبور</label>
              <button type="button" onclick="state.authTab='forgot'; state.authError=''; state.authNotice=''; render()"
                class="text-xs text-violet-400 hover:text-violet-300">فراموشی رمز؟</button>
            </div>
            <div class="relative">
              <input id="login-pass" name="password" type="password" class="input-style w-full pl-12"
                placeholder="رمز عبور" autocomplete="current-password" required ${dis}>
              <button type="button" onclick="togglePassVis('login-pass', this)" aria-label="نمایش رمز عبور"
                class="absolute left-3 top-1/2 -translate-y-1/2 text-white/60 hover:text-white text-lg">👁</button>
            </div>
          </div>
          ${messages}
          <button type="submit" class="btn-primary w-full py-4 rounded-xl font-bold text-base" ${dis}>
            ${busy ? 'در حال ورود...' : 'ورود به حساب'}
          </button>
        </form>
      `;
    } else if (tab === 'register') {
      formContent = `
        ${tabBar}
        <form onsubmit="event.preventDefault(); handleUserRegister(this);" class="space-y-4" novalidate>
          <div>
            <label class="block text-sm text-white/70 mb-2" for="reg-name">نام و نام خانوادگی</label>
            <input id="reg-name" name="name" class="input-style w-full" placeholder="نام کامل"
              autocomplete="name" required minlength="2" ${dis}>
          </div>
          <div>
            <label class="block text-sm text-white/70 mb-2" for="reg-email">آدرس ایمیل</label>
            <input id="reg-email" name="email" type="email" class="input-style w-full" dir="ltr"
              placeholder="user@example.com" autocomplete="email" required ${dis}>
          </div>
          <div>
            <label class="block text-sm text-white/70 mb-2" for="reg-phone">شماره موبایل</label>
            <input id="reg-phone" name="phone" type="tel" class="input-style w-full" dir="ltr"
              placeholder="09123456789" maxlength="11" inputmode="numeric" autocomplete="tel" required ${dis}>
          </div>
          <div>
            <label class="block text-sm text-white/70 mb-2" for="reg-pass">رمز عبور</label>
            <div class="relative">
              <input id="reg-pass" name="password" type="password" class="input-style w-full pl-12"
                placeholder="حداقل ۸ کاراکتر" required minlength="8" autocomplete="new-password"
                oninput="onPassInput(this.value)" ${dis}>
              <button type="button" onclick="togglePassVis('reg-pass', this)" aria-label="نمایش رمز عبور"
                class="absolute left-3 top-1/2 -translate-y-1/2 text-white/60 hover:text-white text-lg">👁</button>
            </div>
            <div class="flex gap-1 mt-2">
              ${[1, 2, 3, 4, 5].map(function () { return '<div class="auth-strength-bar flex-1 h-1.5 rounded-full bg-white/10"></div>'; }).join('')}
            </div>
            <span id="auth-strength-label" class="text-xs mt-1 text-white/60"></span>
          </div>
          <div>
            <label class="block text-sm text-white/70 mb-2" for="reg-pass2">تکرار رمز عبور</label>
            <div class="relative">
              <input id="reg-pass2" name="password2" type="password" class="input-style w-full pl-12"
                placeholder="تکرار رمز" required autocomplete="new-password" ${dis}>
              <button type="button" onclick="togglePassVis('reg-pass2', this)" aria-label="نمایش تکرار رمز"
                class="absolute left-3 top-1/2 -translate-y-1/2 text-white/60 hover:text-white text-lg">👁</button>
            </div>
          </div>
          <div class="glass rounded-xl p-3 text-xs text-white/50 space-y-0.5">
            <p>🔐 رمز باید حداقل ۸ کاراکتر و شامل حرف و عدد باشد.</p>
            <p>اطلاعات شما با Argon2id رمزنگاری و روی سرور نگهداری می‌شود.</p>
          </div>
          ${messages}
          <button type="submit" class="btn-primary w-full py-4 rounded-xl font-bold text-base" ${dis}>
            ${busy ? 'در حال ثبت‌نام...' : 'ثبت‌نام'}
          </button>
        </form>
      `;
    } else if (tab === 'forgot') {
      formContent = `
        <div class="text-center mb-6">
          <div class="text-5xl mb-3">🔑</div>
          <h2 class="text-xl font-black mb-1">بازیابی رمز</h2>
          <p class="text-white/50 text-sm">ایمیل یا شماره ثبت‌شده را وارد کنید</p>
        </div>
        <form onsubmit="event.preventDefault(); handleUserForgot(this);" class="space-y-4" novalidate>
          <div>
            <label class="block text-sm text-white/70 mb-2" for="forgot-id">ایمیل یا شماره موبایل</label>
            <input id="forgot-id" name="identifier" class="input-style w-full" dir="ltr"
              placeholder="user@email.com یا 09..." autocomplete="username" required ${dis}>
          </div>
          ${messages}
          <button type="submit" class="btn-primary w-full py-4 rounded-xl font-bold" ${dis}>
            ${busy ? 'در حال ارسال...' : 'ارسال لینک بازیابی'}
          </button>
          <button type="button" onclick="state.authTab='login'; state.authError=''; state.authNotice=''; render()"
            class="w-full py-3 btn-ghost rounded-xl text-sm text-white/60">← بازگشت</button>
        </form>
      `;
    } else if (tab === 'reset') {
      formContent = `
        <div class="text-center mb-6">
          <div class="text-5xl mb-3">🔒</div>
          <h2 class="text-xl font-black mb-1">تعیین رمز جدید</h2>
          <p class="text-white/50 text-sm">رمز عبور جدید خود را وارد کنید</p>
        </div>
        <form onsubmit="event.preventDefault(); handleUserReset(this);" class="space-y-4" novalidate>
          ${state.resetToken ? '' : `
          <div>
            <label class="block text-sm text-white/70 mb-2" for="reset-token">کد بازیابی</label>
            <input id="reset-token" name="token" class="input-style w-full" dir="ltr" placeholder="کد ارسال‌شده" required ${dis}>
          </div>`}
          <div>
            <label class="block text-sm text-white/70 mb-2" for="reset-pass">رمز جدید</label>
            <input id="reset-pass" name="password" type="password" class="input-style w-full"
              placeholder="حداقل ۸ کاراکتر" required minlength="8" autocomplete="new-password" ${dis}>
          </div>
          <div>
            <label class="block text-sm text-white/70 mb-2" for="reset-pass2">تکرار رمز جدید</label>
            <input id="reset-pass2" name="password2" type="password" class="input-style w-full"
              placeholder="تکرار رمز" required autocomplete="new-password" ${dis}>
          </div>
          ${messages}
          <button type="submit" class="btn-primary w-full py-4 rounded-xl font-bold" ${dis}>
            ${busy ? 'در حال ذخیره...' : 'تغییر رمز عبور'}
          </button>
          <button type="button" onclick="state.authTab='login'; state.resetToken=''; state.authError=''; render()"
            class="w-full py-3 btn-ghost rounded-xl text-sm text-white/60">← بازگشت</button>
        </form>
      `;
    }

    const titles = { login: 'ورود به حساب', register: 'ایجاد حساب', forgot: 'بازیابی رمز', reset: 'تعیین رمز جدید' };

    return `
      ${typeof renderHeader === 'function' ? renderHeader() : ''}
      <main id="main-content" class="max-w-md mx-auto px-4 py-12 lg:py-20">
        <div class="text-center mb-8">
          <div class="w-20 h-20 rounded-3xl bg-gradient-to-br from-violet-500 to-purple-700 flex items-center justify-center text-4xl mx-auto mb-4 shadow-2xl shadow-violet-500/30 animate-float">🔐</div>
          <h1 class="text-2xl font-black mb-1">${titles[tab]}</h1>
          <p class="text-white/50 text-sm">${config.store_name}</p>
        </div>
        <div class="glass-strong rounded-3xl p-7 animate-scale">
          ${formContent}
        </div>
      </main>
    `;
  }

  window.renderLoginPage = renderLoginPage;
})();



// ═══════════════════════════════════════════════════════════════
// STATIC / LEGAL PAGES — terms, privacy, returns, about, contact
// ═══════════════════════════════════════════════════════════════

function renderLegalPage(kind) {
  const info = (typeof legalInfo !== 'undefined' && legalInfo) ? legalInfo : {};
  const hasPlaceholders = ['company', 'email', 'phone', 'address', 'nationalId']
    .some((key) => !info[key] || String(info[key]).startsWith('TODO'));

  const sections = {
    terms: {
      title: 'قوانین و مقررات',
      intro: 'استفاده از فروشگاه اینترنتی آریا به معنای پذیرش قوانین زیر است. لطفاً پیش از ثبت سفارش آن‌ها را مطالعه کنید.',
      body: [
        ['ثبت سفارش', 'سفارش شما پس از ثبت، توسط فروشگاه بررسی و در صورت تایید پردازش می‌شود. قیمت‌ها و موجودی در لحظهٔ ثبت سفارش از سرور خوانده می‌شوند و ملاک نهایی همان مبلغی است که در صفحهٔ پرداخت نمایش داده می‌شود.'],
        ['قیمت و پرداخت', 'همهٔ قیمت‌ها به تومان است. پرداخت آنلاین از طریق درگاه بانکی معتبر انجام می‌شود و فروشگاه هیچ‌گاه اطلاعات کارت شما را دریافت یا ذخیره نمی‌کند.'],
        ['ارسال سفارش', 'زمان‌بندی ارسال در صفحهٔ محصول و هنگام تسویه‌حساب اعلام می‌شود. تاخیرهای ناشی از حوادث غیرمترقبه یا اختلال شرکت‌های پستی از تعهدات فروشگاه خارج است.'],
        ['مسئولیت کاربر', 'کاربر موظف است اطلاعات صحیح (نام، شمارهٔ تماس و نشانی) وارد کند. مسئولیت ارسال به نشانی اشتباه بر عهدهٔ خریدار است.'],
        ['تغییر قوانین', 'فروشگاه می‌تواند این قوانین را به‌روزرسانی کند؛ نسخهٔ معتبر همیشه همین صفحه است.']
      ]
    },
    privacy: {
      title: 'حریم خصوصی',
      intro: 'ما فقط اطلاعاتی را جمع‌آوری می‌کنیم که برای پردازش سفارش و پشتیبانی لازم است.',
      body: [
        ['چه اطلاعاتی ذخیره می‌شود', 'نام، شمارهٔ موبایل، ایمیل، نشانی و کد پستی، تاریخ سفارش‌ها و سابقهٔ پرداخت. رمز عبور تنها به‌صورت هش‌شده (Argon2id) نگهداری می‌شود و قابل بازیابی نیست.'],
        ['چرا جمع‌آوری می‌شود', 'برای تحویل سفارش، پشتیبانی، جلوگیری از تقلب و انجام تعهدات قانونی (نگهداری اسناد مالی).'],
        ['اشتراک‌گذاری', 'اطلاعات شما تنها با شرکت حمل برای تحویل مرسوله و با درگاه پرداخت برای تایید تراکنش به اشتراک گذاشته می‌شود؛ فروش اطلاعات به اشخاص ثالث انجام نمی‌شود.'],
        ['حقوق شما', 'می‌توانید اطلاعات حساب خود را در بخش «حساب کاربری» ببینید و اصلاح کنید. حذف کامل حساب از همان بخش و با تایید رمز عبور انجام می‌شود؛ سوابق مالی سفارش‌ها بر اساس الزام قانونی نگهداری می‌شود.'],
        ['کوکی‌ها', 'تنها از کوکی‌های ضروری برای نگه‌داشتن نشست ورود و توکن امنیتی فرم‌ها استفاده می‌شود.']
      ]
    },
    returns: {
      title: 'بازگشت و تعویض کالا',
      intro: `تا ${info.returnWindowDays || 7} روز پس از تحویل، در صورت سالم بودن بسته‌بندی و استفاده‌نشدن کالا، امکان بازگشت یا تعویض وجود دارد.`,
      body: [
        ['شرایط پذیرش', 'کالا باید در بسته‌بندی اصلی، همراه با همهٔ متعلقات و برچسب‌ها باشد. کالاهای بهداشتی و سفارشی قابل بازگشت نیستند.'],
        ['مراحل درخواست', 'از بخش «حساب کاربری ← سفارش‌ها» شمارهٔ سفارش را به پشتیبانی اعلام کنید. کارشناس پشتیبانی هماهنگی ارسال را انجام می‌دهد.'],
        ['هزینهٔ ارسال', 'در صورت ایراد کالا یا ارسال اشتباه، هزینهٔ ارسال برگشت با فروشگاه است. در انصراف از خرید، هزینهٔ ارسال برگشت بر عهدهٔ خریدار است.'],
        ['بازگشت وجه', 'پس از دریافت و بررسی کالا، مبلغ حداکثر تا ۷۲ ساعت کاری به حساب پرداخت‌کننده بازگردانده می‌شود.']
      ]
    },
    about: {
      title: 'درباره ما',
      intro: 'آریا شاپ فروشگاه اینترنتی کفش، پوشاک و اکسسوری است؛ با تمرکز بر انتخاب محدود اما باکیفیت، قیمت شفاف و ارسال سریع.',
      body: [
        ['چه می‌فروشیم', 'محصولات انتخاب‌شده با ضمانت اصالت و امکان بازگشت، همراه با توضیحات کامل و تصاویر واقعی.'],
        ['پشتیبانی', 'تیم پشتیبانی در ساعات کاری پاسخگوی سوالات مربوط به سفارش، ارسال و بازگشت کالا است.'],
        ['تماس', 'راه‌های ارتباطی در صفحهٔ «تماس با ما» آمده است.']
      ]
    },
    contact: {
      title: 'تماس با ما',
      intro: 'برای پیگیری سفارش یا هر پرسش دیگری از راه‌های زیر با ما در ارتباط باشید.',
      body: []
    }
  };

  const page = sections[kind] || sections.about;

  // Real values come from the admin "تنظیمات فروشگاه" tab; anything still a
  // TODO is shown as "در حال تکمیل" rather than as a fake phone number.
  const show = (key, fallback = 'در حال تکمیل') => {
    const value = info[key];
    if (value === null || value === undefined) return fallback;
    const text = String(value).trim();
    return text === '' || text.startsWith('TODO') ? fallback : text;
  };

  const contactRows = kind === 'contact' ? `
    <ul class="space-y-4 text-sm">
      <li class="flex items-start gap-3"><span class="text-lg">✉️</span><div><div class="text-white/50 text-xs mb-1">ایمیل</div><div dir="ltr" class="font-mono">${utils.escapeHtml(show('email'))}</div></div></li>
      <li class="flex items-start gap-3"><span class="text-lg">☎️</span><div><div class="text-white/50 text-xs mb-1">تلفن</div><div dir="ltr" class="font-mono">${utils.escapeHtml(show('phone'))}</div></div></li>
      <li class="flex items-start gap-3"><span class="text-lg">📍</span><div><div class="text-white/50 text-xs mb-1">نشانی</div><div>${utils.escapeHtml(show('address'))}</div></div></li>
      <li class="flex items-start gap-3"><span class="text-lg">🕘</span><div><div class="text-white/50 text-xs mb-1">ساعات پاسخگویی</div><div>${utils.escapeHtml(show('workingHours'))}</div></div></li>
    </ul>
    <div class="mt-6">
      <button type="button" onclick="goTo('profile'); state.profileTab='tickets'; render();"
        class="btn-primary px-6 py-3 rounded-xl text-sm font-bold">ارسال تیکت به پشتیبانی</button>
    </div>
  ` : '';

  return `
    ${typeof renderHeader === 'function' ? renderHeader() : ''}
    <main id="main-content" class="max-w-3xl mx-auto px-4 lg:px-8 py-10 lg:py-16">
      <nav class="flex items-center gap-2 text-sm text-white/60 mb-6" aria-label="مسیر صفحه">
        <button onclick="goTo('home')" class="hover:text-white" type="button">خانه</button>
        <span>←</span>
        <span class="text-white">${page.title}</span>
      </nav>

      <h1 class="text-2xl lg:text-4xl font-black mb-4">${page.title}</h1>
      <p class="text-white/70 leading-relaxed mb-8">${page.intro}</p>

      ${hasPlaceholders ? `
        <div class="glass rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 mb-8 text-sm text-amber-200" role="status">
          ⚠️ اطلاعات حقوقی این صفحه هنوز با مقادیر واقعی جایگزین نشده است. پیش از انتشار، <code dir="ltr" class="font-mono">legalInfo</code> را در
          <code dir="ltr" class="font-mono">assets/js/configuration.js</code> تکمیل کنید.
        </div>` : ''}

      <div class="space-y-6">
        ${page.body.map(([heading, text]) => `
          <section class="glass rounded-2xl p-5">
            <h2 class="font-bold mb-2">${heading}</h2>
            <p class="text-sm text-white/70 leading-relaxed">${text}</p>
          </section>
        `).join('')}
        ${contactRows}
      </div>

      <p class="text-xs text-white/60 mt-10">
        آخرین به‌روزرسانی: ${utils.escapeHtml(show('updatedAt'))} · ${utils.escapeHtml(show('company'))}
      </p>
    </main>
    ${typeof renderFooter === 'function' ? renderFooter() : ''}
  `;
}

// ═══════════════════════════════════════════════════════════════
// SHOP PAGE
// ═══════════════════════════════════════════════════════════════

function toggleFilterSidebar() {
  const sidebar = document.getElementById('shop-filter-sidebar');
  if (!sidebar) return;
  sidebar.classList.toggle('open');
}

function getFilteredProducts() {
  const products = state.products || [];
  let filteredProducts = [...products];

  if (state.productFilter.category) {
    filteredProducts = filteredProducts.filter(
      p => p.category === state.productFilter.category
    );
  }

  if (state.productFilter.search) {
    const s = (state.productFilter.search || '').toLowerCase();
    filteredProducts = filteredProducts.filter(
      p =>
        (p.title || '').toLowerCase().includes(s) ||
        (p.description || '').toLowerCase().includes(s)
    );
  }

  if (state.productFilter.minPrice) {
    filteredProducts = filteredProducts.filter(
      p => Number(p.price) >= Number(state.productFilter.minPrice)
    );
  }
  if (state.productFilter.maxPrice) {
    filteredProducts = filteredProducts.filter(
      p => Number(p.price) <= Number(state.productFilter.maxPrice)
    );
  }

  switch (state.productFilter.sort) {
    case 'price-low':
      filteredProducts.sort((a, b) => a.price - b.price);
      break;
    case 'price-high':
      filteredProducts.sort((a, b) => b.price - a.price);
      break;
    case 'popular':
      filteredProducts.sort((a, b) => (b.sales || 0) - (a.sales || 0));
      break;
    case 'newest':
    default:
      filteredProducts.sort(
        (a, b) => new Date(b.created_at) - new Date(a.created_at)
      );
  }

  return filteredProducts;
}

function renderShopProductsOnly() {
  const filteredProducts = getFilteredProducts();
  const loaded = (state.products || []).length;
  const total = Number(state.catalogTotal) || loaded;
  const hasMore = loaded < total;
  const loadMore = hasMore
    ? `<div class="flex flex-col items-center gap-2 mt-8">
         <button type="button" onclick="API.loadMoreProducts()" ${state.catalogLoadingMore ? 'disabled' : ''}
           class="btn-ghost px-8 py-3 rounded-xl font-bold text-sm">
           ${state.catalogLoadingMore ? 'در حال دریافت…' : 'نمایش محصولات بیشتر'}
         </button>
         <span class="text-xs text-white/50">${utils.formatNumberFa(loaded)} از ${utils.formatNumberFa(total)} محصول نمایش داده شده</span>
       </div>`
    : '';

  if (filteredProducts.length > 0) {
    return `
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6">
        ${filteredProducts.map((p, i) => renderProductCard(p, i)).join('')}
      </div>
      ${loadMore}
    `;
  }

  return `
    <div class="glass rounded-3xl p-16 text-center">
      <div class="text-7xl mb-6">🔍</div>
      <h3 class="text-2xl font-bold mb-3">محصولی یافت نشد</h3>
      <p class="text-white/60 mb-6">فیلترهای جستجو را تغییر دهید</p>
      <button
        onclick="state.productFilter={category:'',search:'',sort:'newest',minPrice:'',maxPrice:''}; updateShopProductsOnly(true); updateSortButtonsUI(); updateCategoryButtonsUI()"
        class="btn-primary px-8 py-3 rounded-xl font-semibold"
        type="button"
      >پاک کردن فیلترها</button>
    </div>
  `;
}

function updateShopProductsOnly(resetSliders = false) {
  const container = document.getElementById('shop-products-container');
  if (!container) return;

  container.innerHTML = renderShopProductsOnly();

  const countEl = document.getElementById('shop-products-count');
  if (countEl) {
    const filteredProducts = getFilteredProducts();
    countEl.textContent = `${filteredProducts.length} محصول`;
  }

  if (resetSliders) {
    const products = state.products || [];
    const baseList = state.productFilter.category
      ? products.filter(p => p.category === state.productFilter.category)
      : products;

    const prices = baseList.map(p => Number(p.price) || 0);
    if (prices.length > 0) {
      const autoMinPrice = Math.min(...prices);
      const autoMaxPrice = Math.max(...prices);

      const maxEl = document.getElementById('priceMax');
      const maxLabel = document.getElementById('priceMaxLabel');

      if (maxEl) maxEl.value = autoMaxPrice;
      if (maxLabel) maxLabel.innerText = utils.formatPrice(autoMaxPrice);

      state.productFilter.minPrice = autoMinPrice;
      state.productFilter.maxPrice = autoMaxPrice;
    } else {
      state.productFilter.minPrice = '';
      state.productFilter.maxPrice = '';
    }
  }
}

function updateSortButtonsUI() {
  document.querySelectorAll(".sort-btn").forEach(btn => {
    const val = btn.getAttribute("data-sort");

    if (val === state.productFilter.sort) {
      btn.classList.add(
        "bg-emerald-500/20",
        "text-emerald-400",
        "border",
        "border-emerald-500/50"
      );
      btn.classList.remove("bg-white/5", "text-white/60");
    } else {
      btn.classList.remove(
        "bg-emerald-500/20",
        "text-emerald-400",
        "border",
        "border-emerald-500/50"
      );
      btn.classList.add("bg-white/5", "text-white/60");
    }
  });
}

function updateCategoryButtonsUI() {
  document.querySelectorAll(".cat-btn").forEach(btn => {
    const val = btn.getAttribute("data-category");

    const isActive =
      (val && val === state.productFilter.category) ||
      (!val && !state.productFilter.category);

    if (isActive) {
      btn.classList.add("bg-violet-500", "text-white", "shadow-lg");
      btn.classList.remove("glass", "hover:bg-white/10", "text-white/60");
    } else {
      btn.classList.remove("bg-violet-500", "text-white", "shadow-lg");
      btn.classList.add("glass", "hover:bg-white/10");
    }
  });
}

function updatePriceSlider() {
  const maxEl = document.getElementById('priceMax');
  if (!maxEl) return;

  const max = Number(maxEl.value);

  state.productFilter.maxPrice = max;

  const maxLabel = document.getElementById('priceMaxLabel');
  if (maxLabel) maxLabel.innerText = utils.formatPrice(max);

  updateShopProductsOnly();
}

function renderShopPage() {
  const products = state.products || [];

  const baseList = state.productFilter.category
    ? products.filter(p => p.category === state.productFilter.category)
    : products;

  const prices = baseList.map(p => Number(p.price) || 0);

  let autoMinPrice = 0;
  let autoMaxPrice = 0;

  if (prices.length > 0) {
    autoMinPrice = Math.min(...prices);
    autoMaxPrice = Math.max(...prices);
  }

  state.productFilter.minPrice = autoMinPrice || 0;

  const filteredProducts = getFilteredProducts();

  const activeCategory = state.categories.find(
    c => c.id === state.productFilter.category
  );

  const html = `
    ${renderHeader()}
    
    <main id="main-content" class="max-w-7xl mx-auto px-4 lg:px-8 py-8 lg:py-12">
      <div class="mb-8">
        <nav class="flex items-center gap-2 text-sm text-white/60 mb-4">
          <button onclick="goTo('home')" class="hover:text-white transition-colors" type="button">خانه</button>
          <span>←</span>
          <span class="text-white">فروشگاه</span>
          ${
            activeCategory
              ? `<span>←</span><span class="text-white">${activeCategory.title}</span>`
              : ''
          }
        </nav>
        <div class="flex items-center justify-between gap-4">
          <div>
            <h1 class="text-2xl lg:text-4xl font-black">
              ${activeCategory ? activeCategory.title : 'همه محصولات'}
            </h1>
            <p class="text-white/60 mt-2" id="shop-products-count">${filteredProducts.length} محصول</p>
          </div>
          <button
            onclick="toggleFilterSidebar()"
            class="btn-primary px-4 py-2 rounded-xl font-semibold"
            type="button"
          >
            فیلترها
          </button>
        </div>
      </div>

      <div id="shop-filter-sidebar" class="shop-filter-sidebar">
        <div class="shop-filter-inner">
          <div class="flex items-center justify-between mb-6" style="padding: 1.5rem 1.5rem 0 1.5rem;">
            <h3 class="font-bold text-lg">فیلتر محصولات</h3>
            <button onclick="toggleFilterSidebar()" class="text-white/60 hover:text-white text-xl" type="button">✕</button>
          </div>

          <div class="mb-6" style="padding: 0 1.5rem;">
            <div class="relative">
              <span class="absolute right-4 top-1/2 -translate-y-1/2 text-white/60 text-xl">🔍</span>
              <input 
                type="text"
                placeholder="جستجوی محصول..."
                value="${state.productFilter.search}"
                oninput="state.productFilter.search=this.value; updateShopProductsOnly()"
                class="w-full input-style pr-14"
                style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.14); border-radius: 12px; padding: 12px 46px 12px 12px; color: #fff; width: 100%; outline: none;"
              >
            </div>
          </div>

          <div class="mb-6" style="padding: 0 1.5rem;">
            <h4 class="text-sm text-white/70 mb-3">دسته‌بندی</h4>
            <div class="flex flex-wrap gap-2">
              <button 
                data-category=""
                onclick="state.productFilter.category=''; updateShopProductsOnly(true); updateCategoryButtonsUI()"
                class="cat-btn px-4 py-2.5 rounded-xl text-sm font-medium ${
                  !state.productFilter.category
                    ? 'bg-violet-500 text-white shadow-lg'
                    : 'glass hover:bg-white/10'
                }"
                type="button"
              >همه</button>

              ${(state.categories || [])
                .map(
                  cat => `
                <button 
                  data-category="${utils.escapeHtml(cat.id)}"
                  onclick="state.productFilter.category='${utils.escapeHtml(cat.id)}'; updateShopProductsOnly(true); updateCategoryButtonsUI()"
                  class="cat-btn px-4 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 ${
                    state.productFilter.category === cat.id
                      ? 'bg-violet-500 text-white shadow-lg'
                      : 'glass hover:bg-white/10'
                  }"
                  type="button"
                >
                  <span>${utils.escapeHtml(cat.icon || cat.title)}</span>
                  <span class="hidden sm:inline">${utils.escapeHtml(cat.title)}</span>
                </button>
              `
                )
                .join('')}
            </div>
          </div>

          <div class="mb-6" style="padding: 0 1.5rem;">
            <h4 class="text-sm text-white/70 mb-3">مرتب‌سازی</h4>
            <div class="flex flex-wrap gap-2">
              ${[
                { value: 'newest', label: 'جدیدترین' },
                { value: 'popular', label: 'پرفروش' },
                { value: 'price-low', label: 'ارزان‌ترین' },
                { value: 'price-high', label: 'گران‌ترین' }
              ]
                .map(
                  opt => `
                <button 
                  data-sort="${opt.value}"
                  onclick="state.productFilter.sort='${opt.value}'; updateShopProductsOnly(); updateSortButtonsUI()"
                  class="sort-btn px-3 py-1.5 rounded-lg text-xs font-medium ${
                    state.productFilter.sort === opt.value
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/50'
                      : 'bg-white/5 text-white/60 hover:bg-white/10'
                  }"
                  type="button"
                >${opt.label}</button>
              `
                )
                .join('')}
            </div>
          </div>

          ${
            prices.length > 0
              ? `
          <div class="mb-6" style="padding: 0 1.5rem;">
            <div style="background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); border-radius: 14px; padding: 1rem;">
              <h4 class="text-sm text-white/70 mb-3">بازه قیمت</h4>

              <input
                type="range"
                id="priceMax"
                min="${autoMinPrice}"
                max="${autoMaxPrice}"
                value="${state.productFilter.maxPrice || autoMaxPrice}"
                oninput="updatePriceSlider()"
                class="w-full"
              >

              <div class="flex justify-between text-white/70 text-sm mt-2">
                <span>${utils.formatPrice(autoMinPrice)}</span>
                <span id="priceMaxLabel">${utils.formatPrice(state.productFilter.maxPrice || autoMaxPrice)}</span>
              </div>
            </div>
          </div>
          `
              : ''
          }

          <div class="flex gap-2 mt-4" style="padding: 0 1.5rem 1.5rem 1.5rem;">
            <button class="btn-success px-4 py-2 rounded-xl flex-1" onclick="toggleFilterSidebar()" type="button" style="background: linear-gradient(135deg,#2a8dff,#005aff); border: none; color: white; font-weight: 600; padding: 10px 16px; border-radius: 11px; box-shadow: 0 4px 14px rgba(37,99,235,0.55);">اعمال</button>
            <button
              class="btn-ghost px-4 py-2 rounded-xl flex-1"
              onclick="state.productFilter={category:'',search:'',sort:'newest',minPrice:'',maxPrice:''}; updateShopProductsOnly(true); updateSortButtonsUI(); updateCategoryButtonsUI()"
              type="button"
              style="background: transparent; border: 1px solid rgba(255,255,255,0.12); color: rgba(255,255,255,0.9); padding: 10px 16px; border-radius: 11px;"
            >پاک‌سازی</button>
          </div>
        </div>
      </div>

      <div id="shop-products-container">
        ${renderShopProductsOnly()}
      </div>
    </main>
    
    <style>
      .shop-filter-sidebar {
        position: fixed;
        top: 0;
        right: 0;
        bottom: 0;
        width: 100%;
        max-width: 420px;
        z-index: 1000;
        pointer-events: none;
        opacity: 0;
        transition: opacity 220ms ease;
      }
      
      .shop-filter-sidebar.open {
        pointer-events: auto;
        opacity: 1;
      }
      
      .shop-filter-sidebar .shop-filter-inner {
        position: absolute;
        top: 0;
        right: 0;
        bottom: 0;
        width: 100%;
        background: 
          radial-gradient(900px 500px at 95% 5%, rgba(86,125,255,0.22) 0%, rgba(0,0,0,0) 40%),
          radial-gradient(700px 500px at 10% 95%, rgba(0,210,255,0.16) 0%, rgba(0,0,0,0) 45%),
          linear-gradient(180deg, rgba(16,18,24,0.92) 0%, rgba(16,18,24,0.88) 55%, rgba(16,18,24,0.95) 100%);
        backdrop-filter: blur(26px) saturate(160%);
        border-left: 1px solid rgba(255,255,255,0.12);
        box-shadow: -14px 0 36px rgba(0,0,0,0.45);
        color: #fff;
        overflow-y: auto;
      }
      
      @media (max-width: 480px) {
        .shop-filter-sidebar {
          max-width: 86vw;
        }
      }
      
      @media (min-width: 481px) and (max-width: 768px) {
        .shop-filter-sidebar {
          max-width: 72vw;
        }
      }
      
      @media (min-width: 769px) {
        .shop-filter-sidebar {
          max-width: 420px;
        }
      }
    </style>
  `;

  setTimeout(() => {
    updateSortButtonsUI();
    updateCategoryButtonsUI();
  }, 0);

  return html;
}

// ═══════════════════════════════════════════════════════════════
// PRODUCT DETAIL PAGE (نسخه نهایی با ویدیو و فیلتر نظرات)
// ═══════════════════════════════════════════════════════════════

// ───── State init ─────
state.reviews = state.reviews || [];
state.wishlist = state.wishlist || [];
state.currentUser = state.currentUser || null;
state.reviewDraftRatings = state.reviewDraftRatings || {};
state.productGalleryIndex =
  typeof state.productGalleryIndex === 'number' ? state.productGalleryIndex : 0;
state.reviewRepliesModal = state.reviewRepliesModal || null;
state.productGalleryLightbox = state.productGalleryLightbox || null;
state.lastProductId = state.lastProductId || null;
state.isAnimating = false;
state.reviewsToShow = 3;
state.reviewFilter = state.reviewFilter || 'all';
state.videoPlayer = state.videoPlayer || null;

// ───── Global modal helpers ─────
function openGlobalModal() {
  if (typeof document !== 'undefined') {
    document.body.dataset.modalOpenCount =
      (parseInt(document.body.dataset.modalOpenCount || '0', 10) || 0) + 1;
    document.body.style.overflow = 'hidden';
  }
}

function closeGlobalModal() {
  if (typeof document !== 'undefined') {
    const current =
      parseInt(document.body.dataset.modalOpenCount || '0', 10) || 0;
    const next = Math.max(0, current - 1);
    document.body.dataset.modalOpenCount = String(next);
    if (next === 0) document.body.style.overflow = '';
  }
}

// ───── Helpers ─────
function isLoggedIn() {
  return !!state.currentUser;
}

function isInWishlist(productId) {
  return state.wishlist.includes(productId);
}

function preserveScrollAndRender() {
  const y = window.scrollY || 0;
  render();
  setTimeout(() => {
    window.scrollTo(0, y);
  }, 0);
}

function safeActionWithRender(fn) {
  const y = window.scrollY || 0;
  fn();
  render();
  setTimeout(() => {
    window.scrollTo(0, y);
  }, 0);
}

function toggleWishlist(productId) {
  safeActionWithRender(() => {
    if (isInWishlist(productId)) {
      state.wishlist = state.wishlist.filter(id => id !== productId);
      toast('از لیست علاقه‌مندی‌ها حذف شد', 'info');
    } else {
      state.wishlist.push(productId);
      toast('به لیست علاقه‌مندی‌ها اضافه شد', 'success');
    }
  });
}

// ───── Reviews ─────
function getProductReviews(productId) {
  return (state.reviews || []).filter(r => r.product_id === productId);
}

function getFilteredReviews(productId) {
  const allReviews = getProductReviews(productId).filter(r => r.status === 'approved');
  
  if (state.reviewFilter === 'all') {
    return allReviews;
  }
  
  const filterValue = parseInt(state.reviewFilter);
  return allReviews.filter(r => r.rating === filterValue);
}

function buildReviewTree(reviews) {
  const map = {};
  reviews.forEach(r => (map[r.id] = { ...r, children: [] }));
  const roots = [];

  reviews.forEach(r => {
    if (r.parent) {
      if (map[r.parent]) map[r.parent].children.push(map[r.id]);
    } else {
      roots.push(map[r.id]);
    }
  });

  return roots;
}

function setReviewRating(formId, productId, value) {
  state.reviewDraftRatings = state.reviewDraftRatings || {};
  state.reviewDraftRatings[productId] = value;

  const form = document.getElementById(formId);
  if (!form) return;

  if (form.rating) {
    form.rating.value = value;
  }

  const stars = form.querySelectorAll('[data-star]');
  stars.forEach(star => {
    const v = Number(star.getAttribute('data-star'));
    if (v <= value) {
      star.classList.add('text-amber-400');
      star.classList.remove('text-white/50');
    } else {
      star.classList.remove('text-amber-400');
      star.classList.add('text-white/50');
    }
  });
}

function submitReview(event, productId) {
  event.preventDefault();

  if (!isLoggedIn()) {
    toast('برای ثبت نظر باید وارد شوید', 'warning');
    return;
  }

  const form = event.target;
  const rating = Number(form.rating.value || 0);
  const text = form.text.value.trim();

  if (!rating || !text) {
    toast('امتیاز و متن نظر الزامی است', 'warning');
    return;
  }

  safeActionWithRender(() => {
    state.reviews.push({
      id: 'rev_' + utils.generateId(),
      product_id: productId,
      user_name: state.currentUser.name,
      rating,
      text,
      likes: 0,
      dislikes: 0,
      status: 'pending',
      parent: null,
      created_at: Date.now()
    });

    toast('نظر شما ثبت شد و پس از تأیید مدیر نمایش داده می‌شود', 'success');
    form.reset();
    state.reviewDraftRatings[productId] = 0;
  });
}

function submitReply(event, productId, parentId) {
  event.preventDefault();

  if (!isLoggedIn()) {
    toast('برای پاسخ دادن باید وارد شوید', 'warning');
    return;
  }

  const form = event.target;
  const text = form.text.value.trim();

  if (!text) {
    toast('متن پاسخ الزامی است', 'warning');
    return;
  }

  safeActionWithRender(() => {
    state.reviews.push({
      id: 'rev_' + utils.generateId(),
      product_id: productId,
      user_name: state.currentUser.name,
      rating: 0,
      text,
      likes: 0,
      dislikes: 0,
      status: 'pending',
      parent: parentId,
      created_at: Date.now()
    });

    toast('پاسخ شما ثبت شد و پس از تأیید مدیر نمایش داده می‌شود', 'success');
    form.reset();
  });
}

function toggleReviewVote(reviewId, type) {
  const r = state.reviews.find(x => x.id === reviewId);
  if (!r) return;

  r.likes =
    typeof r.likes === 'number' ? r.likes : parseInt(r.likes || '0', 10) || 0;
  r.dislikes =
    typeof r.dislikes === 'number'
      ? r.dislikes
      : parseInt(r.dislikes || '0', 10) || 0;

  const prev = r._clientReaction || null;

  if (type === 'like') {
    if (prev === 'like') {
      r.likes = Math.max(0, r.likes - 1);
      r._clientReaction = null;
    } else {
      if (prev === 'dislike') {
        r.dislikes = Math.max(0, r.dislikes - 1);
      }
      r.likes += 1;
      r._clientReaction = 'like';
    }
  } else if (type === 'dislike') {
    if (prev === 'dislike') {
      r.dislikes = Math.max(0, r.dislikes - 1);
      r._clientReaction = null;
    } else {
      if (prev === 'like') {
        r.likes = Math.max(0, r.likes - 1);
      }
      r.dislikes += 1;
      r._clientReaction = 'dislike';
    }
  }

  if (typeof document !== 'undefined') {
    const nodes = document.querySelectorAll(`[data-review-id="${reviewId}"]`);
    nodes.forEach(node => {
      const likeBtn = node.querySelector('[data-review-like]');
      const dislikeBtn = node.querySelector('[data-review-dislike]');
      if (likeBtn) {
        const span = likeBtn.querySelector('span:last-child');
        if (span) span.textContent = String(r.likes);
        likeBtn.classList.toggle('bg-emerald-500/20', r._clientReaction === 'like');
        likeBtn.classList.toggle('text-emerald-300', r._clientReaction === 'like');
        if (r._clientReaction === 'like') {
          likeBtn.classList.remove('bg-white/5', 'hover:bg-white/10');
        } else {
          likeBtn.classList.add('bg-white/5', 'hover:bg-white/10');
        }
      }
      if (dislikeBtn) {
        const span = dislikeBtn.querySelector('span:last-child');
        if (span) span.textContent = String(r.dislikes);
        dislikeBtn.classList.toggle('bg-rose-500/20', r._clientReaction === 'dislike');
        dislikeBtn.classList.toggle('text-rose-300', r._clientReaction === 'dislike');
        if (r._clientReaction === 'dislike') {
          dislikeBtn.classList.remove('bg-white/5', 'hover:bg-white/10');
        } else {
          dislikeBtn.classList.add('bg-white/5', 'hover:bg-white/10');
        }
      }
    });
  }
}

function setReviewFilter(filter, event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  
  state.reviewFilter = filter;
  state.reviewsToShow = 3;
  
  const scrollY = window.scrollY;
  render();
  
  setTimeout(() => {
    window.scrollTo(0, scrollY);
  }, 0);
}

function loadMoreReviews(productId, event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  
  const scrollY = window.scrollY;
  state.reviewsToShow += 5;
  
  render();
  
  setTimeout(() => {
    window.scrollTo(0, scrollY);
  }, 0);
}

// ───── مودال پاسخ‌ها ─────
function openReviewRepliesModal(reviewId, productId) {
  state.reviewRepliesModal = { reviewId, productId };
  openGlobalModal();
  preserveScrollAndRender();
}

function closeReviewRepliesModal() {
  state.reviewRepliesModal = null;
  closeGlobalModal();
  preserveScrollAndRender();
}

function renderReviewRepliesModal(productId) {
  const m = state.reviewRepliesModal;
  if (!m || m.productId !== productId) return '';

  const all = getProductReviews(productId).filter(r => r.status === 'approved');
  const root = all.find(r => r.id === m.reviewId);
  if (!root) return '';

  const children = all.filter(r => r.parent === root.id);

  return `
    <div class="fixed inset-0 z-[200] flex items-center justify-center p-4 modal-overlay bg-black/70" onclick="if(event.target===this){closeReviewRepliesModal()}">
      <div class="glass-strong rounded-3xl p-4 sm:p-6 lg:p-8 max-w-xl w-full max-h-[90%] flex flex-col animate-scale" dir="rtl">
        
        <div class="flex items-center justify-between mb-4">
          <h2 class="text-base sm:text-lg font-black flex items-center gap-2">
            <span>💬</span>
            <span>گفت‌وگوی مربوط به این نظر</span>
          </h2>
          <button type="button" class="text-white/60 hover:text-white text-lg" onclick="closeReviewRepliesModal()">✖️</button>
        </div>

        <div class="flex-1 overflow-y-auto no-scrollbar rounded-3xl bg-black/40 p-3 sm:p-4 space-y-3">

          <div class="flex justify-start">
            <div class="max-w-[85%] flex gap-2 items-start">
              <div class="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-xs sm:text-sm" aria-hidden="true">
                ${(root.user_name || 'ک')[0]}
              </div>
              <div class="bg-white/5 rounded-2xl rounded-bl-sm px-3 py-2 text-xs sm:text-sm text-white/90 shadow-sm">
                <div class="flex items-center justify-between gap-2 mb-1">
                  <span class="font-semibold text-[11px] sm:text-xs">${root.user_name}</span>
                  <span class="text-[10px] text-white/60">${utils.formatDateTime(root.created_at)}</span>
                </div>
                ${
                  root.rating
                    ? `<div class="flex items-center gap-1 text-amber-400 text-[10px] mb-1">
                         ${utils.renderStars(root.rating, 'text-[10px]')}
                         <span class="text-white/60">(${root.rating})</span>
                       </div>`
                    : ''
                }
                <p class="leading-relaxed">${root.text}</p>
              </div>
            </div>
          </div>

          ${
            children.length
              ? children
                  .map(
                    c => `
              <div class="flex justify-end">
                <div class="max-w-[85%] flex gap-2 items-start flex-row-reverse">
                  <div class="w-8 h-8 rounded-full bg-violet-500/40 flex items-center justify-center text-xs sm:text-sm" aria-hidden="true">
                    ${(c.user_name || 'ک')[0]}
                  </div>
                  <div class="bg-violet-500/20 border border-violet-400/40 rounded-2xl rounded-br-sm px-3 py-2 text-xs sm:text-sm text-white shadow-sm">
                    <div class="flex items-center justify-between gap-2 mb-1">
                      <span class="font-semibold text-[11px] sm:text-xs">${c.user_name}</span>
                      <span class="text-[10px] text-white/50">${utils.formatDateTime(c.created_at)}</span>
                    </div>
                    <p class="leading-relaxed">${c.text}</p>
                    <div class="mt-1 flex items-center gap-2 text-[10px] text-white/50">
                      <button 
                        type="button"
                        data-review-like
                        onclick="toggleReviewVote('${c.id}', 'like')" 
                        class="px-1.5 py-0.5 rounded-lg flex items-center gap-1 ${
                          c._clientReaction === 'like'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-white/5 hover:bg-white/10'
                        }"
                      >
                        👍 <span>${c.likes || 0}</span>
                      </button>
                      <button 
                        type="button"
                        data-review-dislike
                        onclick="toggleReviewVote('${c.id}', 'dislike')" 
                        class="px-1.5 py-0.5 rounded-lg flex items-center gap-1 ${
                          c._clientReaction === 'dislike'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-white/5 hover:bg-white/10'
                        }"
                      >
                        👎 <span>${c.dislikes || 0}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            `
                  )
                  .join('')
              : `<p class="text-xs sm:text-sm text-white/60 text-center mt-2">هنوز پاسخی برای این نظر ثبت نشده است.</p>`
          }
        </div>

        ${
          isLoggedIn()
            ? `
          <form class="mt-3 space-y-2" onsubmit="submitReply(event, '${productId}', '${root.id}')">
            <div class="text-[11px] text-white/50 mb-1">
              در حال پاسخ به نظر <span class="font-semibold text-white/80">${root.user_name}</span>
            </div>
            <textarea name="text" class="input-style w-full text-xs sm:text-sm" rows="2" placeholder="پاسخ خود را درباره این نظر بنویسید..."></textarea>
            <div class="flex justify-end">
              <button class="btn-primary px-4 py-2 rounded-xl text-xs" type="submit">ارسال پاسخ</button>
            </div>
          </form>
        `
            : `
          <div class="mt-3 text-xs text-white/50">
            برای پاسخ دادن ابتدا 
            <button onclick="goTo('login')" class="text-violet-400 underline" type="button">وارد شوید</button>
          </div>
        `
        }
      </div>
    </div>
  `;
}

// ───── Render Review Item ─────
function renderReviewItem(review, depth, productId, options) {
  const opts = options || {};
  const indent = Math.min(depth, 4);
  const hasChildren =
    review.children && Array.isArray(review.children) && review.children.length > 0;

  return `
    <div class="glass rounded-2xl p-4 mb-3 mr-${indent * 4} transition-all hover:shadow-xl hover:shadow-violet-500/10" data-review-id="${review.id}">
      
      <div class="flex items-center justify-between mb-2">
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-sm font-bold text-white" aria-hidden="true">
            ${utils.escapeHtml((review.user_name || 'ک')[0])}
          </div>
          <div>
            <div class="text-sm font-semibold">${utils.escapeHtml(review.user_name)}</div>
            <div class="text-[11px] text-white/60">${utils.formatDateTime(review.created_at)}</div>
          </div>
        </div>

        ${
          review.rating
            ? `<div class="flex items-center gap-1 text-amber-400 text-xs">
                 ${utils.renderStars(review.rating, 'text-xs')}
                 <span class="text-white/60">(${review.rating})</span>
               </div>`
            : ''
        }
      </div>

      <p class="text-sm text-white/80 mb-3 leading-relaxed">${utils.escapeHtml(review.text)}</p>

      <div class="flex items-center justify-between text-xs text-white/50 mb-2">
        <div class="flex items-center gap-2">
          <button 
            type="button"
            data-review-like
            onclick="toggleReviewVote('${review.id}', 'like')" 
            class="px-2 py-1 rounded-lg flex items-center gap-1 transition-all ${
              review._clientReaction === 'like'
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-white/5 hover:bg-white/10 hover:text-emerald-300'
            }"
            aria-label="پسندیدن این نظر"
          >
            👍 <span>${review.likes || 0}</span>
          </button>
          <button 
            type="button"
            data-review-dislike
            onclick="toggleReviewVote('${review.id}', 'dislike')" 
            class="px-2 py-1 rounded-lg flex items-center gap-1 transition-all ${
              review._clientReaction === 'dislike'
                ? 'bg-rose-500/20 text-rose-300'
                : 'bg-white/5 hover:bg-white/10 hover:text-rose-300'
            }"
            aria-label="نپسندیدن این نظر"
          >
            👎 <span>${review.dislikes || 0}</span>
          </button>
        </div>

        <div class="flex items-center gap-2">
          ${
            hasChildren && !opts.hideRepliesButton
              ? `
            <button
              type="button"
              class="px-2 py-1 rounded-lg glass text-[11px] flex items-center gap-1 hover:bg-white/10 transition-all"
              onclick="openReviewRepliesModal('${review.id}', '${productId}')"
            >
              💬 پاسخ‌ها (${review.children.length})
            </button>
          `
              : ''
          }
          <button 
            type="button"
            onclick="this.closest('.glass').querySelector('.reply-form').classList.toggle('hidden'); event.preventDefault();" 
            class="text-violet-400 hover:text-violet-300 transition-all"
          >
            پاسخ دادن
          </button>
        </div>
      </div>

      ${
        isLoggedIn()
          ? `
        <form class="hidden mt-3 space-y-2 reply-form" onsubmit="submitReply(event, '${productId}', '${review.id}')">
          <textarea name="text" class="input-style w-full text-sm" rows="2" placeholder="پاسخ خود را بنویسید..."></textarea>
          <div class="flex justify-end">
            <button class="btn-primary px-4 py-2 rounded-xl text-xs" type="submit">ارسال پاسخ</button>
          </div>
        </form>
        `
          : `
        <div class="hidden mt-3 text-xs text-white/50 reply-form">
          برای پاسخ دادن ابتدا 
          <button onclick="goTo('login')" class="text-violet-400 underline" type="button">وارد شوید</button>
        </div>
        `
      }
    </div>
  `;
}

// ========== بخش گالری محصول ==========

function buildProductGallery(product) {
  if (!product) return [];
  
  const gallery = [];
  const seen = new Set();

  const mainCandidates = [
    product.main_image,
    product.image,
    product.mainImage
  ];

  mainCandidates.forEach(img => {
    if (img && typeof img === 'string' && img.trim() && !seen.has(img)) {
      gallery.push(img.trim());
      seen.add(img);
    }
  });

  const arrayFields = ['images', 'gallery'];
  arrayFields.forEach(field => {
    if (Array.isArray(product[field])) {
      product[field].forEach(img => {
        if (img && typeof img === 'string' && img.trim() && !seen.has(img)) {
          gallery.push(img.trim());
          seen.add(img);
        }
      });
    }
  });

  return gallery;
}

function openProductGalleryLightbox(productId) {
  state.productGalleryLightbox = { productId: productId };
  state.isAnimating = false;
  openGlobalModal();
  preserveScrollAndRender();
}

function closeProductGalleryLightbox() {
  state.productGalleryLightbox = null;
  state.isAnimating = false;
  closeGlobalModal();
  preserveScrollAndRender();
}

function changeGalleryIndex(delta, galleryLength) {
  if (galleryLength <= 1 || state.isAnimating) return;
  
  state.isAnimating = true;
  
  const max = galleryLength - 1;
  let next = state.productGalleryIndex + delta;
  
  if (next < 0) next = max;
  if (next > max) next = 0;
  
  const product = state.selectedProduct;
  if (!product) return;

  const gallery = buildProductGallery(product);
  const currentImg = document.querySelector('[data-gallery-main]');
  
  if (!currentImg) return;

  currentImg.style.opacity = '0';
  
  setTimeout(() => {
    state.productGalleryIndex = next;
    currentImg.src = gallery[next];
    currentImg.style.opacity = '1';
    
    const thumbs = document.querySelectorAll('[data-gallery-thumb]');
    thumbs.forEach(btn => {
      const idx = Number(btn.getAttribute('data-index') || '0');
      if (idx === next) {
        btn.classList.add('border-violet-400');
        btn.classList.remove('border-white/30');
      } else {
        btn.classList.remove('border-violet-400');
        btn.classList.add('border-white/30');
      }
    });

    const counter = document.querySelector('.gallery-counter');
    if (counter) {
      counter.textContent = `${next + 1} / ${galleryLength}`;
    }

    state.isAnimating = false;
  }, 200);
}

function setGalleryIndexDirect(index, galleryLength) {
  if (state.isAnimating) return;
  state.productGalleryIndex = index;
  changeGalleryIndex(0, galleryLength);
}

function renderThumbnail(img, i, idx, product, galleryLength) {
  const isActive = i === idx;
  const thumbnailClass = `flex-shrink-0 w-16 h-16 md:w-20 md:h-20 rounded-xl overflow-hidden border-2 transition-all duration-200 cursor-pointer ${
    isActive ? 'border-violet-400' : 'border-white/30 hover:border-violet-300'
  } bg-black/40`;

  return `
    <button
      type="button"
      data-gallery-thumb
      data-index="${i}"
      class="${thumbnailClass}"
      onclick="setGalleryIndexDirect(${i}, ${galleryLength})"
      aria-label="تصویر ${i + 1} از ${galleryLength}"
    >
      <img 
        src="${img}" 
        alt="${utils.escapeHtml(product.title)} - تصویر ${i + 1}"
        class="w-full h-full object-cover"
        loading="lazy"
        onerror="this.onerror=null; this.parentElement.innerHTML='<div class=\\'w-full h-full flex items-center justify-center text-xl\\'>📦</div>';"
      >
    </button>
  `;
}

function renderProductGalleryLightbox(product, gallery) {
  const m = state.productGalleryLightbox;
  if (!m || m.productId !== product.id) return '';

  const maxIndex = Math.max(0, gallery.length - 1);
  const idx = Math.min(Math.max(0, state.productGalleryIndex), maxIndex);
  const currentImage = gallery[idx] || '';

  return `
    <div 
      class="fixed inset-0 z-[210] flex items-center justify-center p-4 modal-overlay bg-black/95"
      onclick="if(event.target===this) closeProductGalleryLightbox()"
    >
      <div class="relative w-full max-w-6xl max-h-[90vh] flex flex-col animate-scale">
        
        <div class="flex items-center justify-between mb-3 text-white px-2">
          <span class="text-sm text-white/70 truncate max-w-[200px] md:max-w-md">
            ${utils.escapeHtml(product.title)}
          </span>
          <div class="flex items-center gap-3">
            <span class="text-xs bg-white/20 px-2 py-1 rounded-full gallery-counter">
              ${idx + 1} / ${gallery.length}
            </span>
            <button 
              type="button" 
              class="text-white/80 hover:text-white text-2xl w-8 h-8 flex items-center justify-center rounded-full hover:bg-white/10" 
              onclick="closeProductGalleryLightbox()"
              aria-label="بستن"
            >
              ✕
            </button>
          </div>
        </div>

        <div class="relative flex items-center justify-center bg-black/40 rounded-2xl overflow-hidden" style="height: 60vh;">
          ${currentImage ? `
            <img 
              src="${currentImage}" 
              alt="${utils.escapeHtml(product.title)}"
              data-gallery-main
              class="max-h-full max-w-full object-contain transition-opacity duration-200"
              style="opacity: 1;"
              onerror="this.onerror=null; this.parentElement.innerHTML='<div class=\\'text-6xl text-white/60\\'>📦</div>';"
            >
          ` : `
            <div class="text-6xl text-white/60">📦</div>
          `}

          ${gallery.length > 1 ? `
            <button 
              type="button"
              class="absolute right-4 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-black/80 text-white rounded-full w-10 h-10 flex items-center justify-center text-xl"
              onclick="changeGalleryIndex(1, ${gallery.length})"
              aria-label="تصویر بعدی"
            >
              →
            </button>
            <button 
              type="button"
              class="absolute left-4 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-black/80 text-white rounded-full w-10 h-10 flex items-center justify-center text-xl"
              onclick="changeGalleryIndex(-1, ${gallery.length})"
              aria-label="تصویر قبلی"
            >
              ←
            </button>
          ` : ''}
        </div>

        ${gallery.length > 1 ? `
          <div class="flex gap-2 overflow-x-auto mt-4 px-2 py-2 justify-center">
            ${gallery.map((img, i) => renderThumbnail(img, i, idx, product, gallery.length)).join('')}
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

// ========== افزودن به سبد خرید (اصلاح شده) ==========
function addToCartFromProduct(product) {
  // پیدا کردن محصول کامل از state
  const fullProduct = state.products.find(p => p.id === product.id);
  if (!fullProduct) {
    toast('محصول یافت نشد', 'error');
    return;
  }
  
  // بررسی موجودی
  if ((fullProduct.stock || 0) <= 0) {
    toast('این محصول موجود نیست', 'warning');
    return;
  }
  
  // استفاده از addToCart اصلی
  addToCart(fullProduct);
}

// ========== بخش ویدیو محصول (بی‌رنگ) ==========
function openVideoPlayer(videoIndex, videos) {
  state.videoPlayer = { 
    index: videoIndex, 
    videos: videos,
    currentVideo: videos[videoIndex]
  };
  openGlobalModal();
  preserveScrollAndRender();
}

function closeVideoPlayer() {
  const videoElement = document.querySelector('video');
  if (videoElement) {
    videoElement.pause();
    videoElement.currentTime = 0;
  }
  state.videoPlayer = null;
  closeGlobalModal();
  preserveScrollAndRender();
}

function changeVideo(delta) {
  if (!state.videoPlayer || !state.videoPlayer.videos) return;
  
  const videos = state.videoPlayer.videos;
  const currentIndex = state.videoPlayer.index;
  let newIndex = currentIndex + delta;
  
  if (newIndex < 0) newIndex = videos.length - 1;
  if (newIndex >= videos.length) newIndex = 0;
  
  state.videoPlayer.index = newIndex;
  state.videoPlayer.currentVideo = videos[newIndex];
  
  const videoElement = document.querySelector('video');
  const sourceElement = videoElement?.querySelector('source');
  
  if (videoElement && sourceElement) {
    const videoUrl = typeof videos[newIndex] === 'string' 
      ? videos[newIndex] 
      : (videos[newIndex].url || '');
    
    sourceElement.src = videoUrl;
    videoElement.load();
    videoElement.play().catch(() => {});
  }
  
  const counter = document.querySelector('.video-counter');
  if (counter) {
    counter.textContent = `${newIndex + 1} / ${videos.length}`;
  }
}

function renderVideoPlayerModal() {
  if (!state.videoPlayer) return '';
  
  const videos = state.videoPlayer.videos || [];
  const currentIndex = state.videoPlayer.index || 0;
  const currentVideo = videos[currentIndex];
  
  if (!currentVideo) return '';
  
  let videoUrl = '';
  if (typeof currentVideo === 'string') {
    videoUrl = currentVideo;
  } else if (currentVideo instanceof File) {
    videoUrl = URL.createObjectURL(currentVideo);
  } else if (currentVideo.url) {
    videoUrl = currentVideo.url;
  }
  
  const videoTitle = typeof currentVideo === 'object' && currentVideo.name 
    ? currentVideo.name 
    : `ویدیو ${currentIndex + 1}`;

  return `
    <div 
      class="fixed inset-0 z-[210] flex items-center justify-center p-4 modal-overlay bg-black/95"
      onclick="if(event.target===this) closeVideoPlayer()"
    >
      <div class="relative w-full max-w-5xl max-h-[90vh] flex flex-col animate-scale">
        
        <div class="flex items-center justify-between mb-3 text-white px-2">
          <span class="text-sm text-white/70 truncate max-w-[200px] md:max-w-md">
            ${videoTitle}
          </span>
          <div class="flex items-center gap-3">
            <span class="text-xs bg-white/20 px-2 py-1 rounded-full video-counter">
              ${currentIndex + 1} / ${videos.length}
            </span>
            <button 
              type="button" 
              class="text-white/80 hover:text-white text-2xl w-8 h-8 flex items-center justify-center rounded-full hover:bg-white/10" 
              onclick="closeVideoPlayer()"
              aria-label="بستن"
            >
              ✕
            </button>
          </div>
        </div>

        <div class="relative bg-black/60 rounded-2xl overflow-hidden" style="height: 70vh;">
          <video 
            controls 
            class="w-full h-full object-contain"
            autoplay
          >
            <source src="${videoUrl}" type="video/mp4">
            مرورگر شما از پخش ویدیو پشتیبانی نمی‌کند.
          </video>

          ${videos.length > 1 ? `
            <button 
              type="button"
              class="absolute left-4 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-black/80 text-white rounded-full w-10 h-10 flex items-center justify-center text-xl"
              onclick="changeVideo(-1)"
              aria-label="ویدیو قبلی"
            >
              ←
            </button>
            <button 
              type="button"
              class="absolute right-4 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-black/80 text-white rounded-full w-10 h-10 flex items-center justify-center text-xl"
              onclick="changeVideo(1)"
              aria-label="ویدیو بعدی"
            >
              →
            </button>
          ` : ''}
        </div>

        ${videos.length > 1 ? `
          <div class="flex gap-2 overflow-x-auto mt-4 px-2 py-2 justify-center">
            ${videos.map((video, i) => {
              const isActive = i === currentIndex;
              const thumbTitle = typeof video === 'object' && video.name 
                ? video.name.substring(0, 15) + (video.name.length > 15 ? '...' : '')
                : `ویدیو ${i + 1}`;
              
              return `
                <button
                  type="button"
                  class="flex-shrink-0 px-3 py-2 rounded-xl glass transition-all ${
                    isActive ? 'bg-violet-500/20 border border-violet-400' : 'hover:bg-white/10'
                  }"
                  onclick="state.videoPlayer.index = ${i}; state.videoPlayer.currentVideo = state.videoPlayer.videos[${i}]; render()"
                >
                  <span class="text-xs whitespace-nowrap">🎥 ${thumbTitle}</span>
                </button>
              `;
            }).join('')}
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

// ========== بخش ویدیو محصول در صفحه (بی‌رنگ) ==========
function renderProductVideos(product) {
  // بررسی دقیق وجود ویدیو
  if (!product || !product.videos || !Array.isArray(product.videos) || product.videos.length === 0) {
    return '';
  }

  const videos = product.videos;
  const hasMultipleVideos = videos.length > 1;
  
  // ذخیره ویدیوها در state برای دسترسی
  state.productVideos = videos;

  return `
    <section class="mb-16 video-section">
      <!-- هدر ویدیوها -->
      <div class="flex items-center gap-3 mb-6">
        <div class="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center text-xl">
          🎥
        </div>
        <div>
          <h2 class="text-2xl font-black">ویدیوهای محصول</h2>
          <p class="text-white/60 text-sm">${videos.length} ویدیو</p>
        </div>
      </div>

      <!-- گرید ویدیوها (کوچک‌تر شده - به‌صورت بندانگشتی) -->
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 max-w-2xl">
        ${videos.slice(0, 2).map((video, index) => {
          const videoTitle = typeof video === 'object' && video.name 
            ? video.name 
            : `ویدیو ${index + 1}`;
          
          const videoData = encodeURIComponent(JSON.stringify(videos));
          
          return `
            <div 
              class="glass rounded-xl overflow-hidden cursor-pointer group hover:shadow-lg hover:shadow-white/10 transition-all border border-white/10 hover:border-white/30"
              onclick="openVideoPlayer(${index}, JSON.parse(decodeURIComponent('${videoData}')))"
            >
              <div class="relative aspect-video bg-white/5 flex items-center justify-center">
                <div class="text-3xl text-white/20">🎥</div>
                
                <!-- آیکون پخش -->
                <div class="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                  <div class="w-9 h-9 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center text-base transform group-hover:scale-110 transition-transform">
                    ▶
                  </div>
                </div>
                
                ${index === 0 && videos.length > 1 ? `
                  <div class="absolute bottom-1.5 right-1.5 bg-black/60 backdrop-blur-sm px-1.5 py-0.5 rounded-md text-[10px]">
                    +${videos.length - 1} ویدیو دیگر
                  </div>
                ` : ''}
              </div>
              
              <div class="p-2">
                <h3 class="font-semibold text-xs truncate">${videoTitle}</h3>
                <p class="text-white/60 text-[10px] mt-0.5">برای پخش کلیک کنید</p>
              </div>
            </div>
          `;
        }).join('')}
      </div>
      
      ${videos.length > 2 ? `
        <div class="text-center mt-4">
          <button 
            onclick="openVideoPlayer(0, JSON.parse(decodeURIComponent('${encodeURIComponent(JSON.stringify(videos))}')))"
            class="btn-ghost px-6 py-2 rounded-xl text-sm inline-flex items-center gap-2"
          >
            <span>مشاهده همه ${videos.length} ویدیو</span>
            <span>←</span>
          </button>
        </div>
      ` : ''}
    </section>
  `;
}

// ========== بخش مقاله محصول ==========
function renderProductArticle(article) {
  if (!article || !article.trim()) return '';

  const wordCount = article.split(/\s+/).length;
  const readTime = Math.max(1, Math.ceil(wordCount / 200));

  return `
    <section class="mb-16 article-section">
      <div class="relative mb-8">
        <div class="absolute -top-6 right-0 w-32 h-32 bg-gradient-to-br from-violet-600/20 to-purple-600/20 rounded-full blur-3xl"></div>
        <div class="absolute -bottom-6 left-0 w-40 h-40 bg-gradient-to-br from-blue-600/20 to-cyan-600/20 rounded-full blur-3xl"></div>
        
        <div class="relative flex items-center gap-4">
          <div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shadow-lg shadow-violet-500/30">
            <svg class="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 12h8v8h-8v-8z" />
            </svg>
          </div>
          <div>
            <h2 class="text-3xl font-black bg-gradient-to-l from-white to-white/70 bg-clip-text text-transparent">مقاله محصول</h2>
            <p class="text-white/50 text-sm mt-1">اطلاعات تکمیلی و راهنمای استفاده</p>
          </div>
        </div>
      </div>

      <div class="article-container relative">
        <div class="absolute inset-0 bg-gradient-to-br from-violet-500/5 via-transparent to-purple-500/5 rounded-3xl"></div>
        
        <div class="relative glass rounded-3xl overflow-hidden border border-white/10">
          <div class="h-2 bg-gradient-to-l from-violet-500 via-purple-500 to-pink-500"></div>
          
          <div class="p-6 lg:p-10">
            <div class="flex items-center gap-3 mb-6 text-sm text-white/60 border-b border-white/10 pb-4">
              <span class="flex items-center gap-1">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>زمان مطالعه: ${readTime} دقیقه</span>
              </span>
              <span class="w-1 h-1 rounded-full bg-white/20"></span>
              <span class="flex items-center gap-1">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
                <span>مقاله تخصصی</span>
              </span>
            </div>
            
            <div class="article-content prose prose-invert prose-violet max-w-none
                        prose-headings:text-white prose-headings:font-bold
                        prose-p:text-white/80 prose-p:leading-relaxed
                        prose-strong:text-violet-300
                        prose-a:text-violet-400 prose-a:no-underline hover:prose-a:text-violet-300
                        prose-ul:text-white/80 prose-ol:text-white/80
                        prose-li:marker:text-violet-400
                        prose-blockquote:border-r-violet-500 prose-blockquote:bg-white/5 prose-blockquote:py-2 prose-blockquote:px-4 prose-blockquote:rounded-lg
                        prose-hr:border-white/10
                        prose-img:rounded-xl prose-img:shadow-lg">
              ${utils.sanitizeHtml(article)}
            </div>
            
            <div class="mt-8 pt-6 border-t border-white/10 flex items-center justify-between">
              <div class="flex items-center gap-2 text-sm text-white/60">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                </svg>
                <span>به‌روزرسانی: ${utils.formatDate(new Date().toISOString())}</span>
              </div>
              
              <button onclick="shareArticle()" class="flex items-center gap-2 px-4 py-2 rounded-xl glass hover:bg-white/10 transition-all group">
                <svg class="w-4 h-4 text-white/60 group-hover:text-white transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                </svg>
                <span class="text-sm text-white/80 group-hover:text-white transition-colors">اشتراک‌گذاری</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}

function shareArticle() {
  const product = state.selectedProduct;
  if (!product) return;
  
  if (navigator.share) {
    navigator.share({
      title: product.title,
      text: product.article ? product.article.substring(0, 100) + '...' : '',
      url: window.location.href
    }).catch(() => {});
  } else {
    navigator.clipboard.writeText(window.location.href).then(() => {
      toast('لینک محصول کپی شد 📋', 'success');
    }).catch(() => {
      toast('خطا در کپی لینک', 'error');
    });
  }
}

// ───── PRODUCT PAGE (نسخه نهایی) ─────
function renderProductPage() {
  const product = state.selectedProduct;
  if (!product) return renderShopPage();

  if (state.lastProductId !== product.id) {
    state.productGalleryIndex = 0;
    state.lastProductId = product.id;
    state.reviewFilter = 'all';
    state.reviewsToShow = 3;
  }

  const inStock = (product.stock || 0) > 0;
  const discount = utils.calculateDiscount(product.original_price, product.price);
  const category = state.categories.find(c => c.id === product.category);

  const allReviews = getProductReviews(product.id).filter(r => r.status === 'approved');
  const filteredReviews = getFilteredReviews(product.id);
  
  const ratings = filteredReviews.filter(r => r.rating > 0).map(r => r.rating);
  const avgRating = ratings.length
    ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)
    : '0.0';

  const reviewTree = buildReviewTree(filteredReviews);

  const relatedProducts = state.products
    .filter(p => p.category === product.category && p.id !== product.id)
    .slice(0, 4);

  const inWishlist = isInWishlist(product.id);

  const gallery = buildProductGallery(product);
  const mainImage = gallery[0] || '';

  const maxIndex = Math.max(0, gallery.length - 1);
  if (state.productGalleryIndex > maxIndex) state.productGalleryIndex = 0;
  if (state.productGalleryIndex < 0) state.productGalleryIndex = 0;

  const currentDraftRating = state.reviewDraftRatings[product.id] || 0;
  const reviewFormId = `review-form-${product.id}`;

  const thumbLimit = 5;
  const visibleThumbs = gallery.slice(0, thumbLimit);
  const extraCount = gallery.length > thumbLimit ? gallery.length - thumbLimit : 0;

  // بررسی وجود مقاله و ویدیو
  const hasArticle = product.article && product.article.trim().length > 0;
  const hasVideos = product.videos && Array.isArray(product.videos) && product.videos.length > 0;
  
  const totalReviews = allReviews.length;
  const fiveStarCount = allReviews.filter(r => r.rating === 5).length;
  const fourStarCount = allReviews.filter(r => r.rating === 4).length;
  const threeStarCount = allReviews.filter(r => r.rating === 3).length;
  const twoStarCount = allReviews.filter(r => r.rating === 2).length;
  const oneStarCount = allReviews.filter(r => r.rating === 1).length;

  return `
    ${renderHeader()}

    <main id="main-content" class="max-w-7xl mx-auto px-4 lg:px-8 py-8 lg:py-12 pb-28 lg:pb-16">

      <nav class="flex flex-wrap items-center gap-2 text-sm text-white/60 mb-6 lg:mb-8" aria-label="مسیر صفحه">
        <button onclick="goTo('home')" class="hover:text-white" type="button">خانه</button>
        <span>←</span>
        <button onclick="goTo('shop')" class="hover:text-white" type="button">فروشگاه</button>
        ${
          category
            ? `<span>←</span><button onclick="state.productFilter.category='${utils.escapeHtml(category.id)}'; goTo('shop')" class="hover:text-white" type="button">${utils.escapeHtml(category.title)}</button>`
            : ''
        }
        <span>←</span>
        <span class="text-white truncate max-w-[150px] lg:max-w-xs" title="${utils.escapeHtml(product.title)}">${utils.escapeHtml(product.title)}</span>
      </nav>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 mb-16 items-start">

        <!-- Gallery -->
        <div class="space-y-4">
          <div 
            class="glass rounded-3xl overflow-hidden cursor-pointer w-full flex items-center justify-center aspect-[4/3] sm:aspect-[16/10]"
            onclick="state.productGalleryIndex=0; openProductGalleryLightbox('${product.id}')"
          >
            ${
              mainImage
                ? `
                  <img 
                    src="${mainImage}" 
                    alt="${utils.escapeHtml(product.title)}" 
                    class="w-full h-full object-contain"
                  >
                `
                : `<div class="text-[6rem] lg:text-[8rem]" aria-hidden="true">📦</div>`
            }
          </div>

          ${
            gallery.length > 0
              ? `
            <div class="flex items-center gap-3 overflow-x-auto w-full">
              ${visibleThumbs
                .map(
                  (img, idx) => `
                <button
                  type="button"
                  class="flex-shrink-0 w-20 h-20 md:w-24 md:h-24 rounded-2xl overflow-hidden border border-white/10 hover:border-violet-400 transition-colors bg-black/30"
                  onclick="state.productGalleryIndex=${idx}; openProductGalleryLightbox('${product.id}')"
                  aria-label="تصویر ${idx + 1} محصول"
                >
                  ${
                    img
                      ? `<img src="${utils.escapeHtml(img)}" alt="${utils.escapeHtml(product.title)}" class="w-full h-full object-cover" loading="lazy" decoding="async">`
                      : `<div class="w-full h-full flex items-center justify-center text-2xl">📦</div>`
                  }
                </button>
              `
                )
                .join('')}

              ${
                extraCount > 0
                  ? `
                <button
                  type="button"
                  class="flex-shrink-0 w-20 h-20 md:w-24 md:h-24 rounded-2xl glass flex items-center justify-center text-xs text-white/80 hover:bg-white/10"
                  onclick="state.productGalleryIndex=0; openProductGalleryLightbox('${product.id}')"
                >
                  +${extraCount}
                </button>
              `
                  : ''
              }
            </div>
          `
              : ''
          }
        </div>

        <!-- Info -->
        <div class="space-y-6">
          ${category ? `
            <span class="inline-block bg-violet-500/20 text-violet-400 px-4 py-1.5 rounded-full text-sm font-medium">
              ${utils.escapeHtml(category.title)}
            </span>
          ` : ''}

          <h1 class="text-2xl md:text-3xl lg:text-4xl font-black leading-snug">${utils.escapeHtml(product.title)}</h1>

          <div class="flex flex-wrap items-center gap-3 text-sm">
            <div class="flex items-center gap-2">
              ${utils.renderStars(Number(avgRating), 'text-base')}
              <span class="text-white/60 text-sm">(${avgRating})</span>
            </div>
            <span class="text-white/60 text-xs">| ${filteredReviews.length} نظر</span>
            ${discount > 0 ? `
              <span class="text-xs px-2 py-1 rounded-full bg-rose-500/20 text-rose-300">
                -${discount}% تخفیف
              </span>
            ` : ''}
          </div>

          <p class="text-white/70 leading-relaxed text-sm md:text-base">
            ${utils.sanitizeHtml(product.description || '')}
          </p>

          <!-- Price & stock & wishlist -->
          <div class="glass rounded-2xl p-5 md:p-6 space-y-4">
            <div class="flex items-center justify-between gap-4">
              <span class="text-white/60 text-sm">قیمت:</span>
              <div class="text-left">
                <span class="text-2xl md:text-3xl font-black text-emerald-400">
                  ${utils.formatPrice(product.price)}
                </span>
                ${product.original_price > product.price ? `
                  <span class="block text-xs md:text-sm price-original">
                    ${utils.formatPrice(product.original_price)}
                  </span>
                ` : ''}
              </div>
            </div>

            <div class="flex items-center justify-between gap-4 text-sm">
              <span class="text-white/60">موجودی:</span>
              <span class="${inStock ? 'text-emerald-400' : 'text-rose-400'} font-semibold">
                ${inStock ? `${product.stock} عدد` : 'ناموجود'}
              </span>
            </div>

            <div class="flex items-center justify-between gap-4 text-sm">
              <span class="text-white/60">علاقه‌مندی:</span>
              <button 
                type="button"
                onclick="toggleWishlist('${product.id}')" 
                class="px-3 py-1.5 rounded-xl text-sm flex items-center gap-2 ${
                  inWishlist
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-white/5 text-white/70 hover:bg-white/10'
                }"
                aria-pressed="${inWishlist ? 'true' : 'false'}"
              >
                <span>${inWishlist ? '❤️' : '🤍'}</span>
                <span>${inWishlist ? 'در لیست' : 'افزودن'}</span>
              </button>
            </div>

            <!-- دکمه اصلی افزودن به سبد خرید با id -->
            <button
              id="main-add-to-cart"
              type="button"
              class="btn-primary w-full mt-2 py-3 rounded-2xl text-sm font-bold disabled:opacity-60 disabled:cursor-not-allowed transition-all hover:scale-[1.02] active:scale-[0.98]"
              onclick="addToCartFromProduct({ id: '${utils.escapeHtml(product.id)}' })"
              ${inStock ? '' : 'disabled'}
            >
              ${inStock ? 'افزودن به سبد خرید' : 'ناموجود'}
            </button>
          </div>
        </div>
      </div>

      <!-- ===== بخش مقاله محصول ===== -->
      ${hasArticle ? renderProductArticle(product.article) : ''}

      <!-- ===== بخش ویدیوهای محصول ===== -->
      ${hasVideos ? renderProductVideos(product) : ''}

      <!-- ===== بخش نظرات کاربران ===== -->
      <section class="mb-16" id="reviews-section">
        <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-8">
          <div class="flex items-center gap-3">
            <div class="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-xl shadow-lg shadow-amber-500/30">
              ⭐
            </div>
            <div>
              <h2 class="text-2xl font-black">نظرات کاربران</h2>
              <p class="text-white/60 text-sm">${totalReviews} نظر ثبت شده</p>
            </div>
          </div>
          
          <button 
            onclick="document.getElementById('review-form-container').scrollIntoView({behavior: 'smooth'})"
            class="btn-primary px-6 py-3 rounded-xl text-sm font-semibold flex items-center gap-2 w-full lg:w-auto justify-center group"
          >
            <svg class="w-4 h-4 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            <span>ثبت نظر جدید</span>
          </button>
        </div>

        ${totalReviews > 0 ? `
          <div class="glass rounded-2xl p-5 mb-8">
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6 items-center">
              <div class="text-center lg:text-right">
                <div class="text-4xl font-black text-amber-400">${avgRating}</div>
                <div class="flex items-center justify-center lg:justify-start gap-1 my-2">
                  ${utils.renderStars(Number(avgRating), 'text-xl')}
                </div>
                <div class="text-white/60 text-sm">از مجموع ${totalReviews} نظر</div>
              </div>
              
              <div class="lg:col-span-2 space-y-2">
                ${[5, 4, 3, 2, 1].map(star => {
                  const count = star === 5 ? fiveStarCount :
                               star === 4 ? fourStarCount :
                               star === 3 ? threeStarCount :
                               star === 2 ? twoStarCount : oneStarCount;
                  const percentage = totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;
                  
                  return `
                    <div class="flex items-center gap-2 text-sm">
                      <span class="w-8 text-amber-400">${star} ★</span>
                      <div class="flex-1 h-2 bg-white/10 rounded-full overflow-hidden">
                        <div class="h-full bg-amber-400 rounded-full transition-all duration-500" style="width: ${percentage}%"></div>
                      </div>
                      <span class="w-12 text-white/60">${count} نظر</span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>
        ` : ''}

        ${totalReviews > 0 ? `
          <div class="flex flex-wrap items-center gap-2 mb-6">
            <span class="text-sm text-white/60 ml-2">فیلتر بر اساس امتیاز:</span>
            <button 
              onclick="setReviewFilter('all', event)"
              class="px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                state.reviewFilter === 'all' 
                  ? 'bg-violet-500 text-white' 
                  : 'glass hover:bg-white/10'
              }"
            >
              همه
            </button>
            ${[5, 4, 3, 2, 1].map(star => {
              const count = star === 5 ? fiveStarCount :
                           star === 4 ? fourStarCount :
                           star === 3 ? threeStarCount :
                           star === 2 ? twoStarCount : oneStarCount;
              
              if (count === 0) return '';
              
              return `
                <button 
                  onclick="setReviewFilter('${star}', event)"
                  class="px-3 py-1.5 rounded-xl text-xs font-medium transition-all flex items-center gap-1 ${
                    state.reviewFilter === String(star)
                      ? 'bg-amber-500 text-white' 
                      : 'glass hover:bg-white/10'
                  }"
                >
                  <span>${star} ★</span>
                  <span class="text-[10px] opacity-70">(${count})</span>
                </button>
              `;
            }).join('')}
          </div>
        ` : ''}

        <div class="space-y-4 mb-8" id="reviews-list">
          ${reviewTree.length > 0 ? `
            ${reviewTree.slice(0, state.reviewsToShow).map(r => renderReviewItem(r, 0, product.id, { hideChildren: true })).join('')}
            
            ${reviewTree.length > state.reviewsToShow ? `
              <div class="text-center mt-8">
                <button 
                  onclick="loadMoreReviews('${product.id}', event)"
                  class="btn-ghost px-8 py-3 rounded-xl text-sm font-semibold inline-flex items-center gap-2 hover:bg-white/10 transition-all group"
                >
                  <svg class="w-4 h-4 group-hover:translate-y-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 14l-7 7-7-7m14-6l-7-7-7 7" />
                  </svg>
                  <span>نمایش نظرات بیشتر (${reviewTree.length - state.reviewsToShow} نظر باقی‌مانده)</span>
                </button>
              </div>
            ` : ''}
          ` : `
            <div class="glass rounded-3xl p-12 text-center">
              <div class="text-6xl mb-4 animate-float">💬</div>
              <h3 class="text-xl font-bold mb-2">هنوز نظری ثبت نشده است</h3>
              <p class="text-white/60 mb-6">شما می‌توانید اولین نفری باشید که نظر می‌دهید</p>
            </div>
          `}
        </div>

        <div id="review-form-container" class="glass rounded-2xl p-6 md:p-8">
          <h3 class="text-xl font-bold mb-6 flex items-center gap-2">
            <span>✍️</span>
            <span>ثبت نظر شما</span>
          </h3>

          ${
            isLoggedIn()
              ? `
            <form id="${reviewFormId}" class="space-y-4" onsubmit="submitReview(event, '${product.id}')">
              <div>
                <label for="adm-rating" class="block text-sm text-white/70 mb-2">امتیاز شما به این محصول:</label>
                <div class="flex items-center gap-2">
                  ${[1, 2, 3, 4, 5].map(v => `
                    <button
                      type="button"
                      data-star="${v}"
                      onclick="setReviewRating('${reviewFormId}', '${product.id}', ${v})"
                      class="text-2xl transition-all hover:scale-110 ${
                        currentDraftRating >= v ? 'text-amber-400' : 'text-white/50'
                      }"
                    >
                      ★
                    </button>
                  `).join('')}
                  <input type="hidden" name="rating" value="${currentDraftRating}" id="adm-rating">
                </div>
              </div>

              <div>
                <label class="block text-sm text-white/70 mb-2" for="field-text">متن نظر:</label>
                <textarea
                  name="text"
                  rows="5"
                  class="input-style w-full text-sm resize-none"
                  placeholder="تجربه خود از این محصول را بنویسید..."
                  required
                 id="field-text"></textarea>
              </div>

              <div class="flex items-center gap-2 text-xs text-white/60 bg-white/5 p-3 rounded-lg">
                <svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>نظر شما پس از تأیید مدیر در سایت نمایش داده می‌شود.</span>
              </div>

              <button
                type="submit"
                class="btn-primary w-full py-3 rounded-xl text-sm font-bold"
              >
                ارسال نظر
              </button>
            </form>
          `
              : `
            <div class="text-center py-8">
              <p class="text-white/60 mb-4">برای ثبت نظر باید وارد حساب کاربری خود شوید</p>
              <button 
                type="button" 
                onclick="goTo('login')" 
                class="btn-primary px-8 py-3 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
                </svg>
                <span>ورود / ثبت‌نام</span>
              </button>
            </div>
          `
          }
        </div>
      </section>

      <!-- Related products -->
      ${
        relatedProducts.length
          ? `
      <section class="mb-10">
        <div class="flex items-center justify-between mb-4">
          <h2 class="text-lg md:text-xl font-black flex items-center gap-2">
            <span>🛍️</span>
            <span>محصولات مرتبط</span>
          </h2>
        </div>
        <div class="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
          ${relatedProducts
            .map(
              p => `
            <button
              type="button"
              onclick="state.selectedProduct = ${JSON.stringify(p)}; goTo('product')"
              class="glass rounded-2xl p-3 flex flex-col items-stretch text-right hover:bg-white/5 transition-colors"
            >
              <div class="w-full aspect-[4/3] rounded-xl overflow-hidden bg-black/30 mb-3 flex items-center justify-center">
                ${
                  p.image || p.main_image
                    ? `<img src="${utils.escapeHtml(p.image || p.main_image)}" alt="${utils.escapeHtml(p.title)}" class="w-full h-full object-contain" loading="lazy" decoding="async">`
                    : `<div class="text-4xl">📦</div>`
                }
              </div>
              <div class="text-xs text-white/70 line-clamp-2 mb-1">${utils.escapeHtml(p.title)}</div>
              <div class="text-sm font-bold text-emerald-400">${utils.formatPrice(p.price)}</div>
            </button>
          `
            )
            .join('')}
        </div>
      </section>
      `
          : ''
      }

    </main>

    <!-- دکمه شناور هوشمند (فقط وقتی دکمه اصلی دیده نشه) -->
    <div id="floating-add-to-cart" class="fixed inset-x-0 bottom-0 z-[120]" style="display: none; opacity: 0; transition: opacity 0.3s ease;">
      <div class="mx-auto max-w-7xl px-4 pb-4">
        <div class="rounded-3xl px-4 py-3 flex items-center justify-between gap-3" style="background: rgba(15, 23, 42, 0.95); backdrop-filter: blur(20px); border: 1px solid rgba(255,255,255,0.1);">
          <div class="flex flex-col">
            <span class="text-[11px] text-white/60 mb-0.5">قیمت</span>
            <div class="flex items-baseline gap-2">
              <span class="text-lg font-black text-emerald-400">${utils.formatPrice(product.price)}</span>
              ${product.original_price > product.price ? `
                <span class="text-[11px] price-original">${utils.formatPrice(product.original_price)}</span>
              ` : ''}
            </div>
          </div>
          <button
            type="button"
            class="btn-primary flex-1 py-2.5 rounded-2xl text-sm font-bold disabled:opacity-60 disabled:cursor-not-allowed transition-all hover:scale-[1.02] active:scale-[0.98]"
            onclick="addToCartFromProduct({ id: '${utils.escapeHtml(product.id)}' })"
            ${inStock ? '' : 'disabled'}
          >
            ${inStock ? 'افزودن به سبد خرید' : 'ناموجود'}
          </button>
        </div>
      </div>
    </div>

    ${renderReviewRepliesModal(product.id)}
    ${renderProductGalleryLightbox(product, gallery)}
    ${renderVideoPlayerModal()}
    
    <!-- اسکریپت کنترل دکمه شناور -->
    <script>
      (function() {
        const floatingBtn = document.getElementById('floating-add-to-cart');
        const mainBtn = document.getElementById('main-add-to-cart');
        
        if (!floatingBtn || !mainBtn) return;
        
        function checkVisibility() {
          const rect = mainBtn.getBoundingClientRect();
          const windowHeight = window.innerHeight;
          
          // اگر دکمه اصلی در Viewport نباشه یا پایین‌تر از 80% صفحه باشه
          const isHidden = rect.bottom > windowHeight || rect.top < 0 || rect.bottom < 0;
          
          if (isHidden) {
            floatingBtn.style.display = 'block';
            setTimeout(() => {
              floatingBtn.style.opacity = '1';
            }, 50);
          } else {
            floatingBtn.style.opacity = '0';
            setTimeout(() => {
              floatingBtn.style.display = 'none';
            }, 350);
          }
        }
        
        window.addEventListener('scroll', checkVisibility, { passive: true });
        window.addEventListener('resize', checkVisibility, { passive: true });
        setTimeout(checkVisibility, 300);
      })();
    <\/script>
  `;
}


// ═══════════════════════════════════════════════════════════════
// PROFILE PAGE
// File: assets/js/profile page.js
// ═══════════════════════════════════════════════════════════════
(function () {
  // ───────── Initial sync with AppState ─────────
  const persisted = window.AppState ? AppState.get() : {};

  window.state.currentUser = state.currentUser || persisted.currentUser || null;
  window.state.user        = state.user        || persisted.user        || null;
  window.state.isAdmin     = typeof state.isAdmin === 'boolean'
    ? state.isAdmin
    : (persisted.isAdmin || false);

  if (!state.user && state.currentUser) {
    state.user = {
      ...state.currentUser,
      addresses: [],
      avatar: '',
      nationalId: state.currentUser.nationalId || ''
    };
  }

  // Tickets live on the server now (FUN-12); the list is filled by API.loadMyTickets().
  // Old localStorage copies are intentionally ignored so stale threads cannot reappear.
  state.tickets = Array.isArray(state.tickets) ? state.tickets : [];
  // User ticket modal state
  state.userTicketModal = state.userTicketModal || {
    open: false,
    subject: '',
    message: '',
    priority: 'normal'
  };

  // ───────── Navigation ─────────
  function navigate(page) {
    if (typeof goTo === 'function') goTo(page);
    setTimeout(() => {
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {}
    }, 0);
  }

  // ───────── Logout (با مودال تایید) ─────────
  function logoutUser() {
    state.confirmModal = {
      type: 'logout',
      title: 'خروج از حساب کاربری',
      message: 'آیا مطمئن هستید که می‌خواهید از حساب خود خارج شوید؟',
      icon: '🚪',
      confirmText: 'خروج',
      confirmClass: 'btn-danger',
      onConfirm: () => {
        state.user = null;
        state.currentUser = null;
        state.isAdmin = false;
        if (window.AppState) {
          AppState.set({ user: null, currentUser: null, isAdmin: false, loggedIn: false });
        }
        state.confirmModal = null;
        toast('از حساب خارج شدید', 'info');
        goTo('home');
        render();
      }
    };
    render();
  }

  // ───────── Helpers ─────────
  function numericMask(el, maxLen) {
    if (!el) return;
    el.value = String(el.value || '').replace(/\D+/g, '').slice(0, maxLen || 50);
  }

  function autoTitle(i) {
    return `آدرس ${i + 1}`;
  }

  function normalizeAddresses() {
    if (!state.user) return;
    const arr = Array.isArray(state.user.addresses) ? state.user.addresses : [];
    state.user.addresses = arr.map((it, idx) => {
      if (typeof it === 'string') {
        return { title: autoTitle(idx), full: it.trim(), postal: '', plaque: '', unit: '' };
      }
      return {
        title: (it.title || '').trim() || autoTitle(idx),
        full: (it.full || '').trim(),
        postal: String(it.postal || '').replace(/\D+/g, '').slice(0, 10),
        plaque: String(it.plaque || '').replace(/\D+/g, ''),
        unit: String(it.unit || '').replace(/\D+/g, '')
      };
    });
  }

  // ───────── Profile update (فقط نام و موبایل) ─────────
  /**
   * Pushes the local address book to the server. Addresses belong to the
   * account, so the client is no longer the only copy (previously they were
   * lost on cache clear and never reached the order records).
   */
  async function syncAddresses() {
    if (!state.user || !window.API) return;
    try {
      const data = await API.auth.updateProfile({ addresses: state.user.addresses || [] });
      if (data && data.user) {
        state.user = { ...state.user, ...data.user };
        state.currentUser = state.user;
        if (window.AppState) AppState.set({ user: state.user, currentUser: state.user });
      }
    } catch (e) {
      toast(e.message || 'ذخیره آدرس روی سرور ناموفق بود', 'error');
    }
  }

  async function updateUserProfile() {
    const name = String(document.getElementById('profile-name')?.value || '').trim();
    const phone = String(document.getElementById('profile-phone')?.value || '').trim();

    if (name.length < 3) return toast('نام و نام خانوادگی باید حداقل ۳ کاراکتر باشد', 'warning');
    if (phone && !/^09[0-9]{9}$/.test(phone)) return toast('شماره موبایل نامعتبر است', 'warning');
    if (!window.API) return toast('ارتباط با سرور برقرار نیست', 'error');

    try {
      const data = await API.auth.updateProfile(phone ? { name, phone } : { name });
      state.user = { ...state.user, ...data.user };
      state.currentUser = state.user;
      if (window.AppState) AppState.set({ user: state.user, currentUser: state.user });
      toast('✅ پروفایل بروزرسانی شد');
      render();
    } catch (e) {
      toast(e.message || 'بروزرسانی پروفایل ناموفق بود', 'error');
    }
  }

  // ───────── کد ملی (در تب تنظیمات) ─────────
  async function updateUserNationalId() {
    const nationalId = String(document.getElementById('settings-nid')?.value || '').trim();
    if (nationalId && nationalId.length !== 10) return toast('کد ملی باید دقیقاً ۱۰ رقم باشد', 'warning');
    if (!window.API) return toast('ارتباط با سرور برقرار نیست', 'error');

    try {
      const data = await API.auth.updateProfile({ nationalId });
      state.user = { ...state.user, ...data.user };
      state.currentUser = state.user;
      if (window.AppState) AppState.set({ user: state.user, currentUser: state.user });
      toast('✅ کد ملی ذخیره شد');
      render();
    } catch (e) {
      toast(e.message || 'ذخیره کد ملی ناموفق بود', 'error');
    }
  }

  // ───────── حذف دائمی حساب کاربری (item 4) ─────────
  function openDeleteAccountConfirm() {
    state.confirmModal = {
      type: 'deleteAccount',
      title: 'حذف دائمی حساب کاربری',
      icon: '🗑️',
      message: `
        <div class="text-right space-y-3">
          <p class="text-white/70 text-sm leading-relaxed">
            این عملیات <b class="text-rose-300">غیرقابل بازگشت</b> است. برای تایید، عبارت «<b dir="ltr">حذف</b>» را تایپ و رمز عبور خود را وارد کنید.
          </p>
          <input id="delete-account-confirm-input" class="input-style w-full text-center" placeholder="حذف">
          <input id="delete-account-password" type="password" class="input-style w-full text-center" placeholder="رمز عبور فعلی" autocomplete="current-password">
        </div>
      `,
      confirmText: 'حذف دائمی حساب',
      confirmClass: 'btn-danger',
      onConfirm: () => {
        const val = (document.getElementById('delete-account-confirm-input')?.value || '').trim();
        const password = document.getElementById('delete-account-password')?.value || '';
        if (val !== 'حذف') {
          toast('عبارت تایید را دقیقاً وارد کنید', 'warning');
          return;
        }
        if (!password) {
          toast('برای حذف حساب، رمز عبور را وارد کنید', 'warning');
          return;
        }
        performAccountDeletion(password);
      }
    };
    render();
  }

  async function performAccountDeletion(password) {
    if (!state.user) return;
    if (!window.API) return toast('ارتباط با سرور برقرار نیست', 'error');

    state.confirmModal = null;
    render();

    try {
      await API.auth.deleteAccount({ password });
    } catch (e) {
      toast(e.message || 'حذف حساب ناموفق بود', 'error');
      return;
    }

    try {
      const users = JSON.parse(localStorage.getItem('arya_users_v1') || '[]');
      localStorage.setItem('arya_users_v1', JSON.stringify(users.filter(u => u.id !== state.user.id)));
    } catch (e) {}

    state.user = null;
    state.currentUser = null;
    state.isAdmin = false;
    state.loggedIn = false;
    if (window.AppState) AppState.set({ user: null, currentUser: null, isAdmin: false, loggedIn: false });

    toast('حساب کاربری شما حذف شد', 'info');
    goTo('home');
    render();
  }

  // ───────── Addresses ─────────
  function addAddressFromForm() {
    if (!state.user) return;

    normalizeAddresses();
    const arr = state.user.addresses;

    if (arr.length >= 10) return toast('حداکثر ۱۰ آدرس مجاز است', 'warning');

    const title = String(document.getElementById('addr-title')?.value || '').trim() || autoTitle(arr.length);
    const postal = String(document.getElementById('addr-postal')?.value || '').replace(/\D+/g, '');
    const full = String(document.getElementById('addr-full')?.value || '').trim();
    const plaque = String(document.getElementById('addr-plaque')?.value || '').replace(/\D+/g, '');
    const unit = String(document.getElementById('addr-unit')?.value || '').replace(/\D+/g, '');

    if (!/^\d{10}$/.test(postal)) return toast('کد پستی باید دقیقاً ۱۰ رقم باشد', 'warning');
    if (!full) return toast('آدرس کامل را وارد کنید', 'warning');

    arr.push({ title, full, postal, plaque, unit });

    if (window.AppState) AppState.set({ user: state.user });
    syncAddresses();

    toast('✅ آدرس جدید ذخیره شد');
    render();
  }

  function openEditAddressModal(i) {
    if (!state.user) return;

    normalizeAddresses();
    const addr = state.user.addresses[i];
    if (!addr) return;

    state.confirmModal = {
      type: 'editAddress',
      title: 'ویرایش آدرس',
      icon: '📍',
      message: `
        <form id="edit-address-form" class="space-y-4">
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label for="edit-title" class="block text-sm text-white/70 mb-1">عنوان</label>
              <input id="edit-title" class="input-style w-full" value="${addr.title}" placeholder="خانه، محل کار...">
            </div>
            <div>
              <label for="edit-postal" class="block text-sm text-white/70 mb-1">کد پستی (۱۰ رقمی) *</label>
              <input id="edit-postal" class="input-style w-full text-left" dir="ltr" maxlength="10"
                value="${addr.postal}" oninput="numericMask(this,10)">
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label for="edit-plaque" class="block text-sm text-white/70 mb-1">پلاک</label>
                <input id="edit-plaque" class="input-style w-full text-left" dir="ltr" maxlength="6"
                  value="${addr.plaque}" oninput="numericMask(this,6)">
              </div>
              <div>
                <label for="edit-unit" class="block text-sm text-white/70 mb-1">واحد</label>
                <input id="edit-unit" class="input-style w-full text-left" dir="ltr" maxlength="6"
                  value="${addr.unit}" oninput="numericMask(this,6)">
              </div>
            </div>
          </div>
          <div>
            <label for="edit-full" class="block text-sm text-white/70 mb-1">آدرس کامل *</label>
            <textarea id="edit-full" class="input-style w-full resize-none" rows="3">${addr.full}</textarea>
          </div>
        </form>
      `,
      confirmText: 'ذخیره تغییرات',
      confirmClass: 'btn-primary',
      onConfirm: () => saveEditedAddress(i),
      onCancel: () => {
        state.confirmModal = null;
        render();
      }
    };

    render();
  }

  function saveEditedAddress(i) {
    const title = String(document.getElementById('edit-title')?.value || '').trim() || autoTitle(i);
    const postal = String(document.getElementById('edit-postal')?.value || '').replace(/\D+/g, '');
    const full = String(document.getElementById('edit-full')?.value || '').trim();
    const plaque = String(document.getElementById('edit-plaque')?.value || '').replace(/\D+/g, '');
    const unit = String(document.getElementById('edit-unit')?.value || '').replace(/\D+/g, '');

    if (!/^\d{10}$/.test(postal)) return toast('کد پستی باید دقیقاً ۱۰ رقم باشد', 'warning');
    if (!full) return toast('آدرس کامل را وارد کنید', 'warning');

    state.user.addresses[i] = { title, full, postal, plaque, unit };

    if (window.AppState) AppState.set({ user: state.user });
    syncAddresses();

    state.confirmModal = null;
    toast('✅ آدرس ویرایش شد');
    render();
  }

  function deleteAddress(i) {
    if (!state.user) return;

    normalizeAddresses();
    const arr = state.user.addresses;
    if (i < 0 || i >= arr.length) return;

    arr.splice(i, 1);

    if (window.AppState) AppState.set({ user: state.user });
    syncAddresses();

    toast('آدرس حذف شد');
    render();
  }

  // ───────── Wishlist ─────────
  function removeWishlist(index) {
    const wl = Array.isArray(state.wishlist) ? state.wishlist : (state.wishlist = []);
    if (index < 0 || index >= wl.length) return;

    wl.splice(index, 1);

    if (window.AppState) AppState.set({ wishlist: wl, tickets: state.tickets });

    toast('محصول از علاقه‌مندی حذف شد');
    render();
  }

  // ───────── Tickets: helpers ─────────
  function normalizeTicketMessages(t) {
    if (!t) return [];
    if (Array.isArray(t.messages)) return t.messages;
    try {
      const parsed = JSON.parse(t.messages || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function persistTickets() {
    if (window.AppState) {
      AppState.set({
        ...(AppState.get() || {}),
        tickets: state.tickets,
        user: state.user,
        currentUser: state.currentUser,
        isAdmin: state.isAdmin
      });
    }
  }

  // ───────── Tickets: create from user (with priority) ─────────
  async function createTicketUser(payload) {
    if (!state.user) {
      toast('ابتدا وارد شوید', 'warning');
      navigate('login');
      return;
    }
    if (!window.API) {
      toast('ارتباط با سرور برقرار نیست', 'error');
      return;
    }

    const subject = String(payload.subject || '').trim();
    const message = String(payload.message || '').trim();
    const priority = payload.priority === 'urgent' ? 'urgent' : 'normal';

    if (!subject || !message) {
      toast('موضوع و متن تیکت الزامی است', 'warning');
      return;
    }

    state.userTicketSubmitting = true;
    render();

    try {
      const data = await API.tickets.create({ subject, message, priority });
      const ticket = data && data.ticket;
      if (ticket) {
        state.tickets = Array.isArray(state.tickets) ? state.tickets : [];
        state.tickets.unshift(ticket);
      }
      toast('✅ تیکت ثبت شد و برای پشتیبانی ارسال شد');
      state.userTicketModal = { open: false, subject: '', message: '', priority: 'normal' };
    } catch (err) {
      toast(err.message || 'ثبت تیکت ناموفق بود', 'error');
    } finally {
      state.userTicketSubmitting = false;
      render();
    }
  }

  async function replyTicket(ticketId, text) {
    const t = (state.tickets || []).find(x => String(x.id) === String(ticketId));
    if (!t || t.status === 'closed') return;

    const msg = String(text || '').trim();
    if (!msg) return;

    if (!window.API) {
      toast('ارتباط با سرور برقرار نیست', 'error');
      return;
    }

    try {
      const data = await API.tickets.reply(ticketId, msg);
      const updated = data && data.ticket;
      if (updated) {
        const idx = state.tickets.findIndex(x => String(x.id) === String(ticketId));
        if (idx >= 0) state.tickets[idx] = updated;
      }
      toast('✅ پاسخ شما ارسال شد');
    } catch (err) {
      toast(err.message || 'ارسال پاسخ ناموفق بود', 'error');
    }
    render();
  }

  // ───────── Orders status helper ─────────
  function getStatusInfo(status) {
    const s = String(status || '').toLowerCase();
    if (s === 'processing') return { badge: 'badge-processing', icon: '⏳', label: 'در حال پردازش' };
    if (s === 'shipped')    return { badge: 'badge-shipped',    icon: '🚚', label: 'ارسال شد' };
    if (s === 'delivered')  return { badge: 'badge-delivered',  icon: '✅', label: 'تحویل شده' };
    if (s === 'canceled')   return { badge: 'badge-canceled',   icon: '✖️', label: 'لغو شده' };
    return { badge: 'badge-new', icon: '📦', label: 'ثبت شده' };
  }

  // ───────── User ticket modal ─────────
  function openUserTicketModal() {
    state.userTicketModal.open = true;
    render();
  }

  function closeUserTicketModal() {
    state.userTicketModal.open = false;
    render();
  }

  function renderUserTicketModal() {
    const m = state.userTicketModal;
    if (!m || !m.open) return '';

    return `
      <div class="fixed inset-0 z-[200] flex items-center justify-center p-4 modal-overlay">
        <div class="glass-strong rounded-3xl p-6 lg:p-8 max-w-lg w-full max-h-[90%] overflow-y-auto animate-scale">
          <h2 class="text-xl font-black mb-4 flex items-center gap-2">
            <span>🎫</span><span>ارسال تیکت پشتیبانی</span>
          </h2>
          <p class="text-xs text-white/60 mb-4">
            لطفاً موضوع و توضیحات مشکل را وارد کنید. در صورت فوری بودن، گزینه «فوری» را فعال کنید تا تیکت شما در اولویت پاسخ‌گویی قرار بگیرد.
          </p>
          <form 
            onsubmit="event.preventDefault(); 
              createTicketUser({ 
                subject: this.subject.value, 
                message: this.message.value, 
                priority: this.priority.value 
              });"
            class="space-y-4 text-sm"
          >
            <div>
              <label for="field-subject" class="block text-xs text-white/70 mb-1">موضوع تیکت *</label>
              <input 
                name="subject" 
                class="input-style w-full" 
                placeholder="مثال: مشکل در ثبت سفارش" 
                required
               id="field-subject">
            </div>
            <div>
              <label for="field-message" class="block text-xs text-white/70 mb-1">شرح مشکل *</label>
              <textarea 
                name="message" 
                class="input-style w-full resize-none" 
                rows="4" 
                placeholder="توضیحات کامل مشکل را بنویسید..." 
                required
               id="field-message"></textarea>
            </div>
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-2"> 
                <label for="field-priority" class="text-xs text-white/70">اولویت:</label>
                <select name="priority" class="input-style text-xs w-32" id="field-priority">
                  <option value="normal">عادی</option>
                  <option value="urgent">فوری</option>
                </select>
              </div>
              <span class="text-[11px] text-white/50">
                تیکت‌های «فوری» در پنل مدیر در بخش کوییک ریپلای نمایش داده می‌شوند.
              </span>
            </div>
            <div class="flex gap-3 mt-4">
              <button type="button" class="flex-1 btn-ghost py-3 rounded-xl font-semibold" onclick="closeUserTicketModal()">
                انصراف
              </button>
              <button type="submit" class="flex-1 btn-primary py-3 rounded-xl font-semibold">
                ثبت تیکت
              </button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  // ───────── Render profile page ─────────
  function renderProfilePage() {
    if (!state.user) {
      navigate('login');
      return '';
    }

    normalizeAddresses();

    const user = state.user;
    const ordersAll = Array.isArray(state.myOrders) ? state.myOrders : (Array.isArray(state.orders) ? state.orders : []);
    const userOrders = Array.isArray(state.myOrders)
      ? state.myOrders
      : ordersAll.filter(o => String(o.user_phone) === String(user.phone));

    // Fetch the authoritative lists once per session (or after a new order).
    // NOTE: do not re-trigger on every render — both helpers render again.
    if (window.API && !state._myOrdersLoaded) {
      state._myOrdersLoaded = true;
      API.loadMyOrders();
    }
    if (window.API && typeof API.loadMyTickets === 'function' && !state._ticketsLoaded) {
      state._ticketsLoaded = true;
      API.loadMyTickets();
    }

    const ticketsAll = Array.isArray(state.tickets) ? state.tickets : [];
    // `tickets.mine` is already scoped to this account by user_id; the legacy
    // phone match is only a fallback for tickets cached from the old build.
    const userTickets = state._ticketsLoaded
      ? ticketsAll
      : ticketsAll.filter(t => String(t.user_phone) === String(user.phone));

    const wishlist = Array.isArray(state.wishlist) ? state.wishlist : [];

    // Init profile tab
    if (!state.profileTab) state.profileTab = 'profile';

    return `
      ${typeof renderHeader === 'function' ? renderHeader() : ''}

      <main id="main-content" class="max-w-5xl mx-auto px-4 lg:px-8 py-8 lg:py-12">

        <!-- Hero Profile Card -->
        <div class="glass rounded-3xl p-5 sm:p-6 mb-6 relative overflow-hidden">
          <div class="absolute inset-0 bg-gradient-to-br from-violet-500/8 to-purple-500/4 pointer-events-none"></div>
          <div class="relative flex flex-col sm:flex-row items-center sm:items-start gap-5">
            <div class="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-4xl shadow-lg shadow-violet-500/25 flex-shrink-0">
              👤
            </div>
            <div class="flex-1 min-w-0 text-center sm:text-right w-full">
              <h1 class="text-xl sm:text-2xl font-black mb-1 truncate">${user.name || 'کاربر'}</h1>
              <p class="text-white/50 text-sm font-mono mb-1 break-all">${user.email || ''}</p>
              <p class="text-white/60 text-sm font-mono mb-3">${user.phone || ''}</p>
              <div class="flex flex-wrap gap-2 justify-center sm:justify-start">
                <span class="glass px-3 py-1 rounded-full text-xs"><span class="text-violet-400 font-bold">${userOrders.length}</span> سفارش</span>
                <span class="glass px-3 py-1 rounded-full text-xs"><span class="text-rose-400 font-bold">${wishlist.length}</span> علاقه‌مندی</span>
                <span class="glass px-3 py-1 rounded-full text-xs"><span class="text-amber-400 font-bold">${userTickets.length}</span> تیکت</span>
                <span class="glass px-3 py-1 rounded-full text-xs"><span class="text-emerald-400 font-bold">${user.addresses.length}</span> آدرس</span>
              </div>
            </div>
            <button type="button" class="btn-ghost text-rose-400 px-4 py-2.5 rounded-xl text-sm flex items-center gap-2 flex-shrink-0 w-full sm:w-auto justify-center" onclick="logoutUser()">
              🚪 خروج
            </button>
          </div>
        </div>

        <!-- Tab Navigation -->
        <div class="flex gap-2 overflow-x-auto pb-2 mb-6" style="-ms-overflow-style:none;scrollbar-width:none;">
          ${[
            {id:'profile', label:'پروفایل', icon:'👤'},
            {id:'orders', label:'سفارشات', icon:'📦'},
            {id:'addresses', label:'آدرس‌ها', icon:'📍'},
            {id:'wishlist', label:'علاقه‌مندی‌ها', icon:'❤️'},
            {id:'tickets', label:'پشتیبانی', icon:'💬'},
            {id:'settings', label:'تنظیمات', icon:'⚙️'},
          ].map(tab => `
            <button type="button"
              onclick="state.profileTab='${tab.id}'; render()"
              class="flex-shrink-0 px-4 py-2.5 rounded-xl text-sm font-medium transition-all flex items-center gap-2 whitespace-nowrap
                ${state.profileTab===tab.id ? 'bg-violet-500 text-white shadow-lg shadow-violet-500/30' : 'glass text-white/60 hover:bg-white/10'}">
              <span>${tab.icon}</span><span>${tab.label}</span>
            </button>
          `).join('')}
        </div>

        <!-- TAB: Profile -->
        ${state.profileTab === 'profile' ? `

        <!-- Profile editor -->
        <div class="glass rounded-2xl p-4 sm:p-6 mb-8">
          <h2 class="text-lg sm:text-xl font-bold mb-6 flex items-center gap-2"><span>👤</span><span>ویرایش پروفایل کاربری</span></h2>
          <form onsubmit="event.preventDefault(); updateUserProfile();" class="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
             <div>
              <label for="profile-name" class="block text-sm text-white/70 mb-1">نام و نام خانوادگی *</label>
              <input id="profile-name" class="input-style w-full" value="${user.name || ''}" placeholder="مثال: آرین علوی">
            </div>
             <div>
              <label for="profile-phone" class="block text-sm text-white/70 mb-1">شماره موبایل *</label>
              <input id="profile-phone" class="input-style w-full text-left" dir="ltr" inputmode="tel"
                value="${user.phone || ''}" placeholder="09123456789">
            </div>
            <div class="md:col-span-2">
              <button type="submit" class="btn-primary w-full py-3 rounded-xl font-bold">ذخیره تغییرات</button>
            </div>
          </form>
          <p class="text-xs text-white/60 mt-4">
            برای ویرایش کد ملی یا حذف دائمی حساب، به بخش «تنظیمات» مراجعه کنید.
          </p>
        </div>

        ` : ''}

        <!-- TAB: Addresses -->
        ${state.profileTab === 'addresses' ? `
        <!-- Address manager -->
        <div class="glass rounded-2xl p-6 mb-8">
          <div class="flex items-center justify-between mb-4">
            <h3 class="font-bold flex items-center gap-2"><span>📍</span><span>مدیریت آدرس‌ها</span></h3>
            <span class="text-xs text-white/50">حداکثر ۱۰ آدرس قابل ذخیره است</span>
          </div>

          <form class="space-y-4 mb-6" onsubmit="event.preventDefault(); addAddressFromForm();">
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
                <label for="addr-title" class="block text-sm text-white/70 mb-1">عنوان آدرس</label>
                <input id="addr-title" class="input-style w-full" placeholder="خانه، محل کار... (خالی = خودکار)">
              </div>
              <div>
                <label for="addr-postal" class="block text-sm text-white/70 mb-1">کد پستی (۱۰ رقمی) *</label>
                <input id="addr-postal" class="input-style w-full text-left" dir="ltr" inputmode="numeric" maxlength="10" placeholder="1234567890" oninput="numericMask(this, 10)">
                <p class="text-xs text-white/60 mt-1">فقط عدد، دقیقاً ۱۰ رقم</p>
              </div>
              <div class="grid grid-cols-2 gap-3">
              <div>
                  <label for="addr-plaque" class="block text-sm text-white/70 mb-1">پلاک</label>
                  <input id="addr-plaque" class="input-style w-full text-left" dir="ltr" inputmode="numeric" maxlength="6" placeholder="12" oninput="numericMask(this, 6)">
                </div>
                <div>
                  <label for="addr-unit" class="block text-sm text-white/70 mb-1">واحد</label>
                  <input id="addr-unit" class="input-style w-full text-left" dir="ltr" inputmode="numeric" maxlength="6" placeholder="4" oninput="numericMask(this, 6)">
                </div>
              </div>
            </div>      <div>
              <label for="addr-full" class="block text-sm text-white/70 mb-1">آدرس کامل *</label>
              <textarea id="addr-full" class="input-style w-full resize-none" rows="3" placeholder="استان، شهر، خیابان، کوچه..."></textarea>
            </div>
            <div class="flex flex-col md:flex-row items-stretch md:items-center gap-3">
              <button type="submit" class="btn-primary px-4 py-3 rounded-xl w-full md:w-auto">افزودن آدرس</button>
              <span class="text-xs text-white/50">اگر عنوان خالی باشد، خودکار مثل «آدرس 1» ثبت می‌شود</span>
            </div>
          </form>

          <div class="space-y-3">
            ${
              user.addresses.length === 0
                ? `<div class="text-sm text-white/60">هنوز آدرسی ثبت نکرده‌اید.</div>`
                : user.addresses
                    .map(
                      (addr, i) => `
                  <div class="glass rounded-2xl p-4">
                    <div class="flex flex-col md:flex-row md:items-center gap-3 justify-between">
                      <div class="flex items-center gap-2">
                        <span class="text-xl">🏷️</span>
                        <span class="font-bold line-clamp-1">${addr.title || autoTitle(i)}</span>
                        <span class="text-white/60 text-xs md:ml-2">کد پستی: ${addr.postal || '—'}</span>
                      </div>
                      <div class="flex items-center gap-2">
                        <button class="btn-ghost px-3 py-1 rounded-lg" onclick="openEditAddressModal(${i})">ویرایش</button>
                        <button class="btn-ghost text-rose-400 px-3 py-1 rounded-lg" onclick="deleteAddress(${i})">حذف</button>
                      </div>
                    </div>
                  </div>
                `
                    )
                    .join('')
            }
          </div>
        </div>

        ` : ''}

        <!-- TAB: Orders -->
        ${state.profileTab === 'orders' ? `
        <!-- Orders -->
        <div class="glass rounded-2xl p-6 mb-8">
          <h2 class="font-bold text-lg mb-4">سفارش‌های شما و وضعیت آن‌ها</h2>
          ${
            userOrders.length === 0
              ? `<div class="text-sm text-white/60">سفارشی ثبت نشده است.</div>`
              : `
                <div class="space-y-3">
                  ${userOrders
                    .map(order => {
                      const s = getStatusInfo(order.status);
                      return `
                      <div class="glass rounded-xl p-4">
                        <div class="flex items-center justify-between mb-2">
                          <div class="font-mono text-xs">#${String(order.id || '').slice(-8)}</div>
                          <span class="badge ${s.badge}">${s.icon} ${s.label}</span>
                        </div>
                        <div class="flex items-center justify-between">
                          <span class="text-white/60 text-sm">
                            ${
                              window.utils && utils.formatDate
                                ? utils.formatDate(order.created_at)
                                : order.created_at || ''
                            }
                          </span>
                          <span class="text-emerald-400 font-bold">
                            ${
                              window.utils && utils.formatPrice
                                ? utils.formatPrice(order.total)
                                : order.total || ''
                            }
                          </span>
                        </div>
                      </div>
                    `;
                    })
                    .join('')}
                </div>
              `
          }
        </div>

        ` : ''}

        <!-- TAB: Wishlist -->
        ${state.profileTab === 'wishlist' ? `
        <!-- Wishlist -->
        <div class="glass rounded-2xl p-6 mb-8">
          <h2 class="font-bold text-lg mb-4">لیست علاقه‌مندی‌ها ❤️</h2>
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            ${
              wishlist.length === 0
                ? `<div class="text-sm text-white/60 text-center py-6">هنوز محصولی اضافه نکرده‌اید.</div>`
                : wishlist
                    .map((productId, i) => {
                      const wProd = state.products.find(p => p.id === productId) || {};
                      const wImg = wProd.image || wProd.main_image || wProd.mainImage || '';
                      const wTitle = wProd.title || 'محصول';
                      const wPrice = wProd.price || 0;
                      return `
                  <div class="glass rounded-xl p-4 flex items-center gap-3 hover:bg-white/5 transition-colors">
                    <button type="button" onclick="state.selectedProduct=state.products.find(p=>p.id==='${productId}'); if(state.selectedProduct)goTo('product')" class="flex-shrink-0">
                      ${wImg
                        ? `<img src="${utils.escapeHtml(wImg)}" class="w-16 h-16 rounded-xl object-cover hover:opacity-80 transition-opacity" width="64" height="64" loading="lazy" decoding="async" alt="محصول">`
                        : `<div class="w-16 h-16 rounded-xl bg-white/10 flex items-center justify-center text-2xl">📦</div>`
                      }
                    </button>
                    <div class="flex-1 min-w-0">
                      <button type="button" onclick="state.selectedProduct=state.products.find(p=>p.id==='${productId}'); if(state.selectedProduct)goTo('product')" 
                        class="font-bold line-clamp-1 text-right hover:text-violet-300 transition-colors block w-full">${wTitle}</button>
                      <div class="text-sm text-emerald-400 mt-1">
                        ${window.utils && utils.formatPrice ? utils.formatPrice(wPrice) : wPrice}
                      </div>
                    </div>
                    <button class="btn-ghost text-rose-400 px-3 py-1 rounded-lg flex-shrink-0" onclick="removeWishlist(${i})">حذف</button>
                  </div>
                `}).join('')
            }
          </div>
        </div>

        ` : ''}

        <!-- TAB: Tickets -->
        ${state.profileTab === 'tickets' ? `
        <!-- Tickets -->
        <div class="glass rounded-2xl p-6">
          <div class="flex items-center justify-between mb-4">
            <h2 class="font-bold text-lg flex items-center gap-2">
              <span>🎫</span><span>تیکت‌های پشتیبانی</span>
            </h2>
            <button 
              class="btn-primary px-4 py-2 rounded-xl text-sm"
              type="button"
              onclick="openUserTicketModal()"
            >
              ارسال تیکت جدید
            </button>
          </div>

          <div class="mt-2 space-y-3">
            ${
              userTickets.length === 0
                ? `<div class="text-sm text-white/60">تیکتی ثبت نشده است.</div>`
                : userTickets
                    .map(t => {
                      const msgs = normalizeTicketMessages(t);
                      const lastMsg = msgs[msgs.length - 1];
                      const priorityLabel = t.priority === 'urgent' ? 'فوری' : 'عادی';
                      const priorityBadge =
                        t.priority === 'urgent'
                          ? 'badge-danger'
                          : 'badge-new';

                      return `
                  <div class="glass rounded-xl p-4">
                    <div class="flex items-center justify-between mb-2">
                      <div class="font-mono text-xs">#${String(t.id || '').slice(-6)}</div>
                      <div class="flex items-center gap-2">
                        <span class="badge ${
                          t.status === 'open' ? 'badge-processing' : 'badge-delivered'
                        }">
                          ${t.status === 'open' ? 'باز' : 'بسته'}
                        </span>
                        <span class="badge ${priorityBadge}">
                          ${priorityLabel}
                        </span>
                      </div>
                    </div>
                    <div class="text-sm font-semibold mb-1">${t.subject || ''}</div>
                    ${
                      lastMsg
                        ? `<div class="text-xs text-white/60 mb-2 line-clamp-1">
                            ${
                              lastMsg.from === 'user'
                                ? 'شما: '
                                : lastMsg.from === 'admin'
                                ? 'مدیر: '
                                : 'AI: '
                            }${lastMsg.text}
                          </div>`
                        : ''
                    }
                    <div class="space-y-2 max-h-44 overflow-auto">
                      ${
                        msgs
                          .map(
                            m => `
                          <div class="text-xs ${
                            m.from === 'user'
                              ? 'text-white/80'
                              : m.from === 'ai'
                              ? 'text-violet-300'
                              : 'text-emerald-300'
                          }">
                            <span class="font-bold">
                              ${
                                m.from === 'user'
                                  ? 'شما'
                                  : m.from === 'ai'
                                  ? 'AI'
                                  : 'مدیر'
                              }:
                            </span>
                            <span>${m.text}</span>
                            <span class="text-white/50">
                              - ${
                                window.utils && utils.formatDateTime
                                  ? utils.formatDateTime(m.at)
                                  : m.at || ''
                              }
                            </span>
                          </div>
                        `
                          )
                          .join('')
                      }
                    </div>
                    ${
                      t.status === 'open'
                        ? `
                          <form class="mt-3" onsubmit="event.preventDefault(); replyTicket('${t.id}', this.reply.value); this.reset();">
                            <div class="flex gap-2">
                              <label class="sr-only" for="ticket-reply-${t.id}">پاسخ شما</label>
                              <input id="ticket-reply-${t.id}" name="reply" class="flex-1 input-style" placeholder="پاسخ شما..." required>
                              <button class="btn-ghost px-4 rounded-xl" type="submit">ارسال</button>
                            </div>
                          </form>
                        `
                        : ''
                    }
                  </div>
                `;
                    })
                    .join('')
            }
          </div>
        </div>

        ` : ''}

        <!-- TAB: Settings -->
        ${state.profileTab === 'settings' ? `
        <div class="space-y-6">

          <!-- اطلاعات حساب -->
          <div class="glass rounded-2xl p-4 sm:p-6">
            <h2 class="text-lg font-bold mb-5 flex items-center gap-2"><span>👤</span><span>مشخصات حساب</span></h2>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm mb-6">
              <div class="glass rounded-xl p-3">
                <div class="text-white/60 text-xs mb-1">نام</div>
                <div class="font-medium">${user.name || '—'}</div>
              </div>
              <div class="glass rounded-xl p-3">
                <div class="text-white/60 text-xs mb-1">ایمیل</div>
                <div class="font-medium break-all">${user.email || '—'}</div>
              </div>
              <div class="glass rounded-xl p-3">
                <div class="text-white/60 text-xs mb-1">شماره موبایل</div>
                <div class="font-medium" dir="ltr">${user.phone || '—'}</div>
              </div>
              <div class="glass rounded-xl p-3">
                <div class="text-white/60 text-xs mb-1">شناسه کاربری</div>
                <div class="font-mono text-xs text-white/60">${user.id || '—'}</div>
              </div>
            </div>

            <form onsubmit="event.preventDefault(); updateUserNationalId();" class="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
              <div class="flex-1">
                <label for="settings-nid" class="block text-sm text-white/70 mb-1">کد ملی (۱۰ رقمی)</label>
                <input id="settings-nid" class="input-style w-full text-left" dir="ltr" inputmode="numeric" maxlength="10"
                  value="${user.nationalId || ''}" placeholder="1234567890" oninput="numericMask(this, 10)">
              </div>
              <button type="submit" class="btn-primary px-6 py-3 rounded-xl font-bold whitespace-nowrap">ذخیره کد ملی</button>
            </form>
          </div>

          <!-- منطقه خطر -->
          <div class="rounded-2xl p-4 sm:p-6 border border-rose-500/20 bg-rose-500/5">
            <h2 class="text-lg font-bold mb-2 flex items-center gap-2 text-rose-300"><span>⚠️</span><span>منطقه خطر</span></h2>
            <p class="text-white/50 text-sm mb-4 leading-relaxed">
              حذف حساب کاربری، تمام اطلاعات پروفایل، آدرس‌ها و علاقه‌مندی‌های شما را برای همیشه پاک می‌کند.
              این عملیات غیرقابل بازگشت است. سوابق سفارش‌ها و تیکت‌های پشتیبانی شما (بدون اطلاعات هویتی) برای الزامات مالی نگه‌داری می‌شود.
            </p>
            <button type="button" onclick="openDeleteAccountConfirm()" class="btn-ghost text-rose-400 border border-rose-500/30 px-5 py-2.5 rounded-xl text-sm font-medium">
              حذف دائمی حساب کاربری
            </button>
          </div>

        </div>
        ` : ''}

      </main>
      ${renderUserTicketModal()}

    `;
  }

  // ───────── Expose ─────────
  window.renderProfilePage    = renderProfilePage;
  window.navigate             = navigate;
  window.logoutUser           = logoutUser;
  window.numericMask          = numericMask;
  window.updateUserProfile    = updateUserProfile;
  window.updateUserNationalId = updateUserNationalId;
  window.openDeleteAccountConfirm = openDeleteAccountConfirm;
  window.performAccountDeletion   = performAccountDeletion;
  window.addAddressFromForm   = addAddressFromForm;
  window.openEditAddressModal = openEditAddressModal;
  window.saveEditedAddress    = saveEditedAddress;
  window.deleteAddress        = deleteAddress;
  window.removeWishlist       = removeWishlist;
  window.createTicketUser     = createTicketUser;
  window.replyTicket          = replyTicket;
  window.openUserTicketModal  = openUserTicketModal;
  window.closeUserTicketModal = closeUserTicketModal;
})();

//═════════════════════════════════════════════════════════════════════════════════
// 404 PAGE
//═════════════════════════════════════════════════════════════════════════════════
function renderNotFoundPage() {
  const path = (typeof location !== 'undefined' ? location.pathname : '');

  return `
    ${typeof renderHeader === 'function' ? renderHeader() : ''}

    <main id="main-content" class="max-w-2xl mx-auto px-4 lg:px-8 py-16 lg:py-24 text-center">
      <div class="text-7xl mb-6">🧭</div>
      <h1 class="text-2xl lg:text-4xl font-black mb-4">این صفحه پیدا نشد</h1>
      <p class="text-white/70 mb-2">آدرسی که باز کرده‌اید در فروشگاه وجود ندارد یا حذف شده است.</p>
      ${path && path !== '/' ? `<p class="text-xs text-white/40 mb-8 font-mono break-all" dir="ltr">${utils.escapeHtml(path)}</p>` : '<div class="mb-8"></div>'}
      <div class="flex flex-col sm:flex-row gap-3 justify-center">
        <button type="button" onclick="goTo('shop')" class="btn-primary px-6 py-3 rounded-xl font-bold">رفتن به فروشگاه</button>
        <button type="button" onclick="goTo('home')" class="btn-ghost px-6 py-3 rounded-xl font-bold">صفحه اصلی</button>
      </div>
      <p class="text-white/50 text-xs mt-8">اگر فکر می‌کنید اشتباهی رخ داده، از <a href="/contact" class="text-violet-300 underline" onclick="event.preventDefault(); goTo('contact')">صفحه تماس</a> به ما اطلاع دهید.</p>
    </main>

    ${typeof renderFooter === 'function' ? renderFooter() : ''}
  `;
}

window.renderNotFoundPage = renderNotFoundPage;

//═════════════════════════════════════════════════════════════════════════════════
// CHECKOUT PAGE
// File: assets/js/checkout page.js
//═════════════════════════════════════════════════════════════════════════════════
(function () {
  function renderCheckoutPage() {
    if (!state.user || state.cart.length === 0) {
      goTo('cart');
      return '';
    }

    const user = state.user;
    user.addresses = Array.isArray(user.addresses) ? user.addresses : [];

    const total = getCartTotal();
    const shipping = total >= 500000 ? 0 : 30000;
    const coupon = checkoutCouponState();
    const discount = coupon.applied ? Math.min(coupon.discount, total) : 0;
    const finalTotal = Math.max(0, total - discount) + shipping;

    return `
      ${typeof renderHeader === 'function' ? renderHeader() : ''}

      <main id="main-content" class="max-w-3xl mx-auto px-4 lg:px-8 py-8 lg:py-12">
        <h1 class="text-2xl lg:text-4xl font-black mb-8">تکمیل سفارش</h1>

        <form id="checkout-form" onsubmit="event.preventDefault(); handleCheckoutSubmit(${finalTotal})">
          <div class="grid gap-6">

            <!-- Customer info -->
            <div class="glass rounded-2xl p-6">
              <h2 class="font-bold text-lg mb-5 flex items-center gap-2">
                <span>👤</span> اطلاعات خریدار
              </h2>
              <div class="grid gap-4 grid-cols-1 lg:grid-cols-2">
                 <div>
                  <label for="co-name" class="block text-sm text-white/70 mb-2">نام و نام خانوادگی *</label>
                  <input type="text" id="co-name" name="name" required minlength="3"
                    class="w-full input-style" placeholder="نام کامل"
                    value="${user.name || ''}">
                </div>
                 <div>
                  <label for="co-phone" class="block text-sm text-white/70 mb-2">شماره موبایل *</label>
                  <input type="tel" id="co-phone" name="phone" required pattern="09[0-9]{9}"
                    class="w-full input-style text-left" dir="ltr" placeholder="09123456789"
                    value="${user.phone || ''}">
                </div>
              </div>
            </div>

            <!-- Address management -->
            <div class="glass rounded-2xl p-6">
              <h2 class="font-bold text-lg mb-5 flex items-center gap-2">
                <span>📍</span> آدرس تحویل
              </h2>

              ${user.addresses.length > 0 ? `
                <div class="mb-5">
                  <div class="text-sm text-white/60 mb-2">انتخاب از آدرس‌های ذخیره‌شده:</div>
                  <div class="space-y-2">
                    ${user.addresses.map((addr, i) => `
                      <label class="flex items-center gap-3 glass rounded-xl p-3 cursor-pointer hover:bg-white/5">
                        <input type="radio" name="savedAddress" value="${i}" ${i === 0 ? 'checked' : ''} id="field-savedAddress">
                        <span class="text-sm">${addr}</span>
                        <button type="button" class="ml-auto btn-ghost text-rose-400 px-2 py-1 rounded-lg"
                          onclick="removeSavedAddress(${i})">حذف</button>
                      </label>
                    `).join('')}
                  </div>
                </div>
              ` : `
                <div class="text-sm text-white/60 mb-4">هیچ آدرس ذخیره‌شده‌ای ندارید. لطفاً آدرس خود را وارد کنید.</div>
              `}

              <div for="co-address" class="grid gap-4">
                <div>
                  <label for="co-address" class="block text-sm text-white/70 mb-2">${user.addresses.length > 0 ? 'یا آدرس جدید' : 'آدرس کامل *'}</label>
                  <textarea id="co-address" name="address" ${user.addresses.length > 0 ? '' : 'required'} rows="3"
                    class="w-full input-style resize-none" placeholder="استان، شهر، خیابان، کوچه، پلاک، واحد..."></textarea>
                </div>

                <div class="flex items-center gap-3">
                  <button type="button" class="btn-ghost px-4 py-2 rounded-xl"
                    onclick="addNewAddressFromCheckout()">افزودن به آدرس‌های ذخیره‌شده</button>
                  <span class="text-xs text-white/50">حداکثر ۱۰ آدرس قابل ذخیره است</span>
                </div>
              </div>
            </div>

            <!-- Order summary -->
            <div class="glass rounded-2xl p-6">
              <h2 class="font-bold text-lg mb-5 flex items-center gap-2">
                <span>🧾</span> خلاصه سفارش
              </h2>

              <div class="space-y-3 mb-5">
                ${state.cart.map(item => `
                  <div class="flex items-center justify-between text-sm py-2 border-b border-white/5">
                    <div class="flex items-center gap-3">
                      <span class="text-xl">${item.image || '📦'}</span>
                      <span class="text-white/80">${utils.escapeHtml(item.title)}</span>
                      <span class="text-white/60">× ${item.qty}</span>
                    </div>
                    <span>${utils.formatPrice(item.price * item.qty)}</span>
                  </div>
                `).join('')}
              </div>

              <div class="mb-4">
                <label for="co-coupon" class="block text-sm text-white/70 mb-2">کد تخفیف</label>
                ${coupon.applied
                  ? `<div class="flex items-center justify-between gap-3 glass rounded-xl px-4 py-3">
                       <div class="text-sm">
                         <span class="font-bold text-emerald-400">${utils.escapeHtml(coupon.code)}</span>
                         <span class="text-white/60 mr-2">${utils.escapeHtml(coupon.label || '')}</span>
                       </div>
                       <button type="button" onclick="removeCoupon()" class="btn-ghost text-rose-400 px-3 py-1.5 rounded-lg text-xs">حذف</button>
                     </div>`
                  : `<div class="flex gap-2">
                       <input id="co-coupon" name="coupon" class="flex-1 input-style text-left" dir="ltr" maxlength="40"
                         placeholder="مثال: WELCOME10" value="${utils.escapeHtml(coupon.draft || '')}"
                         autocomplete="off" ${coupon.applying ? 'disabled' : ''}>
                       <button type="button" onclick="applyCoupon()" class="btn-ghost px-4 rounded-xl text-sm font-bold" ${coupon.applying ? 'disabled' : ''}>
                         ${coupon.applying ? 'در حال بررسی...' : 'اعمال'}
                       </button>
                     </div>
                     <p class="text-xs text-white/50 mt-2">کد تخفیف در سرور بررسی و روی مبلغ نهایی اعمال می‌شود.</p>`}
              </div>

              <div class="space-y-3 pt-3 border-t border-white/10">
                <div class="flex justify-between text-sm">
                  <span class="text-white/60">جمع کالاها</span>
                  <span>${utils.formatPrice(total)}</span>
                </div>
                ${discount > 0 ? `<div class="flex justify-between text-sm text-emerald-400">
                  <span>تخفیف (${utils.escapeHtml(coupon.code)})</span>
                  <span>− ${utils.formatPrice(discount)}</span>
                </div>` : ''}
                <div class="flex justify-between text-sm">
                  <span class="text-white/60">هزینه ارسال</span>
                  <span class="${shipping === 0 ? 'text-emerald-400' : ''}">${shipping === 0 ? 'رایگان' : utils.formatPrice(shipping)}</span>
                </div>
                <div class="flex justify-between items-center pt-3 border-t border-white/10">
                  <span class="font-bold">مبلغ قابل پرداخت:</span>
                  <span class="text-2xl font-black text-emerald-400">${utils.formatPrice(finalTotal)}</span>
                </div>
              </div>
            </div>

            <!-- Submit -->
            <button type="submit" class="w-full btn-success py-5 rounded-2xl font-bold text-lg flex items-center justify-center gap-3" ${state.loading ? 'disabled' : ''}>
              ${state.loading ? `<span class="animate-pulse-slow">در حال ثبت سفارش...</span>` : `<span>✓</span><span>پرداخت و ثبت سفارش</span>`}
            </button>
          </div>
        </form>
      </main>

      ${typeof renderFooter === 'function' ? renderFooter() : ''}
    `;
  }

  // ───────── Coupon state (checkout) ─────────
  function checkoutCouponState() {
    if (!state.checkoutCoupon || typeof state.checkoutCoupon !== 'object') {
      state.checkoutCoupon = { code: '', draft: '', label: '', discount: 0, applied: false, applying: false };
    }
    return state.checkoutCoupon;
  }

  async function applyCoupon() {
    const current = checkoutCouponState();
    const input = document.getElementById('co-coupon');
    const code = String((input && input.value) || current.draft || '').trim();

    if (code === '') {
      toast('کد تخفیف را وارد کنید', 'warning');
      return;
    }
    if (!window.API) {
      toast('ارتباط با سرور برقرار نیست', 'error');
      return;
    }

    const items = state.cart.map(function (c) { return { id: c.id, qty: c.qty }; });
    state.checkoutCoupon = { code: '', draft: code, label: '', discount: 0, applied: false, applying: true };
    render();

    try {
      const data = await API.checkCoupon(code, items);
      const discount = Number(data && data.discount) || 0;
      if (discount <= 0 || !data.code) {
        state.checkoutCoupon = { code: '', draft: code, label: '', discount: 0, applied: false, applying: false };
        toast('این کد تخفیفی برای سبد شما اعمال نکرد', 'warning');
      } else {
        state.checkoutCoupon = {
          code: String(data.code),
          draft: String(data.code),
          label: String(data.label || ''),
          discount: discount,
          applied: true,
          applying: false
        };
        toast('✅ کد تخفیف اعمال شد');
      }
    } catch (err) {
      state.checkoutCoupon = { code: '', draft: code, label: '', discount: 0, applied: false, applying: false };
      toast(err.message || 'این کد تخفیف معتبر نیست', 'error');
    }
    render();
  }

  function removeCoupon() {
    state.checkoutCoupon = { code: '', draft: '', label: '', discount: 0, applied: false, applying: false };
    render();
  }

  // Helpers for address management inside checkout
  window.removeSavedAddress = function (index) {
    if (!state.user) return;
    const arr = Array.isArray(state.user.addresses) ? state.user.addresses : [];
    if (index >= 0 && index < arr.length) {
      arr.splice(index, 1);
      toast('آدرس حذف شد');
      render();
    }
  };

  window.addNewAddressFromCheckout = function () {
    if (!state.user) return;
    const textarea = document.getElementById('co-address');
    const addr = (textarea?.value || '').trim();
    if (!addr) { toast('آدرس جدید خالی است', 'warning'); return; }
    const arr = Array.isArray(state.user.addresses) ? state.user.addresses : (state.user.addresses = []);
    if (arr.length >= 10) { toast('حداکثر ۱۰ آدرس مجاز است', 'warning'); return; }
    arr.push(addr);
    toast('✅ آدرس جدید ذخیره شد');
    render();
  };

  window.handleCheckoutSubmit = async function (amount) {
    if (!state.user) {
      toast('ابتدا وارد حساب شوید', 'warning');
      goTo('login');
      setTimeout(() => utils.scrollTop(), 0);
      return;
    }
    if (!state.cart || state.cart.length === 0) {
      toast('سبد خرید خالی است', 'warning');
      return;
    }

    const form = document.getElementById('checkout-form');
    // `form.name` is the form's own attribute — read inputs via form.elements.
    const val = function (n) {
      const el = form && form.elements ? form.elements[n] : null;
      return el && typeof el.value === 'string' ? el.value.trim() : '';
    };
    const name = val('name');
    const phone = val('phone');
    const addressText = val('address');
    const savedIndexRaw = form && form.elements && form.elements['savedAddress']
      ? form.elements['savedAddress'].value
      : '';

    if (name.length < 3) { toast('نام باید حداقل ۳ کاراکتر باشد', 'warning'); return; }
    if (!/^09[0-9]{9}$/.test(phone)) { toast('شماره موبایل نامعتبر است', 'warning'); return; }

    let finalAddress = '';
    if (String(savedIndexRaw).length) {
      const arr = Array.isArray(state.user.addresses) ? state.user.addresses : [];
      const picked = arr[Number(savedIndexRaw)];
      finalAddress = typeof picked === 'string' ? picked : (picked && picked.full) || '';
    }
    if (!finalAddress) finalAddress = addressText;
    if (!finalAddress) { toast('آدرس تحویل را انتخاب یا وارد کنید', 'warning'); return; }

    // Display only: the server recalculates items, shipping and the total.
    const previewTotal = typeof amount === 'number' && amount > 0 ? amount : getCartTotal();

    state.confirmModal = {
      type: 'payment',
      title: 'تایید و ثبت سفارش',
      message: `مبلغ قابل پرداخت: <b>${utils.formatPrice(previewTotal)}</b><br>
        <span class="text-xs text-white/50">مبلغ نهایی و موجودی توسط سرور بررسی می‌شود.</span>`,
      icon: '💳',
      confirmText: 'ثبت سفارش',
      confirmClass: 'btn-success',
      onConfirm: () => submitCheckout({ name: name, phone: phone, address: finalAddress })
    };
    render();
  };

  async function submitCheckout(payload) {
    state.confirmModal = null;
    state.loading = true;
    render();

    if (!window.API) {
      state.loading = false;
      toast('ارتباط با سرور برقرار نیست', 'error');
      render();
      return;
    }

    try {
      const items = state.cart.map(function (c) { return { id: c.id, qty: c.qty }; });
      const couponState = checkoutCouponState();
      const data = await API.orders.create({
        items: items,
        name: payload.name,
        phone: payload.phone,
        address: payload.address,
        coupon: couponState.applied ? couponState.code : undefined
      });
      const payment = (data && data.payment) || { mode: 'offline' };
      const order = (data && data.order) || {};

      if (payment.mode === 'gateway' && payment.redirectUrl) {
        toast('در حال انتقال به درگاه پرداخت...', 'info');
        window.location.href = payment.redirectUrl;
        return;
      }

      if (payment.mode === 'sandbox') {
        state.loading = false;
        state.confirmModal = {
          type: 'sandboxPayment',
          title: 'پرداخت آزمایشی (Sandbox)',
          icon: '🧪',
          message: payment.notice || 'هیچ پرداخت واقعی انجام نمی‌شود.',
          confirmText: 'تکمیل پرداخت آزمایشی',
          confirmClass: 'btn-primary',
          onConfirm: async function () {
            state.confirmModal = null;
            try {
              await API.orders.sandboxCapture(order.id);
              finishCheckout(order.id);
            } catch (e) {
              toast(e.message || 'پرداخت آزمایشی ناموفق بود', 'error');
              render();
            }
          }
        };
        render();
        return;
      }

      finishCheckout(order.id, payment.mode);
    } catch (err) {
      toast(err.message || 'ثبت سفارش ناموفق بود', 'error');
    } finally {
      state.loading = false;
      render();
    }
  }

  function finishCheckout(orderId, mode) {
    state.cart = [];
    state._myOrdersLoaded = false;
    try { if (window.AryaDB) AryaDB.upsert('cart', { id: 'current', items: [] }); } catch (e) {}

    toast(mode === 'sandbox'
      ? '✅ سفارش آزمایشی ثبت شد (پرداخت واقعی نبود)'
      : '✅ سفارش شما با موفقیت ثبت شد');
    if (window.API) API.loadMyOrders();
    state.profileTab = 'orders';
    goTo('profile');
    setTimeout(function () { utils.scrollTop(); }, 0);
    render();
  }

  // Expose renderer
  window.renderCheckoutPage = renderCheckoutPage;
  window.applyCoupon         = applyCoupon;
  window.removeCoupon        = removeCoupon;
})();

//═════════════════════════════════════════════════════════════════════════════
// CART PAGE
// File: assets/js/cart page.js
//═══════════════════════════════════════════════════════════════════════════
function renderCartPage() {
  const total = getCartTotal();
  const originalTotal = getCartOriginalTotal();
  const discount = getCartDiscount();
  const FREE_SHIPPING_THRESHOLD = 500000;
  const SHIPPING_COST = total >= FREE_SHIPPING_THRESHOLD ? 0 : 30000;

  return `
    ${renderHeader()}
    <main id="main-content" class="max-w-4xl mx-auto px-4 lg:px-8 py-8 lg:py-12">
      <h1 class="text-2xl lg:text-4xl font-black mb-8">سبد خرید</h1>
      
      ${state.cart.length === 0 ? `
        <div class="glass rounded-3xl p-16 text-center animate-fade">
          <div class="text-8xl mb-6 animate-float">🛒</div>
          <h2 class="text-2xl font-bold mb-3">سبد خرید شما خالی است</h2>
          <p class="text-white/60 mb-8">محصولات مورد علاقه خود را به سبد اضافه کنید</p>
          <div class="flex items-center justify-center gap-3">
            <button onclick="goTo('shop'); setTimeout(()=>utils.scrollTop(),0)" class="btn-primary px-10 py-4 rounded-2xl font-bold text-lg">
              مشاهده محصولات
            </button>
            <button onclick="goTo('home'); setTimeout(()=>utils.scrollTop(),0)" class="glass px-6 py-4 rounded-2xl font-bold text-sm">
              بازگشت به خانه
            </button>
          </div>
        </div>
      ` : `
        <div class="grid lg:grid-cols-3 gap-6">
          <!-- Cart Items -->
          <div class="lg:col-span-2 space-y-4">
            ${state.cart.map((item, i) => {
              const product = state.products.find(p => p.id === item.id) || {};
              const itemDiscountPercent = utils.calculateDiscount(item.original_price, item.price);
              const disablePlus = product && item.qty >= (product.stock || 99);

              return `
                <div class="glass rounded-2xl p-5 flex gap-4 animate-fade" style="animation-delay: ${i * 0.08}s">
                  <div class="w-20 h-20 lg:w-24 lg:h-24 bg-white/5 rounded-xl flex items-center justify-center text-4xl lg:text-5xl flex-shrink-0 overflow-hidden">
                    ${item.image || '📦'}
                  </div>
                  <div class="flex-1 min-w-0">
                    <h3 class="font-bold text-sm lg:text-base truncate mb-1">${utils.escapeHtml(item.title)}</h3>
                    <div class="flex items-center gap-2 mb-3">
                      <span class="text-emerald-400 font-bold">${utils.formatPrice(item.price)}</span>
                      ${item.original_price && item.original_price > item.price ? `
                        <span class="text-white/60 line-through text-xs">${utils.formatPrice(item.original_price)}</span>
                      ` : ''}
                      ${itemDiscountPercent > 0 ? `<span class="badge badge-discount text-xs">${itemDiscountPercent}%</span>` : ''}
                    </div>
                    <div class="flex items-center gap-3">
                      <button onclick="updateCartQuantity('${item.id}', ${Math.max(1, item.qty - 1)})"
                        class="w-9 h-9 glass rounded-xl flex items-center justify-center hover:bg-white/10 transition-all text-lg font-bold"
                        ${item.qty <= 1 ? 'disabled' : ''}>−</button>
                      <span class="w-10 text-center font-bold text-lg">${item.qty}</span>
                      <button onclick="updateCartQuantity('${item.id}', ${item.qty + 1})"
                        class="w-9 h-9 glass rounded-xl flex items-center justify-center transition-all text-lg font-bold ${disablePlus ? 'opacity-50 cursor-not-allowed' : 'hover:bg-white/10'}"
                        ${disablePlus ? 'disabled' : ''}>+</button>
                    </div>
                    ${product?.stock ? `<div class="mt-2 text-[11px] text-white/60">موجودی: ${product.stock} عدد</div>` : ''}
                  </div>
                  <div class="flex flex-col items-end justify-between">
                    <button onclick="removeFromCart('${item.id}')" class="p-2 text-rose-400 hover:bg-rose-500/20 rounded-xl transition-all">🗑️</button>
                    <span class="text-white/60 text-sm font-medium">${utils.formatPrice(item.price * item.qty)}</span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <!-- Order Summary -->
          <div class="lg:col-span-1">
            <div class="glass rounded-2xl p-6 sticky top-28">
              <h2 class="font-bold text-lg mb-5">خلاصه سفارش</h2>
              <div class="space-y-4 mb-6">
                <div class="flex justify-between text-sm">
                  <span class="text-white/60">قیمت کالاها (${getCartCount()})</span>
                  <span>${utils.formatPrice(originalTotal)}</span>
                </div>
                ${discount > 0 ? `
                  <div class="flex justify-between text-sm">
                    <span class="text-white/60">تخفیف</span>
                    <span class="text-emerald-400">- ${utils.formatPrice(discount)}</span>
                  </div>
                ` : ''}
                <div class="flex justify-between text-sm">
                  <span class="text-white/60">هزینه ارسال</span>
                  <span class="${SHIPPING_COST === 0 ? 'text-emerald-400' : ''}">
                    ${SHIPPING_COST === 0 ? 'رایگان' : utils.formatPrice(SHIPPING_COST)}
                  </span>
                </div>
              </div>
              <div class="border-t border-white/10 pt-5 mb-6">
                <div class="flex justify-between items-center">
                  <span class="font-bold">مبلغ قابل پرداخت:</span>
                  <span class="text-2xl font-black text-emerald-400">${utils.formatPrice(total + SHIPPING_COST)}</span>
                </div>
              </div>
              ${state.user ? `
                <button onclick="startPayment(${total + SHIPPING_COST})"
                  class="w-full btn-success py-4 rounded-xl font-bold text-base flex items-center justify-center gap-2">
                  <span>✓</span><span>ادامه فرآیند خرید</span>
                </button>
              ` : `
                <div class="text-center">
                  <p class="text-white/60 text-sm mb-4">برای ثبت سفارش وارد حساب خود شوید</p>
                  <button onclick="goTo('login'); setTimeout(()=>utils.scrollTop(),0)" class="w-full btn-primary py-4 rounded-xl font-bold">ورود / ثبت‌نام</button>
                </div>
              `}
              ${total < FREE_SHIPPING_THRESHOLD ? `
                <p class="text-center text-xs text-white/50 mt-4">🚚 ${utils.formatPrice(FREE_SHIPPING_THRESHOLD - total)} تا ارسال رایگان</p>
              ` : ''}
            </div>
          </div>
        </div>
      `}
    </main>
    ${state.page !== 'cart' && state.page !== 'login' && state.page !== 'profile' ? renderFooter() : ''}
  `;
}

// PAYMENT HANDLER (aligned with CRUD Orders)
async function startPayment(amount) {
  // A payment can no longer be "completed" in the browser. This only routes the
  // shopper to checkout; api.php recalculates the total and creates the order.
  if (!state.user) {
    toast('ابتدا وارد حساب شوید', 'warning');
    goTo('login');
    setTimeout(() => utils.scrollTop(), 0);
    return;
  }
  if (!state.cart || state.cart.length === 0) {
    toast('سبد خرید خالی است', 'warning');
    return;
  }
  goTo('checkout');
  setTimeout(() => utils.scrollTop(), 0);
}
