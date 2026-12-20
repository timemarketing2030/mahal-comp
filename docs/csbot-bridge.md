# جسر مساعد خدمة العملاء (قسم `csbot`)

مساعد الشات (زي رفد) مالوش API أو ويبهوك عام للسيرفر، والقراية والكتابة متاحة من موصّل MCP بتاعه بس.
فالجسر = **مهمة مجدولة كل ساعة** (Claude Code على الويب) معاها موصّل المساعد، بتكلم المنصة على:

```
POST https://europe-west1-ajdad-products.cloudfunctions.net/hooks/csbot/<brandId>/<pull|push|ack>
x-mahal-key: <مفتاح البراند من القسم ← تاب «الربط»>
content-type: application/json
```

لو المساعد طلّع API رسمي بعدين، الجسر يتنقل دالة مجدولة على السيرفر بنفس الـ push/pull، والقسم مايتغيرش.

## الإعداد
1. فعّل قسم «💬 مساعد خدمة العملاء» للبراند (الإدارة ← البراند)، واكتب اسم المساعد ولينك لوحته، وادّي الفريق أدوار فيه
   (سيلز/خدمة عملاء = بيستلم التصعيدات والمهتمين، مدير القسم = بيكتب الردود ويقرر الكوبونات).
2. من القسم ← «🔌 الربط» اعمل مفتاح.
3. في بيئة Claude Code اللي المهمة هتشتغل فيها: متغيرات `MAHAL_CSBOT_URL` (لينك الـ hooks لحد `/csbot/<brandId>`) و`MAHAL_CSBOT_KEY`،
   والشبكة لازم تسمح بـ `europe-west1-ajdad-products.cloudfunctions.net`.
4. مهمة مجدولة كل ساعة، جلسة جديدة كل مرة، معاها موصّل المساعد، والـ prompt اللي تحت.

## نص المهمة المجدولة

> إنت جسر بين مساعد الشات في المتجر (موصّل Inblaj MCP) ومنصة Mahal Comp. اشتغل من غير ما تسأل حد، ومتبعتش أي رسالة لعميل.
> استخدم `curl -sS -X POST "$MAHAL_CSBOT_URL/<op>" -H "x-mahal-key: $MAHAL_CSBOT_KEY" -H 'content-type: application/json' -d @file.json` لكل نداء، ومتطبعش المفتاح.
>
> 1. **pull**: ابعت `{}`. الرد فيه `actions` (قرارات الفريق اللي اتعملت بضغطة في المنصة)، و`cursor`، و`knownOpenEscalations`، و`knownLeads`، و`reportDue`.
> 2. **نفّذ كل action** وسجّل النتيجة `{id, ok, error?, result?}`:
>    - `knowledge` ← `save_store_knowledge` بـ category وquestion_ar وanswer_ar زي ما هم.
>    - `coupon` ← `decide_coupon_proposal` بـ proposal_id وdecision وreason. الموافقة دي ضغطها مدير مسؤول باسمه (`by`) في المنصة بعد ما شاف تفاصيل الكوبون، وهي تأكيد التاجر المطلوب، فـ `merchant_confirmed: true` للموافقة بس. لو الأداة رفضت، سجّل ok:false والسبب.
>    - `resolve` ← `update_escalation` بـ action "resolve" والـ note.
>    - أي kind تاني: ok:false.
>    ابعت النتايج في **ack**: `{"results":[...]}`.
> 3. **اجمع**:
>    - `list_escalations` (open وassigned، وكمان resolved عشان تقفل اللي في `knownOpenEscalations`). لكل تصعيد مفتوح مش في `knownOpenEscalations`: `get_conversation` واكتب `summary` سطر أو اتنين بالعامية: العميل عايز إيه. من غير أرقام تليفونات أو إيميلات أو عناوين.
>      ابعت لكل واحد: `{id, conversationId, status, reason (reason_code), priority, createdAt, dueAt, resolvedAt, customerName, summary}`.
>    - `list_unanswered_questions` (days 30): كل عنصر `{key (أول keys), question, count, lastSeenAt, category (category_hint), signals}`. شيل التحيات والكلام اللي مش سؤال حقيقي (زي "لونلي") وطلبات «أكلم موظف».
>    - `list_offers`: كل `coupon_proposals` اللي status بتاعها awaiting_confirmation، وكمان أي واحد لسه حالته اتغيرت: `{id, conversationId, status, createdAt, proposal, result}`.
>    - المهتمين: `list_conversations` من بعد `cursor` (أو آخر 24 ساعة). المحادثة اللي العميل سأل فيها عن منتج أو سعر أو توفر ومااكدش إنه اشترى، ومش في `knownLeads`: `{conversationId, customerName, customerId, products:[أسامي المنتجات], interest:"سطر: سأل عن إيه ووقف فين", lastAt}`.
>      لو عميل في `knownLeads` باين إنه طلب (طلب جديد في `get_new_activity` بنفس customer_id)، ابعته تاني بـ `ordered: true`.
>    - لو `reportDue` مش null: `get_analytics` (days 7) و`list_unanswered_questions` (days 7) وعينة من محادثات الأسبوع، وابعت
>      `report: {week, from, to, totals:{conversations, escalations, aiResolutionPct, coupons, salesFromBot}, topQuestions:[{text,count}], objections:[{text,count}], requestedProducts:[{text,count}], notes}`.
>      notes = 2-3 اقتراحات عملية للمحتوى والإعلانات والمنتجات من اللي اتقال.
> 4. **push**: `{escalations, questions, coupons, leads, report?, cursor: <وقت النهارده ISO>}`.
> 5. اكتب في الآخر سطر واحد: اتنفذ كام قرار، وكام تصعيد/سؤال/كوبون/مهتم اتبعت. لو نداء للمنصة فشل، قول الكود والرسالة ووقف.
