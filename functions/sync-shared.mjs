// الملفات المشتركة بين السيرفر والواجهة: الأصل في functions/src، ونسخة في src/shared.
// ليه نسخة؟ العنوان التاني (web.app، للي شبكته قافلة GitHub Pages) بيقدّم فولدري src وassets بس، فأي ملف واجهة بيستورد من functions/src مابيفتحش هناك.
// بعد تعديل أي أصل: node functions/sync-shared.mjs (والاختبار shared-files بيقع لو اتنسيت).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SHARED = ['account-model', 'accounting', 'ads-dash', 'brand-traits', 'brand-types', 'camp-sizes', 'channel-issue-model', 'daily-model', 'dialect-text', 'dialect-words', 'english', 'english-words', 'factory-model', 'invoice-model', 'lang', 'ledgers', 'library-model', 'lines', 'lines-ar', 'lines-sa', 'lines-sd', 'lines-ye', 'order-no', 'order-origin', 'piece-chat', 'plan-script', 'post-checks', 'redirects', 'ref-link', 'ship-watch-model', 'task-crew', 'task-due', 'task-edit', 'task-files', 'task-land', 'task-link', 'task-stage', 'team-work', 'task-work', 'work-chat'];
export const srcOf = n => fileURLToPath(new URL(`./src/${n}.js`, import.meta.url));
export const copyOf = n => fileURLToPath(new URL(`../src/shared/${n}.js`, import.meta.url));
export const copyText = n => `// نسخة تلقائية من functions/src/${n}.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs\n` + readFileSync(srcOf(n), 'utf8').replaceAll('\r\n', '\n');

if (process.argv[1] === fileURLToPath(import.meta.url)) for (const n of SHARED) writeFileSync(copyOf(n), copyText(n));
