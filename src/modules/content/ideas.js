// «أفكاري» في استوديو المحتوى: أفكار الشخص نفسه ووصلت فين + إضافة فكرة جديدة (بنفس سيرفر الاستوديو)
import { render as mine } from './mine.js';
export const render = ctx => mine({ ...ctx, myIdeas: true });
