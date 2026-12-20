const c = n => `rgb(var(--${n}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: { extend: { colors: { bg: c('bg'), panel: c('panel'), panel2: c('panel2'), line: c('line'), ink: c('ink'), mute: c('mute'), accent: c('accent'), good: c('good'), bad: c('bad'), warn: c('warn') },
    fontFamily: { sans: ['Inter','ui-sans-serif','system-ui','-apple-system','Segoe UI','Roboto','sans-serif'] } } },
  plugins: [],
};
