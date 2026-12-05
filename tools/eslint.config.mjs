// @eslint/js·globals 패키지가 없어 eslint:recommended 핵심 규칙을 직접 나열
const rules = Object.fromEntries(['no-undef','no-redeclare','no-dupe-keys','no-dupe-args','no-unreachable','no-constant-condition','no-self-assign',
  'no-empty','no-fallthrough','no-func-assign','use-isnan','valid-typeof','no-cond-assign','no-dupe-else-if','no-duplicate-case','no-sparse-arrays',
  'no-unsafe-finally','no-unsafe-negation','getter-return','no-loss-of-precision','no-const-assign','no-unused-private-class-members',
  'no-self-compare','no-unmodified-loop-condition','no-unused-expressions','no-shadow-restricted-names','no-global-assign','no-obj-calls'].map(r => [r, 'error']));
rules['no-empty'] = ['error', { allowEmptyCatch: true }];
rules['no-unused-vars'] = ['warn', { vars: 'local', args: 'none', caughtErrors: 'none' }];
const common = { Math:1, JSON:1, Date:1, Number:1, String:1, Object:1, Array:1, isNaN:1, isFinite:1, parseInt:1, parseFloat:1, encodeURIComponent:1,
  decodeURIComponent:1, console:1, Error:1, Set:1, Map:1, Infinity:1, Promise:1, RegExp:1, Boolean:1, undefined:1, NaN:1 };
const g = o => Object.fromEntries(Object.keys(o).map(k => [k, 'readonly']));
export default [
  { files: ['code.js'], languageOptions: { ecmaVersion: 2020, sourceType: 'script', globals: g({ ...common,
      PropertiesService:1, CacheService:1, UrlFetchApp:1, HtmlService:1, Utilities:1, Logger:1, Session:1, ScriptApp:1 }) },
    rules: { ...rules, 'no-unused-vars': ['warn', { vars: 'local', args: 'none', caughtErrors: 'none' }] } },
  { files: ['client.js'], languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: g({ ...common,
      URLSearchParams:1, SpeechSynthesisUtterance:1, Element:1, MediaMetadata:1, Blob:1, Audio:1, DataView:1, ArrayBuffer:1, window:1, document:1, navigator:1, localStorage:1, location:1, setTimeout:1, clearTimeout:1, setInterval:1, clearInterval:1,
      requestAnimationFrame:1, google:1, performance:1, URL:1, Image:1, getComputedStyle:1, matchMedia:1, alert:1, history:1, addEventListener:1 }) },
    rules }
];
