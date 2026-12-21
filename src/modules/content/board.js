// لوحة خط الإنتاج (الكانبان) في استوديو المحتوى: نفس داتا وإجراءات «مطلوب مني» بس لكل القطع
import { render as mine } from './mine.js';
export const render = ctx => mine({ ...ctx, board: true });
