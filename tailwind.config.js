/**
 * Tailwind build configuration.
 *
 * The storefront used the Play CDN (400 KB of runtime JavaScript) in
 * production. This config generates the same utilities at build time.
 *
 *   npm install && npm run build:css
 */
module.exports = {
  content: [
    './index.html',
    './admin.html',
    './assets/js/**/*.js'
  ],
  theme: {
    extend: {}
  },
  corePlugins: {
    // Preflight reset is kept: the layout depends on it.
  },
  plugins: [
    // The article markup already uses `prose prose-invert`; the Play CDN never
    // shipped this plugin, so the article was unstyled until now.
    require('@tailwindcss/typography')
  ]
};
