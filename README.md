# Maison POS + Kitchen Display (KDS)

Maison POS এবং Kitchen Display (KDS) এখন ক্লাউড ডাটাবেজ হিসেবে **Turso (Lifetime Free SQLite at the Edge)** ব্যবহার করে।

ফাইলসমূহ:
- `index.html` = POS Terminal (অর্ডার তৈরি, টেবিল, মেনু, রিপোর্ট, স্টাফ)
- `kds.html`   = Kitchen Display (রান্নাঘরের স্ক্রিন / মনিটর)
- `turso.js`   = Turso Database Client (Hrana v2 HTTP Protocol)
- `config.js`  = Turso ডাটাবেজ কনফিগারেশন ফাইল (অপশনাল)

---

## ⚡ Turso Lifetime Free Database কেন? (Free-for-Dev)
আগে ডাটা ব্রাউজারের LocalStorage-এ সেভ থাকত, যার কারণে POS এবং Kitchen Display একই ব্রাউজারে খুলতে হত এবং হিস্ট্রি ক্লিয়ার করলে ডাটা মুছে যেত।

এখন Turso যুক্ত করায়:
- **আলাদা ডিভাইসে কাজ করবে**: ক্যাশিয়ার মোবাইলে বা ল্যাপটপে POS চালাবেন, কিচেনে আলাদা ট্যাবলেটে KDS স্ক্রিন রিয়েল-টাইমে লাইভ আপডেট হবে!
- **১০০% আজীবন ফ্রি (Lifetime Free)**:
  - 9 GB টোটাল স্টোরেজ
  - ৫০০টি ডাটাবেজ
  - প্রতি মাসে ১০০ কোটি (1 Billion) Row Reads
  - কোনো ক্রেডিট কার্ড প্রয়োজন নেই!
- **নিরাপদ**: ব্রাউজারের ক্যাশ ডিলিট হলেও ডাটা হারাবে না।

---

## 🚀 ২ মিনিটে ফ্রি Turso ডাটাবেজ তৈরি করার নিয়ম

1. **https://turso.tech** এ যান এবং বিনামূল্যে সাইন আপ করুন (GitHub বা Google দিয়ে)।
2. **Turso Web Console** এ যান অথবা টার্মিনালে Turso CLI ব্যবহার করুন:
   - নতুন ডাটাবেজ তৈরি করুন: `turso db create maison-pos`
   - ডাটাবেজের URL দেখুন: `turso db show maison-pos --url` (যেমন: `https://maison-pos-yourorg.turso.io`)
   - অথরাইজেশন টোকেন তৈরি করুন: `turso db tokens create maison-pos`
3. এই URL এবং Token নিচের যেকোনো এক উপায়ে বসিয়ে দিন:

### পদ্ধতি ১: POS Settings স্ক্রিন থেকে (সবচেয়ে সহজ)
1. POS এর বাম পাশের মেনু থেকে **Settings** এ যান।
2. **☁️ Turso Database (Lifetime Free Cloud SQLite)** সেকশনে আপনার **Turso Database URL** এবং **Auth Token** পেস্ট করে **Connect & Sync Turso** বাটনে চাপুন।
3. ব্যাস! টেবিল তৈরি এবং কানেকশন স্বয়ংক্রিয়ভাবে হয়ে যাবে।
4. কিচেন ট্যাবলেটের জন্য **Copy Kitchen Display Link** বাটনে চাপ দিয়ে লিঙ্কটি কপি করে কিচেন ট্যাবলেটে ওপেন করুন (টোকেন টাইপও করতে হবে না!)।

### পদ্ধতি ২: `config.js` ফাইলের মাধ্যমে
`config.js` ফাইলটি খুলে আপনার ডাটাবেজ URL ও টোকেন লিখে সেভ করুন:
```javascript
window.TURSO_CONFIG = {
  url: "https://maison-pos-yourorg.turso.io",
  authToken: "eyJhbGciOi..."
};
```
তাহলে যেকোনো ডিভাইস থেকে সাইটটি ওপেন করলেই স্বয়ংক্রিয়ভাবে ক্লাউড ডাটাবেজের সাথে কানেক্ট হয়ে যাবে।

---

## 🌐 GitHub Pages এ লাইভ করার নিয়ম

1. https://github.com এ লগইন করে **New repository** তৈরি করুন (যেমন: `maison-pos`).
2. `index.html`, `kds.html`, `turso.js`, `config.js`, `README.md` ফাইলগুলো আপলোড করুন।
3. **Commit changes** করুন।
4. **Settings > Pages** এ গিয়ে Branch `main` এবং Folder `/ (root)` সিলেক্ট করে **Save** চাপুন।
5. লিংক পেয়ে যাবেন:
   - POS: `https://your-username.github.io/maison-pos/`
   - Kitchen Display: `https://your-username.github.io/maison-pos/kds.html`

---

## 📱 কিচেন ডিসপ্লে (KDS) আলাদা ট্যাবলেটে কানেক্ট করার উপায়
POS সেটিংস থেকে **Copy Kitchen Display Link** কপি করে আপনার রান্নাঘরের ট্যাবলেট বা টিভিতে ওপেন করুন। লিঙ্কটিতে স্বয়ংক্রিয়ভাবে ডাটাবেজ ক্রেডেনশিয়াল দেওয়া থাকে, ফলে ট্যাবলেটে আলাদা করে কনফিগারেশন টাইপ করতে হবে না।
ক্যাশিয়ার POS এ অর্ডার দিলেই ২ সেকেন্ডের মধ্যে কিচেন ডিসপ্লেতে ঘণ্টা 🔔 বেজে টিকেট চলে আসবে!
