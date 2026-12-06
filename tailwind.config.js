/** Tailwind برای «یک‌بار بیلد» — جانشین کامپایل زمان‌اجرا (assets/js/tailwind-cdn.js).
 *  content همهٔ فایل‌هایی است که کلاس تولید می‌کنند: HTMLها و اسکریپت‌های ویترین/پنل.
 */
module.exports = {
  content: ['./index.html', './admin.html', './404.html', './assets/js/**/*.js'],
  theme: { extend: {} },
  plugins: [],
  // هیچ کلاسی در زمان اجرا ساخته نمی‌شود (بدون الحاق رشته‌ای)؛ اگر روزی چنین شد،
  // الگو را اینجا safelist کنید.
  safelist: []
};
