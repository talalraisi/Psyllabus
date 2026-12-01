/**
 * Who operates this service, and under what.
 *
 * One place for the details that have to appear on the privacy policy and in
 * the footer, so registering the company means editing a single file rather
 * than hunting through pages.
 *
 * Everything reads from here and degrades honestly: until a Commercial
 * Registration exists, nothing claims one. A footer reading
 * "CR: [Insert CR Number]" is worse than no footer at all, and a school's IT
 * department will read it as carelessness about exactly the thing they are
 * being asked to trust.
 */

export const OPERATOR = {
  // Fill these in once the company is registered on Invest Easy.
  companyName: null, // e.g. 'Al-Raisi Technology LLC'
  crNumber: null, // e.g. '1234567'

  // Where data protection requests actually land. Must be monitored.
  dpoEmail: 'hello@psyllabus.app',

  // Sub-processors. Named because the law requires it and because a school
  // will ask where the data physically sits.
  // `ar` holds the Arabic role and region for the policy's Arabic version.
  processors: [
    {
      name: 'Supabase',
      role: 'Database and authentication',
      region: 'Singapore (ap-southeast-1)',
      ar: { role: 'قاعدة البيانات وتسجيل الدخول', region: 'سنغافورة (ap-southeast-1)' },
    },
    {
      name: 'Vercel',
      role: 'Website hosting',
      region: 'Global edge network',
      ar: { role: 'استضافة الموقع', region: 'شبكة خوادم عالمية' },
    },
    {
      name: 'Anthropic',
      role: 'Writes Syllabi’s answers. It does not use what students send to train its models',
      region: 'United States',
      ar: { role: 'يكتب إجابات Syllabi، ولا يستخدم ما يرسله الطلاب لتدريب نماذجه', region: 'الولايات المتحدة' },
    },
    {
      name: 'Resend',
      role: 'Sends account and study reminder emails',
      region: 'United States',
      ar: { role: 'يرسل رسائل البريد الإلكتروني الخاصة بالحساب وتذكيرات المذاكرة', region: 'الولايات المتحدة' },
    },
    {
      name: 'Lemon Squeezy',
      role: 'Takes payment for paid plans, as the seller of record. Card details go to it directly and never reach us',
      region: 'United States',
      ar: { role: 'يستلم الدفع للخطط المدفوعة بصفته البائع المسجّل. تذهب بيانات البطاقة إليه مباشرة ولا تصل إلينا أبداً', region: 'الولايات المتحدة' },
    },
  ],

  /* The law, as it now stands.
     6/2022 is the law itself, 68/2026 amended it, and 34/2024 is the executive
     regulation that carries most of the operative detail. The ministry's own
     September 2026 consent guide cites all three, and a policy citing only the
     original reads as one written before the amendment and never revisited. */
  law: {
    en: 'Oman Personal Data Protection Law (Royal Decree No. 6/2022, as amended by Royal Decree No. 68/2026), and its Executive Regulation (Ministerial Decision No. 34/2024)',
    ar: 'قانون حماية البيانات الشخصية العماني (المرسوم السلطاني رقم ٦/٢٠٢٢، المعدل بالمرسوم السلطاني رقم ٦٨/٢٠٢٦)، ولائحته التنفيذية (القرار الوزاري رقم ٣٤/٢٠٢٤)',
  },
}

export const isRegistered = () => Boolean(OPERATOR.companyName && OPERATOR.crNumber)

/** The line that sits at the foot of every page. */
export function operatorLine() {
  const year = new Date().getFullYear()
  if (isRegistered()) {
    return `© ${year} Project Syllabus. Operated by ${OPERATOR.companyName} (CR: ${OPERATOR.crNumber}).`
  }
  // True before registration, and says nothing it cannot back up.
  return `© ${year} Project Syllabus. Built in Muscat, Oman.`
}

/** What we tell people we collect. Kept here so the policy cannot drift from it. */
export const DATA_COLLECTED = [
  {
    en: 'Your name and email address',
    ar: 'الاسم والبريد الإلكتروني',
    why: { en: 'To create and sign you into your account.', ar: 'لإنشاء حسابك وتسجيل الدخول.' },
  },
  {
    en: 'Your curriculum, subjects, graduation year and target grades',
    ar: 'المنهج الدراسي والمواد وسنة التخرج والدرجات المستهدفة',
    why: {
      en: 'To show you the right syllabus and measure progress against your own goals.',
      ar: 'لعرض المنهج الصحيح وقياس تقدمك مقارنة بأهدافك.',
    },
  },
  {
    en: 'Your quiz answers and study progress',
    ar: 'إجاباتك في الاختبارات وتقدمك الدراسي',
    why: {
      en: 'To work out what you know and what to study next. This is the service.',
      ar: 'لتحديد ما تعرفه وما يجب دراسته لاحقاً، وهي الخدمة الأساسية.',
    },
  },
  {
    en: 'Your study time, study plan settings, to-dos and the dates you add',
    ar: 'وقت مذاكرتك وإعدادات خطتك وقائمة مهامك والمواعيد التي تضيفها',
    why: {
      en: 'To plan what to study when, and show you the time you have put in.',
      ar: 'لتخطيط ما تذاكره ومتى، ولعرض الوقت الذي ذاكرته.',
    },
  },
  {
    en: 'Titles and times from your own calendar, only if you connect it',
    ar: 'عناوين وأوقات أحداث تقويمك، فقط إذا ربطته',
    why: {
      en: 'So your plan works around the time you are busy. Only the next six weeks are kept.',
      ar: 'لتتجنب خطتك أوقات انشغالك. لا يُحتفظ إلا بالأسابيع الستة القادمة.',
    },
  },
  {
    en: 'What you ask Syllabi and what you paste into it',
    ar: 'ما تسأل عنه Syllabi وما تلصقه فيه',
    why: {
      en: 'Sent to Anthropic to write the answer. Your chats, marked drafts and saved ideas are kept on your account until you delete them.',
      ar: 'يُرسل إلى Anthropic لكتابة الإجابة. تُحفظ محادثاتك ومسوداتك المقيّمة وأفكارك في حسابك حتى تحذفها.',
    },
  },
  {
    en: 'Your reminder settings, and the device address for push reminders if you turn them on',
    ar: 'إعدادات التذكير، وعنوان جهازك لتذكيرات الإشعارات إذا فعّلتها',
    why: {
      en: 'To send at most one study reminder a day, and to stop when you turn them off.',
      ar: 'لإرسال تذكير مذاكرة واحد في اليوم على الأكثر، والتوقف عندما توقفها.',
    },
  },
  {
    en: 'Your plan and its renewal date, only if you buy one',
    ar: 'خطتك وتاريخ تجديدها، فقط إذا اشتريت خطة',
    why: {
      en: 'To unlock what you paid for. Lemon Squeezy takes the payment; card details never reach us.',
      ar: 'لفتح ما دفعت مقابله. يستلم Lemon Squeezy الدفع، ولا تصل إلينا بيانات البطاقة أبداً.',
    },
  },
  {
    en: 'A profile photo, only if you upload one',
    ar: 'صورة الملف الشخصي، فقط إذا قمت برفعها',
    why: { en: 'Shown only to you.', ar: 'تظهر لك وحدك.' },
  },
]

export const NOT_COLLECTED = {
  en: 'We do not collect health data, biometric data, card or bank details, location, or anything about your race, religion or political views. We do not use tracking or advertising cookies, and we do not sell or share your data with anyone for marketing.',
  ar: 'نحن لا نجمع بيانات صحية أو حيوية أو بيانات البطاقات أو الحسابات المصرفية أو بيانات الموقع، ولا أي بيانات تتعلق بالعرق أو الدين أو الآراء السياسية. لا نستخدم ملفات تعريف الارتباط للتتبع أو الإعلانات، ولا نبيع بياناتك أو نشاركها لأغراض تسويقية.',
}
