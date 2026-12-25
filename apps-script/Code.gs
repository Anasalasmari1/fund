/**
 * صندوق ملتقى الأقارب — الجسر بين الموقع وجدول Google Sheets.
 * الإصدار 8: الأدوار وتسجيل الدخول، وتقارير الأعضاء والإعدادات للمبرمج فقط، والعهد مع رابط لتسجيل مصروفاتها وفواتيرها وتسليمها، وكلها تنتظر اعتماد المدير.
 *
 * بعد لصق هذا الكود:
 *   1. اختر الدالة setup من القائمة فوق واضغط «تشغيل»، ووافق على الصلاحيات (مرة واحدة).
 *   2. نشر ← إدارة عمليات النشر ← ✏️ ← الإصدار: إصدار جديد ← نشر. (الرابط ما يتغير)
 *
 * الأدوار:
 *   - المبرمج التقني (dev): صاحب الشيت، يدخل بإيميله وكلمة السر (أول مرة = LEADER_PASSWORD).
 *   - مدير الصندوق (manager): يضيفه المبرمج من الموقع، يدخل بجواله أو إيميله وكلمة السر.
 *   - العضو (member): يدخل برقم جواله المسجّل في ورقة الأعضاء، ويشوف حسابه فقط.
 */

const VERSION = 12;
const STAFF_DAYS = 30, MEMBER_DAYS = 365, CODE_MINUTES = 15;

const TABLES = {
  members: {
    sheet: 'الأعضاء',
    cols: ['id', 'name', 'amount', 'start', 'end', 'note', 'created', 'phone', 'pin', 'pinSalt', 'pinTemp'],
    head: ['المعرّف', 'الاسم', 'المبلغ الشهري', 'بداية الاشتراك', 'نهاية الاشتراك', 'ملاحظة', 'الترتيب', 'الجوال', 'الرقم السري (مشفّر)', 'ملح الرقم السري', 'رمز تفعيل ما استُخدم']
  },
  payments: {
    sheet: 'الدفعات',
    cols: ['id', 'member', 'memberName', 'month', 'amount', 'due', 'note', 'src', 'at'],
    head: ['المعرّف', 'معرّف العضو', 'اسم العضو', 'الشهر', 'المبلغ', 'المطلوب', 'ملاحظة', 'المصدر', 'وقت التسجيل']
  },
  moves: {
    sheet: 'الحركات',
    cols: ['id', 'kind', 'amount', 'date', 'desc', 'group', 'reason', 'member', 'from', 'created', 'event'],
    head: ['المعرّف', 'النوع', 'المبلغ', 'التاريخ', 'البيان', 'المجموعة', 'السبب', 'معرّف العضو', 'من', 'وقت التسجيل', 'المناسبة']
  },
  custody: {
    sheet: 'العهد',
    cols: ['id', 'member', 'name', 'phone', 'amount', 'purpose', 'date', 'status', 'spent', 'returned', 'closed', 'move', 'created', 'key', 'by', 'handed', 'handNote'],
    head: ['المعرّف', 'معرّف العضو', 'الاسم', 'الجوال', 'المبلغ', 'الغرض', 'تاريخ الاستلام', 'الحالة', 'المصروف', 'المُعاد', 'تاريخ التسوية', 'معرّف المصروف', 'وقت التسجيل', 'رمز الرابط', 'أنشأها', 'تاريخ التسليم', 'ملاحظة التسليم']
  },
  cusItems: {
    sheet: 'مصروفات العهد',
    cols: ['id', 'custody', 'amount', 'desc', 'date', 'status', 'group', 'reason', 'move', 'note', 'created', 'decided', 'file'],
    head: ['المعرّف', 'معرّف العهدة', 'المبلغ', 'البيان', 'التاريخ', 'الحالة', 'المجموعة', 'السبب', 'معرّف المصروف', 'ملاحظة', 'وقت التسجيل', 'وقت القرار', 'الفاتورة (ملف في درايف)']
  },
  cusAdds: {
    sheet: 'زيادات العهد',
    cols: ['id', 'custody', 'amount', 'note', 'status', 'created', 'answered', 'by'],
    head: ['المعرّف', 'معرّف العهدة', 'المبلغ', 'ملاحظة', 'الحالة', 'وقت الإضافة', 'وقت رد صاحب العهدة', 'أضافها']
  },
  users: {
    sheet: 'المستخدمون',
    cols: ['id', 'role', 'name', 'phone', 'email', 'hash', 'salt', 'created', 'member'],
    head: ['المعرّف', 'الدور', 'الاسم', 'الجوال', 'الإيميل', 'كلمة السر (مشفّرة)', 'الملح', 'وقت الإضافة', 'معرّف العضو']
  }
};
const SETTINGS = {
  sheet: 'الإعدادات',
  keys: ['name', 'def', 'opening', 'openDate', 'bank', 'bankDate', 'theme'],
  labels: ['اسم الصندوق', 'المبلغ الشهري المعتاد', 'الرصيد الافتتاحي', 'تاريخ الرصيد الافتتاحي', 'رصيد البنك', 'تاريخ رصيد البنك', 'ألوان الموقع']
};
const NUMBER_COLS = ['amount', 'due', 'created', 'at', 'def', 'opening', 'bank', 'spent', 'returned', 'decided', 'answered'];
const MONTH_COLS = ['start', 'end', 'month'];
const DATE_COLS = ['date', 'openDate', 'bankDate', 'closed', 'handed'];
const KIND_TO_SHEET = { in: 'دخل', out: 'خرج' };
const KIND_FROM_SHEET = { 'دخل': 'in', 'خرج': 'out', in: 'in', out: 'out' };
const STATUS_TO_SHEET = { open: 'مفتوحة', handed: 'سلّمها وتنتظر التسوية', closed: 'مسوّاة', pending: 'بانتظار الاعتماد', approved: 'معتمد', rejected: 'مرفوض', asked: 'بانتظار تأكيد الاستلام', received: 'استلمها', refused: 'قال ما استلمها' };
const STATUS_FROM_SHEET = { 'مفتوحة': 'open', 'سلّمها وتنتظر التسوية': 'handed', 'مسوّاة': 'closed', 'مسواة': 'closed', 'بانتظار الاعتماد': 'pending', 'معتمد': 'approved', 'مرفوض': 'rejected', 'بانتظار تأكيد الاستلام': 'asked', 'استلمها': 'received', 'قال ما استلمها': 'refused' };
const ROLE_TO_SHEET = { dev: 'مبرمج تقني', manager: 'مدير الصندوق' };
const ROLE_FROM_SHEET = { 'مبرمج تقني': 'dev', 'المبرمج التقني': 'dev', 'مدير الصندوق': 'manager', dev: 'dev', manager: 'manager' };
const PIN_TRIES = 5, PIN_LOCK_MIN = 15;

/** سجل العمليات: كل تعديل ينكتب في ورقة «سجل العمليات» بالشيت. */
const LOG = {
  sheet: 'سجل العمليات',
  head: ['الوقت', 'الاسم', 'الجوال / الإيميل', 'الدور', 'الصفحة', 'العملية', 'السجل', 'قبل', 'بعد'],
  widths: [150, 120, 160, 110, 170, 80, 260, 300, 300]
};
const PAGE = { members: 'الأعضاء', payments: 'جدول الدفعات', custody: 'العهد', cusItems: 'العهد ← مصروفات العهدة', cusAdds: 'العهد ← إضافة مبلغ', users: 'الرتب' };
const FIELD = {
  members: { name: 'الاسم', phone: 'الجوال', amount: 'المبلغ الشهري', start: 'بداية الاشتراك', end: 'نهاية الاشتراك', note: 'ملاحظة' },
  payments: { member: 'العضو', month: 'الشهر', amount: 'المبلغ المدفوع', due: 'المطلوب', note: 'ملاحظة' },
  moves: { kind: 'النوع', amount: 'المبلغ', date: 'التاريخ', desc: 'البيان', event: 'المناسبة', group: 'المجموعة', reason: 'السبب', member: 'العضو', from: 'من' },
  custody: { name: 'الاسم', phone: 'الجوال', member: 'العضو', amount: 'المبلغ', purpose: 'المناسبة', date: 'تاريخ الاستلام', status: 'الحالة', spent: 'المصروف', returned: 'المُعاد', closed: 'تاريخ التسوية', handed: 'تاريخ التسليم', handNote: 'ملاحظة التسليم' },
  cusItems: { amount: 'المبلغ', desc: 'البيان', date: 'التاريخ', status: 'الحالة', group: 'المجموعة', reason: 'السبب', note: 'ملاحظة', file: 'الفاتورة' },
  cusAdds: { amount: 'المبلغ', note: 'ملاحظة', status: 'الحالة' },
  users: { name: 'الاسم', role: 'الرتبة', phone: 'الجوال', email: 'الإيميل', member: 'العضو المرتبط' }
};
const THEME_NAMES = { emerald: 'الرياض الليلي', navy: 'كحلي ووردي', teal: 'فيروزي وذهبي', green: 'أخضر سعودي', royal: 'أزرق ملكي', violet: 'بنفسجي وذهبي', wine: 'عنابي وبيج', black: 'أسود وذهبي', sunset: 'برتقالي غروب', slate: 'رمادي وأخضر', ocean: 'تركوازي وبرتقالي' };
var RT_ = {}, LOGQ_ = [], ACTOR_ = null;

/* ---------- تشغيل لأول مرة ---------- */

function setup() {
  ['members', 'payments', 'moves', 'custody', 'cusItems', 'cusAdds', 'users'].forEach(function (k) { sheet_(TABLES[k]); });
  logSheet_();
  secret_();
  ensureDev_();
  invoiceFolder_();
  MailApp.getRemainingDailyQuota();
  const dev = readTable_('users').filter(function (u) { return u.role === 'dev'; })[0];
  Logger.log(dev
    ? 'تم ✅ تدخل الموقع بالإيميل ' + dev.email + ' وبنفس كلمة السر اللي في LEADER_PASSWORD.'
    : 'تنبيه: أضف خاصية LEADER_PASSWORD في إعدادات المشروع، ثم شغّل setup مرة ثانية.');
}

/* ---------- web app ---------- */

function doGet() {
  return out_({ ok: true, v: VERSION, name: readSettings_().name || '' });
}

function doPost(e) {
  RT_ = {}; LOGQ_ = []; ACTOR_ = null;
  let req;
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return out_({ ok: false, code: 'bad_request' }); }
  try {
    switch (req.op) {
      case 'ping': { const st = readSettings_(); return out_({ ok: true, v: VERSION, name: st.name || '', theme: st.theme || '' }); }
      case 'login': return out_(login_(req));
      case 'forgot': return out_(forgot_(req));
      case 'reset': return out_(reset_(req));
      case 'cus_get': return out_(cusView_(cusAuth_(req)));
      case 'cus_add': return out_(logged_(function () { return cusAdd_(req); }));
      case 'cus_del': return out_(logged_(function () { return cusDel_(req); }));
      case 'cus_hand': return out_(logged_(function () { return cusHand_(req); }));
      case 'cus_rcv': return out_(logged_(function () { return cusRcv_(req); }));
      case 'cus_file': {
        const c = cusAuth_(req), it = readTable_('cusItems').filter(function (i) { return i.custody === c.id && i.id === String(req.id || ''); })[0];
        if (!it) fail_('no_file');
        return out_(fileOut_(it.file));
      }
    }
    const who = auth_(req.token);
    if (!who) return out_({ ok: false, code: 'auth' });
    if (req.op === 'data') return out_(data_(who));
    if (req.op === 'passwd') return out_(passwd_(who, req));
    if (req.op === 'file') {
      if (who.role === 'member') fail_('forbidden');
      const it = readTable_('cusItems').filter(function (i) { return i.id === String(req.id || ''); })[0];
      if (!it) fail_('no_file');
      return out_(fileOut_(it.file));
    }
    if (req.op === 'write') {
      if (who.role === 'member') fail_('forbidden');
      ACTOR_ = actor_(who);
      return out_(logged_(function () {
        (req.ops || []).forEach(function (op) { applyOp_(op, who); });
        return { ok: true };
      }));
    }
    return out_({ ok: false, code: 'bad_request' });
  } catch (err) {
    return out_({ ok: false, code: err.code || 'error', message: String(err && err.message || err) });
  }
}

/* ---------- تسجيل الدخول ---------- */

function login_(req) {
  const id = String(req.login || '').trim();
  if (!id) fail_('bad_request');
  ensureDev_();
  const u = findStaff_(id);
  if (u) {
    if (!u.hash) return { ok: false, code: 'first_login', name: u.name, to: u.email ? mask_(u.email) : '' };
    if (!req.password) return { ok: false, code: 'need_password', name: u.name };
    if (!checkPw_(u, req.password)) { Utilities.sleep(900); return { ok: false, code: 'bad_password' }; }
    return session_(u.role, u, STAFF_DAYS);
  }
  const ph = isEmail_(id) ? '' : phone_(id);
  if (!ph) { Utilities.sleep(700); return { ok: false, code: 'not_found' }; }
  const m = readTable_('members').filter(function (x) { return x.phone && x.phone === ph; })[0];
  if (m && !m.pin) return { ok: false, code: 'no_pin' };
  if (!req.pin) return { ok: false, code: 'need_pin' };
  const C = CacheService.getScriptCache(), k = 'pf:' + ph, tries = +(C.get(k) || 0);
  if (tries >= PIN_TRIES) return { ok: false, code: 'locked', minutes: PIN_LOCK_MIN };
  if (!m || !checkPin_(m, req.pin)) {
    C.put(k, String(tries + 1), PIN_LOCK_MIN * 60);
    Utilities.sleep(900);
    return { ok: false, code: tries + 1 >= PIN_TRIES ? 'locked' : 'bad_pin', left: PIN_TRIES - tries - 1, minutes: PIN_LOCK_MIN };
  }
  if (m.pinTemp) {
    if (!req.newPin) return { ok: false, code: 'choose_pin' };
    if (!pinOk_(req.newPin)) return { ok: false, code: 'bad_pin_format' };
    if (String(req.newPin) === String(req.pin)) return { ok: false, code: 'same_pin' };
    ACTOR_ = actor_({ role: 'member', name: m.name, rec: m });
    logged_(function () {
      setPin_(m, req.newPin); m.pinTemp = ''; upsert_('members', m);
      logAdd_('تسجيل الدخول', 'تعديل', m.name, 'الرقم السري: رمز تفعيل من المدير', 'الرقم السري: اختاره العضو بنفسه');
    });
  }
  C.remove(k);
  return session_('member', m, MEMBER_DAYS);
}

/* ---------- الرقم السري للأعضاء ---------- */

function setPin_(m, pin) { m.pinSalt = Utilities.getUuid().replace(/-/g, ''); m.pin = hash_(String(pin), m.pinSalt); }
function checkPin_(m, pin) { return !!(m.pin && m.pinSalt) && /^\d{4}$/.test(String(pin)) && hash_(String(pin), m.pinSalt) === m.pin; }
function pinOk_(pin) { return /^\d{4}$/.test(String(pin || '')); }

/** المدير يحط رقم سري لعضو (أو لأكثر من عضو). */
function savePins_(list) {
  const mem = readTable_('members');
  (list || []).forEach(function (x) {
    const m = mem.filter(function (y) { return y.id === String(x.id || ''); })[0];
    if (!m) fail_('bad_request');
    if (!pinOk_(x.pin)) fail_('bad_pin_format');
    const had = !!m.pin;
    setPin_(m, x.pin);
    m.pinTemp = '1';
    upsert_('members', m);
    if (m.phone) CacheService.getScriptCache().remove('pf:' + m.phone);
    logAdd_('الأعضاء', had ? 'تعديل' : 'إضافة', m.name, had ? 'الرقم السري: كان محدد' : 'الرقم السري: ما كان محدد', 'رمز تفعيل جديد: يختار العضو رقمه السري أول ما يدخل');
  });
}

/** العضو نفسه يغيّر رقمه السري. */
function memberPin_(who, req) {
  const m = who.rec;
  if (!checkPin_(m, req.old)) { Utilities.sleep(900); return { ok: false, code: 'bad_pin' }; }
  if (!pinOk_(req.pin)) return { ok: false, code: 'bad_pin_format' };
  ACTOR_ = actor_(who);
  return logged_(function () {
    setPin_(m, req.pin);
    m.pinTemp = '';
    upsert_('members', m);
    logAdd_('حسابي', 'تعديل', m.name, 'الرقم السري: القديم', 'الرقم السري: غيّره العضو بنفسه');
    return session_('member', m, MEMBER_DAYS);
  });
}

function forgot_(req) {
  const u = findStaff_(req.login);
  if (!u) { Utilities.sleep(600); return { ok: false, code: 'not_found' }; }
  if (!u.email) return { ok: false, code: 'no_email' };
  const C = CacheService.getScriptCache(), k = 'rc:' + u.id, prev = C.get(k);
  if (prev) {
    const o = JSON.parse(prev);
    if (Date.now() - o.t < 60000) return { ok: true, to: mask_(u.email) };
  }
  const code = String(Math.floor(100000 + Math.random() * 900000));
  C.put(k, JSON.stringify({ c: code, n: 0, t: Date.now() }), CODE_MINUTES * 60);
  const fund = readSettings_().name || 'صندوق العائلة', what = u.hash ? 'استعادة كلمة السر' : 'اختيار كلمة السر';
  MailApp.sendEmail({
    to: u.email,
    subject: 'رمز ' + what + ' — ' + fund,
    name: fund,
    body: 'رمز ' + what + ': ' + code + '\nالرمز صالح لمدة ' + CODE_MINUTES + ' دقيقة.',
    htmlBody: '<div dir="rtl" style="font-family:Arial,sans-serif;font-size:16px;line-height:1.7">' +
      'أهلًا ' + html_(u.name) + '،<br><br>رمز ' + what + ' في موقع ' + html_(fund) + ':<br>' +
      '<b style="font-size:30px;letter-spacing:6px">' + code + '</b><br><br>' +
      'الرمز صالح لمدة ' + CODE_MINUTES + ' دقيقة. إذا ما طلبت ' + what + '، تجاهل هذي الرسالة.</div>'
  });
  return { ok: true, to: mask_(u.email) };
}

function reset_(req) {
  const u = findStaff_(req.login);
  if (!u) return { ok: false, code: 'not_found' };
  const C = CacheService.getScriptCache(), k = 'rc:' + u.id, raw = C.get(k);
  if (!raw) return { ok: false, code: 'code_expired' };
  const o = JSON.parse(raw);
  if (o.n >= 5) { C.remove(k); return { ok: false, code: 'code_expired' }; }
  if (String(req.code || '').replace(/\D/g, '') !== o.c) {
    o.n++; C.put(k, JSON.stringify(o), CODE_MINUTES * 60); Utilities.sleep(700);
    return { ok: false, code: 'bad_code' };
  }
  if (String(req.password || '').length < 6) return { ok: false, code: 'weak_password' };
  ACTOR_ = actor_({ role: u.role, name: u.name, rec: u });
  const first = !u.hash;
  logged_(function () { setPw_(u, String(req.password)); upsert_('users', u); logAdd_('تسجيل الدخول', 'تعديل', u.name, first ? 'كلمة السر: ما كانت محددة' : 'كلمة السر: القديمة', first ? 'كلمة السر: اختارها بنفسه أول دخول (برمز الإيميل)' : 'كلمة السر: استعادها برمز الإيميل'); });
  C.remove(k);
  return session_(u.role, u, STAFF_DAYS);
}

function passwd_(who, req) {
  if (who.role === 'member') return memberPin_(who, req);
  const u = who.rec;
  if (!checkPw_(u, req.old)) { Utilities.sleep(900); return { ok: false, code: 'bad_password' }; }
  if (String(req.password || '').length < 6) return { ok: false, code: 'weak_password' };
  ACTOR_ = actor_(who);
  logged_(function () { setPw_(u, String(req.password)); upsert_('users', u); logAdd_('حسابي', 'تعديل', u.name, 'كلمة السر: القديمة', 'كلمة السر: تغيّرت'); });
  return session_(u.role, u, STAFF_DAYS);
}

function findStaff_(login) {
  const id = String(login || '').trim();
  if (!id) return null;
  const users = readTable_('users');
  if (isEmail_(id)) {
    const e = id.toLowerCase();
    return users.filter(function (u) { return String(u.email).toLowerCase() === e; })[0] || null;
  }
  const ph = phone_(id);
  if (!ph) return null;
  return users.filter(function (u) { return u.phone && u.phone === ph; })[0] || null;
}

function ensureDev_() {
  if (readTable_('users').some(function (u) { return u.role === 'dev'; })) return;
  const pw = PropertiesService.getScriptProperties().getProperty('LEADER_PASSWORD');
  let email = '';
  try { email = Session.getEffectiveUser().getEmail(); } catch (e) {}
  if (!pw || !email) return;
  withLock_(function () {
    if (readTable_('users').some(function (u) { return u.role === 'dev'; })) return;
    const u = { id: 'u' + Date.now().toString(36), role: 'dev', name: 'أنس', phone: '', email: email.toLowerCase(), created: Date.now() };
    setPw_(u, pw);
    upsert_('users', u);
  });
}

/* ---------- الجلسات وكلمات السر ---------- */

function session_(role, rec, days) {
  const p = { r: role, u: rec.id, x: Date.now() + days * 864e5, k: stamp_(role, rec) };
  const body = Utilities.base64EncodeWebSafe(JSON.stringify(p));
  return { ok: true, token: body + '.' + sign_(body), role: role, name: rec.name };
}

function auth_(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2 || sign_(parts[0]) !== parts[1]) return null;
  let p;
  try { p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString()); }
  catch (e) { return null; }
  if (!p || !(p.x > Date.now())) return null;
  if (p.r === 'member') {
    const m = readTable_('members').filter(function (x) { return x.id === p.u; })[0];
    if (!m || !m.phone || !m.pin || stamp_('member', m) !== p.k) return null;
    return { role: 'member', id: m.id, name: m.name, rec: m };
  }
  const u = readTable_('users').filter(function (x) { return x.id === p.u; })[0];
  if (!u || stamp_(u.role, u) !== p.k) return null;
  return { role: u.role, id: u.id, name: u.name, rec: u };
}

function stamp_(role, rec) {
  if (role === 'member') return hex_(digest_('m|' + rec.phone + '|' + (rec.pinSalt || ''))).slice(0, 12);
  return String(rec.salt || '').slice(0, 12);
}

function secret_() {
  const P = PropertiesService.getScriptProperties();
  let s = P.getProperty('TOKEN_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); P.setProperty('TOKEN_SECRET', s); }
  return s;
}

function sign_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, secret_())); }
function digest_(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8); }
function hex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }

function hash_(pw, salt) {
  let h = hex_(digest_(salt + '|' + pw));
  for (let i = 0; i < 300; i++) h = hex_(digest_(h + salt));
  return h;
}
function setPw_(u, pw) { u.salt = Utilities.getUuid().replace(/-/g, ''); u.hash = hash_(pw, u.salt); }
function checkPw_(u, pw) { return !!(u.hash && u.salt && pw) && hash_(String(pw), u.salt) === u.hash; }

function isEmail_(s) { return String(s).indexOf('@') > 0; }
function phone_(s) {
  let d = String(s == null ? '' : s)
    .replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 1632); })
    .replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 1776); })
    .replace(/\D/g, '');
  if (!d) return '';
  if (d.indexOf('00') === 0) d = d.slice(2);
  if (d.indexOf('966') === 0) d = '0' + d.slice(3);
  if (d.length === 9 && d.charAt(0) === '5') d = '0' + d;
  return d.length >= 8 ? d : '';
}
function mask_(e) {
  const p = String(e).split('@');
  return p[0].slice(0, 2) + '•••@' + (p[1] || '');
}
function html_(s) { return String(s || '').replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function fail_(code, msg) { const e = new Error(msg || code); e.code = code; throw e; }
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { try { lock.releaseLock(); } catch (_) {} }
}

/* ---------- البيانات حسب الدور ---------- */

function pubMem_(m) { const o = Object.assign({}, m); o.hasPin = !!m.pin; o.pinTemp = !!m.pinTemp; delete o.pin; delete o.pinSalt; return o; }

function data_(who) {
  const set = readSettings_(), mem = readTable_('members'), pay = readTable_('payments'), mov = readTable_('moves');
  const me = { role: who.role, name: who.name, id: who.id }, cus = readTable_('custody'), items = readTable_('cusItems'), adds = readTable_('cusAdds');
  if (who.role === 'member') {
    const own = cus.filter(function (c) { return c.member === who.id; }), ids = own.map(function (c) { return c.id; });
    return {
      ok: true, v: VERSION, at: Date.now(), me: me,
      cus: own,
      items: items.filter(function (i) { return ids.indexOf(i.custody) >= 0; }),
      adds: adds.filter(function (a) { return ids.indexOf(a.custody) >= 0; }),
      set: { name: set.name || '', theme: set.theme || '' },
      mem: mem.filter(function (m) { return m.id === who.id; }).map(pubMem_),
      pay: pay.filter(function (p) { return p.member === who.id; }),
      mov: mov.filter(function (v) { return v.kind === 'out'; }).map(function (v) {
        return { id: v.id, kind: 'out', amount: v.amount, date: v.date, desc: v.desc, group: v.group, reason: v.reason, created: v.created, event: v.event || '' };
      }),
      agg: agg_(set, mem, pay, mov)
    };
  }
  const o = { ok: true, v: VERSION, at: Date.now(), me: me, set: set, mem: mem.map(pubMem_), pay: pay, mov: mov, cus: cus, items: items, adds: adds };
  if (who.role === 'dev') {
    o.users = readTable_('users').map(function (u) {
      return { id: u.id, role: u.role, name: u.name, phone: u.phone, email: u.email, created: u.created, member: u.member || '' };
    });
  }
  return o;
}

/** الأرقام الإجمالية للعضو، بنفس حسابات الموقع. */
function agg_(set, mem, pay, mov) {
  const CUR = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM'), cy = +CUR.slice(0, 4), LAST = prevYM_(CUR);
  const P = {};
  pay.forEach(function (p) { P[p.member + '~' + p.month] = p; });
  const od = set.openDate || '', op = +set.opening || 0, yOf = function (s) { return +String(s || '').slice(0, 4) || 0; };
  let minY = cy, maxY = cy;
  if (od) minY = Math.min(minY, yOf(od));
  pay.forEach(function (p) { const y = yOf(p.month); if (y > 1900) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); } });
  mov.forEach(function (v) { const y = yOf(v.date); if (y > 1900) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); } });
  const years = {};
  for (let y = minY; y <= maxY; y++) {
    const e = y + '-12-31';
    let b = (!od || od <= e) ? op : 0;
    pay.forEach(function (p) { if (String(p.month) + '-01' <= e) b += +p.amount || 0; });
    mov.forEach(function (v) { if ((v.date || '') <= e) b += (v.kind === 'in' ? 1 : -1) * (+v.amount || 0); });
    years[y] = { open: od && yOf(od) === y ? op : 0, sub: 0, other: 0, out: 0, end: r2_(b) };
  }
  pay.forEach(function (p) { const Y = years[yOf(p.month)]; if (Y) Y.sub += +p.amount || 0; });
  mov.forEach(function (v) {
    const Y = years[yOf(v.date)];
    if (Y) { if (v.kind === 'in') Y.other += +v.amount || 0; else Y.out += +v.amount || 0; }
  });
  Object.keys(years).forEach(function (y) { ['sub', 'other', 'out'].forEach(function (k) { years[y][k] = r2_(years[y][k]); }); });
  // الملخص الشهري: دخل وخرج كل شهر، والرصيد في آخره
  const D = {}, months = {}, odk = od ? String(od).slice(0, 7) : '';
  const add = function (k, f, v) { (D[k] = D[k] || { sub: 0, other: 0, out: 0 })[f] += v; };
  let bal = od ? 0 : op;
  pay.forEach(function (p) { if (yOf(p.month) > 1900) add(String(p.month).slice(0, 7), 'sub', +p.amount || 0); });
  mov.forEach(function (v) {
    const k = String(v.date || '').slice(0, 7), a = +v.amount || 0;
    if (yOf(k) > 1900) add(k, v.kind === 'in' ? 'other' : 'out', a); else bal += v.kind === 'in' ? a : -a;
  });
  for (let y = minY; y <= maxY; y++) for (let mo = 1; mo <= 12; mo++) {
    const k = y + '-' + pad_(mo), d = D[k] || { sub: 0, other: 0, out: 0 };
    if (odk === k) bal += op;
    bal += d.sub + d.other - d.out;
    months[k] = { sub: r2_(d.sub), other: r2_(d.other), out: r2_(d.out), end: r2_(bal) };
  }
  let adv = 0, act = 0, paid = 0, got = 0, owed = 0, who = 0;
  pay.forEach(function (p) {
    if (String(p.month) > cy + '-12') adv += +p.amount || 0;
    if (p.month === CUR) got += +p.amount || 0;
  });
  mem.forEach(function (m) {
    const amt = +m.amount || 0, start = m.start || CUR;
    if (start <= CUR && (!m.end || m.end >= CUR)) {
      act++;
      const p = P[m.id + '~' + CUR];
      if (p && (+p.amount || 0) >= (p.due != null ? +p.due : amt)) paid++;
    }
    const end = m.end && m.end < LAST ? m.end : LAST;
    let o = 0;
    for (let ym = start, i = 0; ym <= end && i < 600; ym = nextYM_(ym), i++) {
      const p = P[m.id + '~' + ym], d = p && p.due != null ? +p.due : amt, pd = p ? +p.amount || 0 : 0;
      if (pd < d) o += d - pd;
    }
    owed += o;
    if (o > 0) who++;
  });
  return { cur: CUR, years: years, months: months, adv: r2_(adv), act: act, paid: paid, got: r2_(got), owed: r2_(owed), who: who, members: mem.length };
}

function r2_(n) { return Math.round(n * 100) / 100; }
function pad_(n) { return (n < 10 ? '0' : '') + n; }
function nextYM_(ym) { let y = +ym.slice(0, 4), m = +ym.slice(5, 7) + 1; if (m > 12) { m = 1; y++; } return y + '-' + pad_(m); }
function prevYM_(ym) { let y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1; if (m < 1) { m = 12; y--; } return y + '-' + pad_(m); }

/* ---------- رابط العهدة: صاحب العهدة يسجّل مصروفاته بدون حساب ---------- */

function cusAuth_(req) {
  const id = String(req.c || ''), k = String(req.k || '');
  const c = id && k ? readTable_('custody').filter(function (x) { return x.id === id; })[0] : null;
  if (!c || !c.key || c.key !== k) { Utilities.sleep(700); fail_('bad_link'); }
  ACTOR_ = { name: c.name, contact: c.phone, role: 'صاحب عهدة' };
  return c;
}

function cusView_(c) {
  const items = readTable_('cusItems').filter(function (i) { return i.custody === c.id; });
  const u = c.by ? readTable_('users').filter(function (x) { return x.id === c.by; })[0] : null;
  return {
    ok: true, v: VERSION, fund: readSettings_().name || '', theme: readSettings_().theme || '',
    cus: { id: c.id, name: c.name, amount: c.amount, purpose: c.purpose, date: c.date, status: c.status, spent: c.spent, returned: c.returned, closed: c.closed, handed: c.handed, handNote: c.handNote },
    items: items.map(function (i) { return { id: i.id, amount: i.amount, desc: i.desc, date: i.date, status: i.status, note: i.note, created: i.created, file: !!i.file }; }),
    adds: readTable_('cusAdds').filter(function (a) { return a.custody === c.id; }).map(function (a) { return { id: a.id, amount: a.amount, note: a.note, status: a.status, created: a.created, answered: a.answered }; }),
    by: u ? { name: u.name, phone: u.phone, role: u.role } : null
  };
}

function cusOpen_(c) {
  if (c.status === 'closed') fail_('closed');
  if (c.status === 'handed') fail_('handed');
}

function cusAdd_(req) {
  const c = cusAuth_(req);
  cusOpen_(c);
  const it = req.item || {}, amount = Math.round((+it.amount || 0) * 100) / 100, desc = String(it.desc || '').trim().slice(0, 120);
  if (!(amount > 0) || amount > 1e7) fail_('bad_request');
  if (!desc) fail_('need_desc');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(it.date || '')) ? String(it.date) : Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  const mine = readTable_('cusItems').filter(function (i) { return i.custody === c.id; });
  let doc, before = null;
  if (it.id) {
    doc = mine.filter(function (i) { return i.id === String(it.id); })[0];
    if (!doc || doc.status !== 'pending') fail_('locked');
    before = Object.assign({}, doc);
  } else {
    if (mine.length >= 300) fail_('too_many');
    doc = { id: 'i' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36), custody: c.id, status: 'pending', group: '', reason: '', move: '', note: '', created: Date.now(), decided: null, file: '' };
  }
  doc.amount = amount; doc.desc = desc; doc.date = date;
  if (it.file === null && doc.file) { trashFile_(doc.file); doc.file = ''; }
  if (it.file && it.file.data) {
    const old = doc.file;
    doc.file = saveInvoice_(c, doc, it.file);
    trashFile_(old);
  }
  upsert_('cusItems', doc);
  logChange_('cusItems', before, doc);
  return cusView_(c);
}

function cusDel_(req) {
  const c = cusAuth_(req);
  cusOpen_(c);
  const doc = readTable_('cusItems').filter(function (i) { return i.custody === c.id && i.id === String(req.id || ''); })[0];
  if (!doc || doc.status !== 'pending') fail_('locked');
  trashFile_(doc.file);
  remove_('cusItems', doc.id);
  logChange_('cusItems', doc, null);
  return cusView_(c);
}

/** صاحب العهدة يسلّمها: تنقفل عليه، وتنتظر المدير يعتمد التسوية. */
function cusHand_(req) {
  const c = cusAuth_(req);
  cusOpen_(c);
  const before = Object.assign({}, c);
  c.status = 'handed';
  c.handed = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  c.handNote = String(req.note || '').trim().slice(0, 200);
  upsert_('custody', c);
  logChange_('custody', before, c);
  return cusView_(c);
}

/** صاحب العهدة يأكّد إنه استلم مبلغ أضافه المدير على العهدة (أو يقول ما استلمه). */
function cusRcv_(req) {
  const c = cusAuth_(req);
  if (c.status === 'closed') fail_('closed');
  const a = readTable_('cusAdds').filter(function (x) { return x.custody === c.id && x.id === String(req.id || ''); })[0];
  if (!a) fail_('bad_request');
  if (a.status !== 'asked') fail_('answered');
  const before = Object.assign({}, a);
  a.status = req.ok === true ? 'received' : 'refused';
  a.answered = Date.now();
  upsert_('cusAdds', a);
  logChange_('cusAdds', before, a);
  return cusView_(c);
}

/* ---------- فواتير العهد: تنحفظ في مجلد في درايف صاحب الشيت ---------- */

function invoiceFolder_() {
  const P = PropertiesService.getScriptProperties(), id = P.getProperty('INVOICE_FOLDER');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const f = DriveApp.createFolder('فواتير العهد — ' + (readSettings_().name || 'الصندوق'));
  P.setProperty('INVOICE_FOLDER', f.getId());
  return f;
}

function saveInvoice_(c, doc, file) {
  const type = String(file.type || '');
  if (!/^image\/(jpeg|png|webp|gif|heic|heif)$|^application\/pdf$/.test(type)) fail_('bad_file');
  const bytes = Utilities.base64Decode(String(file.data || ''));
  if (!bytes.length || bytes.length > 8 * 1024 * 1024) fail_('big_file');
  const ext = type === 'application/pdf' ? 'pdf' : type.split('/')[1].replace('jpeg', 'jpg');
  const name = [c.name, doc.date, doc.amount + ' ريال', doc.desc].join(' - ').replace(/[\\/:*?"<>|]/g, ' ').slice(0, 120) + '.' + ext;
  return invoiceFolder_().createFile(Utilities.newBlob(bytes, type, name)).getId();
}

function trashFile_(id) {
  if (!id) return;
  try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {}
}

function fileOut_(id) {
  if (!id) fail_('no_file');
  let f;
  try { f = DriveApp.getFileById(id); } catch (e) { fail_('no_file'); }
  const b = f.getBlob();
  return { ok: true, type: b.getContentType(), name: f.getName(), data: Utilities.base64Encode(b.getBytes()) };
}

/* ---------- التعديلات (المدير والمبرمج) ---------- */

function applyOp_(op, who) {
  if (op.op === 'settings') {
    if (who.role !== 'dev') fail_('forbidden');
    const before = readSettings_(), doc = op.doc || {};
    writeSettings_(doc);
    logSettings_(before, doc);
    return;
  }
  if (op.op === 'pin') return savePins_(op.list || [{ id: op.id, pin: op.pin }]);
  if (op.op === 'user') return saveUser_(op.doc || {}, who);
  if (op.op === 'userdel') return delUser_(op.id, who);
  if (!TABLES[op.table] || op.table === 'users') fail_('bad_request', 'unknown table');
  if (op.op === 'set') {
    const doc = op.doc || {};
    const old = doc.id ? readTable_(op.table).filter(function (x) { return x.id === String(doc.id); })[0] || null : null;
    if (op.table === 'members') {
      doc.phone = phone_(doc.phone);
      if (doc.phone && readTable_('members').some(function (m) { return m.id !== doc.id && m.phone === doc.phone; })) fail_('dup_phone');
      doc.pin = old ? old.pin : '';
      doc.pinSalt = old ? old.pinSalt : '';
      doc.pinTemp = old ? old.pinTemp : '';
    }
    upsert_(op.table, doc);
    logChange_(op.table, old, doc);
    return;
  }
  if (op.op === 'del') {
    const old = readTable_(op.table).filter(function (x) { return x.id === String(op.id); })[0] || null;
    if (op.table === 'cusItems' && old) trashFile_(old.file);
    remove_(op.table, op.id);
    if (old) logChange_(op.table, old, null);
    return;
  }
  fail_('bad_request', 'unknown op');
}

function saveUser_(doc, who) {
  if (who.role !== 'dev') fail_('forbidden');
  const users = readTable_('users'), old = users.filter(function (u) { return u.id === doc.id; })[0];
  const before = old ? Object.assign({}, old) : null;
  const u = old || { id: String(doc.id || ('u' + Date.now().toString(36))), created: Date.now() };
  u.role = ROLE_TO_SHEET[doc.role] ? doc.role : 'manager';
  u.name = String(doc.name || '').trim().slice(0, 80);
  u.phone = phone_(doc.phone);
  u.email = String(doc.email || '').trim().toLowerCase();
  u.member = String(doc.member || '');
  if (u.member && !readTable_('members').some(function (m) { return m.id === u.member; })) fail_('bad_request');
  if (u.member && users.some(function (x) { return x.id !== u.id && x.member === u.member; })) fail_('dup_user');
  if (!u.name) fail_('bad_request');
  if (!isEmail_(u.email)) fail_('need_email');
  if (old && old.id === who.id && u.role !== 'dev') fail_('last_dev');
  if (users.some(function (x) { return x.id !== u.id && (x.email === u.email || (u.phone && x.phone === u.phone)); })) fail_('dup_user');
  if (doc.password) {
    if (String(doc.password).length < 6) fail_('weak_password');
    setPw_(u, String(doc.password));
  }
  upsert_('users', u);
  logChange_('users', before, u);
  if (old && doc.password) logAdd_(PAGE.users, 'تعديل', u.name, 'كلمة السر: القديمة', 'كلمة السر: غيّرها المبرمج');
}

function delUser_(id, who) {
  if (who.role !== 'dev') fail_('forbidden');
  if (id === who.id) fail_('last_dev');
  const old = readTable_('users').filter(function (u) { return u.id === id; })[0];
  remove_('users', id);
  if (old) logChange_('users', old, null);
}

/* ---------- الشيت ---------- */

function sheet_(t) {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(t.sheet);
  if (!sh) {
    sh = ss.insertSheet(t.sheet);
    sh.setRightToLeft(true);
    sh.setFrozenRows(1);
  }
  if (sh.getLastColumn() < t.head.length || String(sh.getRange(1, 1).getValue()).trim() === '') {
    sh.getRange(1, 1, 1, t.head.length).setValues([t.head]).setFontWeight('bold');
  }
  return sh;
}

function tz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone(); }

function fromCell_(col, v) {
  if (v instanceof Date) {
    if (MONTH_COLS.indexOf(col) >= 0) return Utilities.formatDate(v, tz_(), 'yyyy-MM');
    if (DATE_COLS.indexOf(col) >= 0) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
    return v.getTime();
  }
  if (NUMBER_COLS.indexOf(col) >= 0) return v === '' || v === null ? null : Number(v);
  if (col === 'kind') return KIND_FROM_SHEET[String(v).trim()] || 'out';
  if (col === 'role') return ROLE_FROM_SHEET[String(v).trim()] || 'manager';
  if (col === 'status') return STATUS_FROM_SHEET[String(v).trim()] || String(v).trim();
  if (col === 'phone') return phone_(v);
  if ((col === 'end' || col === 'member') && (v === '' || v === null)) return null;
  return v === null ? '' : String(v);
}

function toCell_(col, v) {
  if (v === undefined || v === null) return '';
  if (col === 'kind') return KIND_TO_SHEET[v] || v;
  if (col === 'role') return ROLE_TO_SHEET[v] || v;
  if (col === 'status') return STATUS_TO_SHEET[v] || v;
  if (NUMBER_COLS.indexOf(col) >= 0) return Number(v);
  return String(v);
}

function formats_(cols) {
  return [cols.map(function (c) { return NUMBER_COLS.indexOf(c) >= 0 ? 'General' : '@'; })];
}

/** قراءة الجدول مرة وحدة في كل طلب، ونسخ تتحدّث مع كل كتابة. */
function readTable_(key) {
  if (!RT_[key]) RT_[key] = readTableRaw_(key);
  return RT_[key].map(function (o) { return Object.assign({}, o); });
}
function cacheSet_(key, doc) {
  if (!RT_[key]) return;
  const o = {};
  TABLES[key].cols.forEach(function (c) { o[c] = fromCell_(c, toCell_(c, doc[c])); });
  if (key === 'payments') delete o.memberName;
  const L = RT_[key];
  for (let i = 0; i < L.length; i++) if (L[i].id === o.id) { L[i] = o; return; }
  L.push(o);
}
function cacheDel_(key, id) { if (RT_[key]) RT_[key] = RT_[key].filter(function (o) { return o.id !== String(id); }); }

function readTableRaw_(key) {
  const t = TABLES[key], sh = sheet_(t), n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, t.cols.length).getValues()
    .filter(function (r) { return String(r[0]).trim() !== ''; })
    .map(function (r) {
      const o = {};
      t.cols.forEach(function (c, i) { o[c] = fromCell_(c, r[i]); });
      if (key === 'payments') delete o.memberName;
      return o;
    });
}

function rowOf_(sh, id) {
  const n = sh.getLastRow();
  if (n < 2) return -1;
  const ids = sh.getRange(2, 1, n - 1, 1).getDisplayValues();
  for (let i = 0; i < ids.length; i++) if (ids[i][0] === String(id)) return i + 2;
  return -1;
}

function upsert_(key, doc) {
  const t = TABLES[key], sh = sheet_(t);
  if (!doc.id) fail_('bad_request', 'missing id');
  const values = [t.cols.map(function (c) { return toCell_(c, doc[c]); })];
  let r = rowOf_(sh, doc.id);
  if (r < 0) r = sh.getLastRow() + 1;
  sh.getRange(r, 1, 1, t.cols.length).setNumberFormats(formats_(t.cols)).setValues(values);
  cacheSet_(key, doc);
}

function remove_(key, id) {
  const sh = sheet_(TABLES[key]), r = rowOf_(sh, id);
  if (r > 0) sh.deleteRow(r);
  cacheDel_(key, id);
}

/* ---------- سجل العمليات ---------- */

function actor_(who) {
  const r = who.rec || {}, roles = { dev: 'المبرمج التقني', manager: 'مدير الصندوق', member: 'عضو' };
  return { name: who.name || r.name || '', contact: r.phone || r.email || '', role: roles[who.role] || who.role || '' };
}
function logAdd_(page, action, rec, before, after) {
  const a = ACTOR_ || { name: '', contact: '', role: '' };
  LOGQ_.push([Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm:ss'), a.name || a.contact || '—', a.contact || '—', a.role || '—', page || '—', action, rec || '—', before || '—', after || '—'].map(safeCell_));
}
function safeCell_(v) { v = String(v == null ? '' : v); return /^[=+\-@]/.test(v) ? "'" + v : v; }
function norm_(k, v) { if (v === '' || v === null || v === undefined) return ''; return String(toCell_(k, v)); }
function num_(v) { const n = Math.round(Number(v) * 100) / 100; return isNaN(n) ? String(v) : n.toLocaleString('en-US'); }
function memName_(id) { const m = readTable_('members').filter(function (x) { return x.id === String(id); })[0]; return m ? m.name : String(id); }
function cusName_(id) { const c = readTable_('custody').filter(function (x) { return x.id === String(id); })[0]; return c ? c.name : ''; }
function fmtVal_(k, v) {
  if (v === '' || v === null || v === undefined) return '—';
  if (k === 'status') return STATUS_TO_SHEET[v] || String(v);
  if (k === 'kind') return v === 'in' ? 'دخل' : 'خرج';
  if (k === 'role') return { dev: 'المبرمج التقني', manager: 'مدير الصندوق' }[v] || String(v);
  if (k === 'file') return 'مرفقة';
  if (k === 'member') return memName_(v);
  if (k === 'theme') return THEME_NAMES[v] || String(v);
  if (NUMBER_COLS.indexOf(k) >= 0) return num_(v);
  return String(v);
}
function recLabel_(table, d) {
  switch (table) {
    case 'members': return d.name;
    case 'payments': return 'دفعة ' + memName_(d.member) + ' لشهر ' + d.month;
    case 'moves': return d.desc || (d.kind === 'in' ? 'إيراد' : 'مصروف');
    case 'custody': return 'عهدة ' + d.name;
    case 'cusItems': return (d.desc || 'مصروف') + ' — عهدة ' + cusName_(d.custody);
    case 'cusAdds': return 'إضافة ' + num_(d.amount) + ' على عهدة ' + cusName_(d.custody);
    case 'users': return d.name;
  }
  return '';
}
/** يسجّل الفرق بين القديم والجديد (أو الإضافة أو الحذف). */
function logChange_(table, old, neu) {
  const F = FIELD[table] || {}, keys = Object.keys(F), d = neu || old;
  if (!d) return;
  const page = table === 'moves' ? (d.kind === 'in' ? 'الإيرادات' : 'المصروفات') : PAGE[table];
  const rec = recLabel_(table, d);
  if (old && neu) {
    const b = [], a = [];
    keys.forEach(function (k) {
      const x = norm_(k, old[k]), y = norm_(k, neu[k]);
      if (x === y) return;
      b.push(F[k] + ': ' + fmtVal_(k, old[k]));
      a.push(F[k] + ': ' + (k === 'file' && x && y ? 'تغيّرت' : fmtVal_(k, neu[k])));
    });
    if (b.length) logAdd_(page, 'تعديل', rec, b.join('\n'), a.join('\n'));
    return;
  }
  const lines = keys.filter(function (k) { return norm_(k, d[k]) !== ''; }).map(function (k) { return F[k] + ': ' + fmtVal_(k, d[k]); }).join('\n');
  if (neu) logAdd_(page, 'إضافة', rec, '—', lines);
  else logAdd_(page, 'حذف', rec, lines, '—');
}
function logSettings_(old, doc) {
  const b = [], a = [];
  SETTINGS.keys.forEach(function (k, i) {
    if (norm_(k, old[k]) === norm_(k, doc[k])) return;
    b.push(SETTINGS.labels[i] + ': ' + fmtVal_(k, old[k]));
    a.push(SETTINGS.labels[i] + ': ' + fmtVal_(k, doc[k]));
  });
  if (b.length) logAdd_('الإعدادات', 'تعديل', 'إعدادات الصندوق', b.join('\n'), a.join('\n'));
}
function logSheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(LOG.sheet);
  if (!sh) {
    sh = ss.insertSheet(LOG.sheet);
    sh.setRightToLeft(true);
    sh.getRange(1, 1, 1, LOG.head.length).setValues([LOG.head]).setFontWeight('bold');
    sh.setFrozenRows(1);
    LOG.widths.forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  }
  return sh;
}
function flushLog_() {
  if (!LOGQ_.length) return;
  const sh = logSheet_(), rows = LOGQ_;
  LOGQ_ = [];
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, LOG.head.length).setNumberFormat('@').setValues(rows).setWrap(true).setVerticalAlignment('top');
}
/** يقفل، ينفّذ، وبعدين يكتب السجل حتى لو صار خطأ في النص. */
function logged_(fn) {
  return withLock_(function () {
    try { return fn(); } finally { try { flushLog_(); } catch (e) {} }
  });
}

function settingsSheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(SETTINGS.sheet);
  if (!sh) {
    sh = ss.insertSheet(SETTINGS.sheet);
    sh.setRightToLeft(true);
    sh.getRange(1, 1, 1, 3).setValues([['المفتاح', 'القيمة', 'الوصف']]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function readSettings_() {
  const sh = settingsSheet_(), n = sh.getLastRow(), o = {};
  if (n < 2) return o;
  sh.getRange(2, 1, n - 1, 2).getValues().forEach(function (r) {
    const k = String(r[0]).trim();
    if (SETTINGS.keys.indexOf(k) >= 0) o[k] = fromCell_(k, r[1]);
  });
  return o;
}

function writeSettings_(doc) {
  const sh = settingsSheet_();
  const rows = SETTINGS.keys.map(function (k, i) { return [k, toCell_(k, doc[k]), SETTINGS.labels[i]]; });
  const fmts = SETTINGS.keys.map(function (k) { return ['@', NUMBER_COLS.indexOf(k) >= 0 ? 'General' : '@', '@']; });
  sh.getRange(2, 1, rows.length, 3).setNumberFormats(fmts).setValues(rows);
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
