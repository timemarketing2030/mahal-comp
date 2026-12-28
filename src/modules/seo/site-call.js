// نداء السيرفر لحاجة على موقع المتجر. «unavailable» = استضافة الموقع رفضت قبل أي كتابة، فالإعادة آمنة (السيرفر بيرد من نسخة تانية).
const WAITS = [1500, 3000, 5000, 8000];
export async function siteCall(store, name, data) {
  for (let i = 0; ; i++) {
    try { return await store.call(name, data); }
    catch (e) { if (e.code !== 'functions/unavailable' || i >= WAITS.length) throw e; await new Promise(z => setTimeout(z, WAITS[i])); }
  }
}
