// الإدارة ← «📞 المكالمات»: ربط LiveKit (بينقل الصوت والصورة بس) ونتايج تجربة الاتصال من أجهزة الفريق.
// السر بيتبعت مرة واحدة للسيرفر، ومابيرجعش هنا تاني.
import { h, card } from '../core/ui.js';
import { uiConfirm } from '../core/dialog.js';
import { trialText } from './calls-model.js';

const wrap = 'overflow-wrap:anywhere;min-width:0;max-width:100%';
const when = iso => iso ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '';

export async function callsConnectView({ store }, draw) {
  let info;
  try { info = await store.call('callConnect', { action: 'status' }); } catch (e) {
    return card('📞 المكالمات', h('p', { class: 'small err' }, /internal|not-found/i.test(e.message) ? '⚠️ سيرفر المكالمات لسه مااتنشرش. الشاشة هتشتغل بعد النشر على طول.' : '⚠️ ' + e.message));
  }
  const inp = (ph, type = 'text') => h('input', { type, placeholder: ph, dir: 'ltr', autocomplete: 'off', spellcheck: 'false', style: 'width:100%' });
  const url = inp('wss://my-project.livekit.cloud'), key = inp('APIxxxxxxxx'), secret = inp('••••••••', 'password');
  url.value = info.url || ''; secret.autocomplete = 'new-password';
  const out = h('div', { style: wrap });
  const run = async (btn, action, data = {}) => {
    btn.disabled = true; out.replaceChildren(h('p', { class: 'muted small' }, action === 'save' ? 'بيجرّب المفاتيح مع LiveKit…' : 'بيفصل…'));
    try { await store.call('callConnect', { action, ...data }); await draw(); } catch (e) { btn.disabled = false; out.replaceChildren(h('p', { class: 'small err' }, '⚠️ ' + e.message)); }
  };
  const form = info.canSave ? h('div', {},
    h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:10px' },
      h('label', { style: 'min-width:0' }, 'لينك المشروع (URL)', url), h('label', { style: 'min-width:0' }, 'API Key', key), h('label', { style: 'min-width:0' }, 'API Secret', secret)),
    h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px;margin-top:10px' },
      h('button', { class: 'btn primary', onclick: e => run(e.currentTarget, 'save', { url: url.value, key: key.value, secret: secret.value }) }, info.connected ? '💾 جرّب وبدّل المفاتيح' : '💾 جرّب واحفظ'),
      info.connected ? h('button', { class: 'btn', onclick: async e => { const b = e.currentTarget; if (await uiConfirm('تفصل المكالمات؟\nمحدش هيقدر يدخل مكالمة لحد ما تتربط تاني، والمفاتيح هتتمسح من السيرفر.', { ok: 'افصل', danger: true })) run(b, 'off'); } }, 'افصل') : null),
    out) : null;
  const link = `${location.origin}${location.pathname}#/all/calls`;
  const copy = h('button', { class: 'btn small', onclick: async () => { try { await navigator.clipboard.writeText(link); copy.textContent = '✓ اتنسخ'; } catch { /* المتصفح رفض */ } } }, '📋 انسخ');
  return h('div', { style: wrap },
    card('📞 المكالمات',
      h('p', {}, info.connected ? h('span', { class: 'ok' }, '✅ متربط بـ ', h('bdi', { dir: 'ltr' }, info.url.replace('wss://', '')), ' · المفتاح آخره ', h('bdi', { dir: 'ltr' }, info.keyEnd)) : 'مش متربط لسه. الشاشات بتاعتنا، وLiveKit بينقل الصوت والصورة بس.'),
      info.connected ? null : h('ol', { style: 'padding-inline-start:20px' },
        h('li', {}, 'افتح ', h('a', { href: 'https://cloud.livekit.io', target: '_blank', rel: 'noopener' }, 'LiveKit Cloud'), ' واعمل حساب على الخطة المجانية (Build).'),
        h('li', {}, 'اعمل مشروع جديد، وافتح Settings ← API Keys، واعمل مفتاح.'),
        h('li', {}, 'انسخ التلاتة (URL وAPI Key وAPI Secret) والصقهم هنا بنفسك. ماتبعتش السر في أي شات.')),
      form),
    card('🧪 تجربة الاتصال',
      h('p', {}, 'كل واحد يفتح اللينك ده من بلده من غير VPN ويدخل المكالمة. النتيجة بتتسجل هنا لوحدها، حتى لو الاتصال فشل.'),
      h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px;align-items:center' }, h('a', { href: '#/all/calls', dir: 'ltr', style: wrap }, link), copy),
      info.trials.length ? h('ul', { class: 'list', style: 'margin-top:12px' }, info.trials.map(t => h('li', { style: 'display:block' },
        h('div', { style: 'display:flex;justify-content:space-between;gap:10px' }, h('b', {}, `${t.ok ? '✅' : '❌'} ${t.name}`), h('small', { class: 'muted' }, when(t.at))),
        h('div', { class: 'small' + (t.ok ? ' muted' : ' err') }, trialText(t)))))
        : h('p', { class: 'muted small', style: 'margin-top:12px' }, 'لسه محدش جرّب.')));
}
