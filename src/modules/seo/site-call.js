// نداء السيرفر لحاجة على موقع المتجر. «unavailable» = استضافة الموقع رفضت قبل أي كتابة، فالإعادة آمنة (السيرفر بيرد من نسخة تانية).
// القراية بتتعاد كمان لو الاتصال اتقطع. الحفظ لأ، عشان ممكن يكون اتنفذ.
const READS = ['get', 'list', 'cats', 'cat', 'state', 'redirects'];
const WAITS = [1500, 3000, 5000, 8000];
export async function siteCall(store, name, data) {
  for (let i = 0; ; i++) {
    try { return await store.call(name, data); }
    catch (e) { const again = e.code === 'functions/unavailable' || (e.code === 'functions/internal' && READS.includes(data.action)); if (!again || i >= WAITS.length) throw e; await new Promise(z => setTimeout(z, WAITS[i])); }
  }
}
