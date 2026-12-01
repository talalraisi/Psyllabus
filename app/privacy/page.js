'use client'

import { Suspense } from 'react'
import { LegalDoc, Clause, useLegalLang } from '@/components/LegalDoc'
import { OPERATOR, isRegistered } from '@/lib/legal'

function Privacy() {
  const [lang, setLang] = useLegalLang()
  const ar = lang === 'ar'

  return (
    <LegalDoc
      titles={{ en: 'Privacy Policy', ar: 'سياسة الخصوصية' }}
      updated={{ en: '30 November 2026', ar: '٣٠ نوفمبر ٢٠٢٦' }}
      lang={lang}
      setLang={setLang}
    >
      <p style={{ marginTop: 28 }}>
        {ar
          ? 'توضح هذه السياسة البيانات التي تجمعها منصة Project Syllabus عنك، وسبب جمعها، وما يمكنك فعله حيالها. وهي مكتوبة لتُقرأ، لا لتُتصفح.'
          : 'This policy sets out what Project Syllabus collects about you, why, and what you can do about it. It is written to be read rather than skimmed.'}
      </p>

      <Clause n="1" title={ar ? 'من يشغّل هذه المنصة' : 'Who operates this service'}>
        {isRegistered() ? (
          <p>
            {ar
              ? `تُشغَّل منصة Project Syllabus من قبل ${OPERATOR.companyName}، السجل التجاري رقم ${OPERATOR.crNumber}، سلطنة عُمان، وهي الجهة المتحكمة في البيانات.`
              : `Project Syllabus is operated by ${OPERATOR.companyName}, Commercial Registration No. ${OPERATOR.crNumber}, Sultanate of Oman, which is the data controller.`}
          </p>
        ) : (
          <p>
            {ar
              ? 'تُشغَّل المنصة حالياً من قبل طالب في مسقط، سلطنة عُمان، وهي قيد التسجيل كشركة. سيُحدَّث هذا البند برقم السجل التجاري واسم الشركة فور صدورهما.'
              : 'The service is currently operated by a student in Muscat, Sultanate of Oman, and is in the process of being registered as a company. This clause will be updated with the company name and Commercial Registration number once issued.'}
          </p>
        )}
        <p>
          {ar
            ? `تُعالَج البيانات الشخصية وفقاً لـ ${OPERATOR.law.ar}.`
            : `Personal data is processed in accordance with the ${OPERATOR.law.en}.`}
        </p>
        <p>
          {ar ? 'للتواصل بشأن حماية البيانات: ' : 'Data protection contact: '}
          <a href={`mailto:${OPERATOR.dpoEmail}`}>{OPERATOR.dpoEmail}</a>
        </p>
      </Clause>

      <Clause n="2" title={ar ? 'البيانات التي نجمعها' : 'What we collect'}>
        <p>{ar ? 'نجمع ما يلي فقط:' : 'We collect only the following:'}</p>
        <ul>
          <li>
            {ar
              ? 'اسمك وبريدك الإلكتروني، لإنشاء حسابك وتسجيل دخولك.'
              : 'Your name and email address, to create your account and sign you in.'}
          </li>
          <li>
            {ar
              ? 'منهجك الدراسي وموادك وسنة تخرجك ودرجاتك المستهدفة، لعرض المنهج الصحيح وقياس تقدمك مقارنة بأهدافك أنت.'
              : 'Your curriculum, subjects, graduation year and target grades, to show you the correct syllabus and measure progress against goals you set yourself.'}
          </li>
          <li>
            {ar
              ? 'إجاباتك في الاختبارات وتقدمك الدراسي والوقت الذي تستغرقه في كل سؤال. هذه هي الخدمة نفسها: بدونها لا يمكن للمنصة أن تعرف ما تعرفه.'
              : 'Your quiz answers, study progress and time spent per question. This is the service itself: without it the app cannot know what you know.'}
          </li>
          <li>
            {ar
              ? 'وقت المذاكرة عند استخدامك المؤقّت: متى بدأ، ومدته، والمادة أو الموضوع الذي كان له، لتعرض لك المنصة الوقت الذي ذاكرته.'
              : 'Study time, when you use the timer: when it ran, for how long, and which subject or topic it was for, so the app can show you the time you have put in.'}
          </li>
          <li>
            {ar
              ? 'إعدادات خطة المذاكرة: الأوقات المتاحة لك للمذاكرة، وطريقتك المفضلة في المذاكرة، ومواعيد اختباراتك، ومنطقتك الزمنية، وهدفك اليومي بالدقائق، لتوضع المذاكرة في أوقات صحيحة. المنطقة الزمنية ليست موقعك.'
              : 'Your study plan settings: the times you are free to study, how you like to study, your exam dates, your time zone and your daily study goal in minutes, so study is placed at the right times. A time zone is not your location. Your streak is worked out from your study time each time it is shown and is not stored on its own.'}
          </li>
          <li>
            {ar
              ? 'قائمة المهام، والاختبارات والمواعيد النهائية التي تضيفها إلى تقويمك في المنصة.'
              : 'Your to-do list, and the tests and deadlines you add to your calendar in the app.'}
          </li>
          <li>
            {ar
              ? 'إذا ربطت تقويمك، وهذا اختياري: الرابط الخاص الذي تلصقه، ومنه عناوين وأوقات أحداث الأسابيع الستة القادمة فقط، لتتجنب خطتك الأوقات المشغولة. لا تُقرأ أماكن الأحداث ولا أوصافها ولا قوائم المدعوين ولا تُخزَّن.'
              : 'If you connect your own calendar, which is optional: the private link you paste, and from it only the titles and times of events in the next six weeks, so your plan can work around them. Locations, descriptions and guest lists are never read or stored.'}
          </li>
          <li>
            {ar
              ? 'إذا أنشأت رابطاً لعرض خطتك في تقويم هاتفك، وهذا اختياري: رابط خاص يعرض أوقات مذاكرتك ومواعيد اختباراتك. يستطيع كل من يملك الرابط رؤيتها، فاحتفظ به لنفسك. ويمكنك استبداله برابط جديد في أي وقت، فيتوقف الرابط القديم عن العمل.'
              : 'If you make a link to show your plan in your phone’s calendar, which is optional: a private link that shows your study blocks and test dates. Anyone who has the link can see them, so keep it to yourself. You can replace it with a new one at any time, and the old one stops working.'}
          </li>
          <li>
            {ar
              ? 'ما تسأل عنه Syllabi وما تلصقه فيه، وأي صور أو ملفات أو مسودات ترسلها إليه، وتُرسل إلى Anthropic لكتابة الإجابة. إذا أرفقت رابطاً، يفتح خادمنا تلك الصفحة ويرسل نصها معها. تُحفظ محادثاتك مع Syllabi والمسودات التي قُيّمت مع ملاحظاتها والأفكار التي حفظتها في حسابك لتعود إليها. لا نحتفظ بالصور والملفات التي ترفقها، بل بأسمائها فقط. يمكنك حذف أي منها في أي وقت، وتُحذف جميعها مع حسابك. ونحتفظ أيضاً بعدد الطلبات وتكلفتها لنطبّق الحد اليومي.'
              : 'What you ask Syllabi, what you paste into it, and any photos, files or drafts you send it, which are sent to Anthropic to write the answer. If you include a link, our server opens that page and sends its text along. Your Syllabi conversations, the drafts you have marked with their feedback, and your saved ideas are kept on your account so you can come back to them. Photos and files you attach are not kept, only their names. You can delete any of them at any time, and they are all deleted with your account. We also keep a count of requests and their cost, to apply the daily limit.'}
          </li>
          <li>
            {ar
              ? 'عندما يختار حساب مجاني مادته المجانية: بصمة مشفّرة باتجاه واحد لبريده الإلكتروني، ولمعرّف عشوائي محفوظ على جهازك، ولعنوان شبكتك، حتى لا تُفتح الخطة المجانية مراراً بحسابات جديدة. لا يمكن تحويل هذه البصمات إلى أصلها، ولا يراها أحد، وتُحذف مع حسابك.'
              : 'When a free account chooses its free subject: a one-way fingerprint of its email address, of a random identifier kept on your device, and of your network address, so the free plan cannot be claimed again and again with new accounts. These fingerprints cannot be turned back into the originals, nobody can view them, and they are deleted with your account.'}
          </li>
          <li>
            {ar
              ? 'إعدادات التذكير: هل تريد تذكيرات بالبريد الإلكتروني أو بالإشعارات، وفي أي وقت. إذا فعّلت الإشعارات على جهاز، نحفظ عنوان الإشعارات الذي يعطيه متصفحك لذلك الجهاز. ونسجّل نوع كل تذكير ووقت إرساله، حتى لا نرسل أكثر من تذكير واحد في اليوم ونتوقف إذا تجاهلتها. يمكنك إيقاف كل نوع من صفحة حسابك أو من رابط إلغاء الاشتراك في أي رسالة.'
              : 'Your reminder settings: whether you want reminders by email or as notifications, and at what time. If you turn on notifications on a device, we keep the notification address your browser gives us for that device. We log the kind of each reminder and when it was sent, so we never send more than one a day and stop if you ignore them. You can turn each kind off on your profile page, or with the unsubscribe link in any email.'}
          </li>
          <li>
            {ar
              ? 'إذا اشتريت خطة مدفوعة: يستلم Lemon Squeezy الدفع بصفته البائع المسجّل، ولا تصل إلينا بيانات بطاقتك أبداً. نحتفظ فقط بخطتك، ودورة الفوترة، وحالة الاشتراك، وتاريخ التجديد أو الانتهاء، ورقمي العميل والاشتراك لدى Lemon Squeezy، لنفتح لك ما دفعت مقابله.'
              : 'If you buy a paid plan: Lemon Squeezy takes the payment as the seller of record, and your card details never reach us. We keep only your plan, billing cycle, subscription status, renewal or end date, and Lemon Squeezy’s customer and subscription numbers, so we can unlock what you paid for.'}
          </li>
          <li>
            {ar
              ? 'صورة الملف الشخصي، فقط إذا اخترت رفعها، وتظهر لك وحدك.'
              : 'A profile photo, only if you choose to upload one. It is shown only to you.'}
          </li>
        </ul>
      </Clause>

      <Clause n="3" title={ar ? 'ما لا نجمعه' : 'What we do not collect'}>
        <p>
          {ar
            ? 'لا نجمع بيانات صحية أو حيوية، ولا بيانات البطاقات أو الحسابات المصرفية، ولا بيانات الموقع الجغرافي، ولا أي بيانات تتعلق بالعرق أو الدين أو الآراء السياسية أو أي فئة أخرى من البيانات الحساسة.'
            : 'We do not collect health data, biometric data, card or bank details, location data, or anything relating to race, religion, political opinion or any other special category.'}
        </p>
        <p>
          {ar
            ? 'لا نستخدم ملفات تعريف ارتباط للتتبع أو للإعلانات. ملفات تعريف الارتباط الوحيدة المستخدمة هي تلك اللازمة لإبقائك مسجّل الدخول.'
            : 'We use no tracking or advertising cookies. The only cookies set are the ones required to keep you signed in.'}
        </p>
      </Clause>

      <Clause n="4" title={ar ? 'أساس المعالجة' : 'Why we are allowed to hold it'}>
        <p>
          {ar
            ? 'نعالج بياناتك بناءً على موافقتك الصريحة، التي تُمنح عند إنشاء الحساب. ولأن معظم مستخدمي المنصة دون سن الثامنة عشرة، تشمل هذه الموافقة إقراراً بالحصول على إذن ولي الأمر. يمكنك سحب موافقتك في أي وقت بحذف حسابك، دون الحاجة إلى مراسلتنا.'
            : 'We process your data on the basis of your consent, given when you create an account. Because most people using this are under 18, that consent includes a confirmation that you have your parent or guardian’s permission. You can withdraw consent at any time by deleting your account, without needing to contact us.'}
        </p>
      </Clause>

      <Clause n="5" title={ar ? 'الطلاب دون سن الثامنة عشرة' : 'Students under 18'}>
        <p>
          {ar
            ? 'يتطلب إنشاء الحساب تأكيداً صريحاً بأن الطالب حصل على إذن من ولي أمره. ونحتفظ بسجل يتضمن وقت منح هذه الموافقة والنص الذي وافق عليه الطالب بالضبط، لا مجرد إشارة إلى حدوثها.'
            : 'Creating an account requires an explicit confirmation that the student has permission from a parent or guardian. We keep a record of when that confirmation was given and the exact wording agreed to, not merely that it happened.'}
        </p>
        <p>
          {ar
            ? 'يحق لولي الأمر في أي وقت طلب الاطلاع على بيانات ابنه أو تصحيحها أو حذفها نهائياً، عبر البريد الإلكتروني المذكور في البند ١.'
            : 'A parent or guardian may at any time request to see, correct or permanently delete their child’s data, using the address in clause 1.'}
        </p>
      </Clause>

      <Clause n="6" title={ar ? 'أين تُخزَّن البيانات ومن يعالجها' : 'Where it is stored and who processes it'}>
        <p>
          {ar
            ? 'نستعين بمزوّدي الخدمات التاليين. لا يستخدم أي منهم بياناتك لأغراضه الخاصة، ولا يُسمح لأي منهم ببيعها أو مشاركتها.'
            : 'We use the following providers. None of them use your data for their own purposes, and none are permitted to sell or share it.'}
        </p>
        <ul>
          {OPERATOR.processors.map((p) => (
            <li key={p.name}>
              <strong>{p.name}</strong>
              {ar ? '، ' : ': '}
              {ar && p.ar ? p.ar.role : p.role}. {ar && p.ar ? p.ar.region : p.region}.
            </li>
          ))}
        </ul>
        <p>
          {ar
            ? 'خوادم قواعد البيانات موجودة خارج سلطنة عُمان، وباستخدامك للمنصة فإنك توافق على نقل بياناتك ومعالجتها في تلك الولايات القضائية.'
            : 'Database servers are located outside Oman. By using the service you consent to your data being transferred to and processed in those jurisdictions.'}
        </p>
        <p>
          {ar
            ? 'إذا ربطت تقويمك، يجلبه خادمنا من مزوّد التقويم الخاص بك (مثل Google أو Apple أو Microsoft) باستخدام الرابط الذي أعطيتنا إياه. هذا المزوّد يحتفظ بتقويمك أصلاً، ولا نرسل إليه أي شيء عنك.'
            : 'If you connect a calendar, our server fetches it from your calendar provider (such as Google, Apple or Microsoft) using the link you gave us. That provider already holds your calendar, and we send it nothing about you.'}
        </p>
        <p>
          {ar
            ? 'إذا فعّلت الإشعارات، يمر كل إشعار عبر خدمة الإشعارات التي يستخدمها متصفحك أو هاتفك (مثل Apple أو Google أو Mozilla) لتصل إلى جهازك. تحمل هذه الخدمة نص الإشعار فقط، لا بياناتك الدراسية.'
            : 'If you turn on notifications, each one passes through the push service your browser or phone uses (such as Apple, Google or Mozilla) to reach your device. That service carries only the text of the notification, not your study data.'}
        </p>
      </Clause>

      <Clause n="7" title={ar ? 'مدة الاحتفاظ' : 'How long we keep it'}>
        <p>
          {ar
            ? 'نحتفظ ببياناتك ما دام حسابك قائماً. عند حذف الحساب تُحذف البيانات فوراً وبشكل نهائي، ولا يُحتفظ بنسخة مؤرشفة ولا يمكن استرجاعها.'
            : 'We keep your data for as long as your account exists. When you delete your account it is removed immediately and permanently. No archived copy is kept and it cannot be recovered.'}
        </p>
        <p>
          {ar
            ? 'التقويم المربوط نسخة عمل فقط: كل تحديث يستبدلها، ولا يُحتفظ إلا بالأسابيع الستة القادمة، وعند فصل التقويم تُحذف نسخته فوراً.'
            : 'A connected calendar is a working copy only: each refresh replaces it, only the next six weeks are kept, and disconnecting the calendar deletes its copy immediately.'}
        </p>
        <p>
          {ar
            ? 'إذا اشتريت خطة، يحتفظ Lemon Squeezy بسجلات الدفع الخاصة به المدة التي تفرضها عليه قوانين الضرائب، حتى بعد حذف حسابك لدينا.'
            : 'If you bought a plan, Lemon Squeezy keeps its own payment records for as long as tax law requires it to, even after your account here is deleted.'}
        </p>
      </Clause>

      <Clause n="8" title={ar ? 'من يستطيع رؤية نتائجك' : 'Who can see your results'}>
        <p>
          {ar
            ? 'لا أحد سواك. لا يرى المعلمون ولا المدارس نتائجك أو محادثاتك أو مسوداتك، ولا توجد لوحات تحكم للصفوف الدراسية. وعندما تشتري مدرسة اشتراكاً، فإن ذلك يفتح المنصة لطلابها فقط ولا يمنحها أي شيء آخر.'
            : 'Nobody but you. Teachers and schools never see your results, your Syllabi chats or your drafts, and there are no class dashboards. When a school buys a licence, that unlocks the app for its students and gives the school nothing else.'}
        </p>
        <p>
          {ar
            ? 'الدرجات والتقديرات والملاحظات التي يعطيها Syllabi تقديرات آلية لمساعدتك على التحسن. وهي ليست قرارات بشأنك، ولا تُرسل إلى مدرستك أو أي جهة امتحانية، ولا تؤثر في أي شيء خارج حسابك.'
            : 'Marks, grade estimates and feedback from Syllabi are automated estimates to help you improve. They are not decisions about you, they are not sent to your school or any exam board, and they affect nothing outside your own account.'}
        </p>
        <p>
          {ar
            ? 'هذا مفروض على مستوى قاعدة البيانات عبر سياسات أمان الصفوف، وليس مجرد إعداد في الواجهة يمكن لأحدهم تغييره.'
            : 'This is enforced at the database level through row-level security policies, not by an interface setting that somebody could change.'}
        </p>
      </Clause>

      <Clause n="9" title={ar ? 'حقوقك' : 'Your rights'}>
        <p>
          {ar
            ? 'بموجب قانون حماية البيانات الشخصية العماني، يحق لك:'
            : 'Under the Oman Personal Data Protection Law you have the right to:'}
        </p>
        <ul>
          <li>{ar ? 'الاطلاع على كل ما نحتفظ به عنك.' : 'See everything we hold about you.'}</li>
          <li>{ar ? 'تصحيح أي بيانات غير دقيقة.' : 'Correct anything that is inaccurate.'}</li>
          <li>
            {ar
              ? 'حذف حسابك وجميع بياناتك نهائياً. يمكنك تنفيذ ذلك بنفسك من صفحة حسابك دون مراسلتنا.'
              : 'Delete your account and all associated data permanently. You can do this yourself from your profile page without contacting us.'}
          </li>
          <li>{ar ? 'سحب موافقتك في أي وقت.' : 'Withdraw your consent at any time.'}</li>
          <li>
            {ar
              ? 'تقديم شكوى إلى الجهة المختصة في سلطنة عُمان إذا رأيت أن بياناتك عولجت بشكل غير سليم.'
              : 'Complain to the relevant authority in Oman if you believe your data has been handled improperly.'}
          </li>
        </ul>
      </Clause>

      <Clause n="10" title={ar ? 'التغييرات على هذه السياسة' : 'Changes to this policy'}>
        <p>
          {ar
            ? 'إذا طرأ تغيير جوهري على طريقة تعاملنا مع البيانات، سنُخطرك عبر البريد الإلكتروني قبل سريان التغيير، لا بعده.'
            : 'If anything material changes about how data is handled, we will email you before the change takes effect, not after.'}
        </p>
      </Clause>

      <Clause n="11" title={ar ? 'التواصل' : 'Contact'}>
        <p>
          {ar ? 'لأي سؤال أو طلب يتعلق ببياناتك: ' : 'For any question or request about your data: '}
          <a href={`mailto:${OPERATOR.dpoEmail}`}>{OPERATOR.dpoEmail}</a>
        </p>
      </Clause>
    </LegalDoc>
  )
}

export default function PrivacyPage() {
  return (
    <Suspense fallback={null}>
      <Privacy />
    </Suspense>
  )
}
