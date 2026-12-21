# ✅ Quick Setup Checklist

Iss file ko follow karo step-by-step. Har step complete hone par checkbox tick karo.

## 🎯 Pre-requisites

- [ ] GitHub account hai
- [ ] Email address hai (Gmail/Yahoo/any)
- [ ] Telegram app installed hai

---

## 📝 Setup Steps

### 1️⃣ Cloudinary Setup (5 minutes)
- [ ] https://cloudinary.com/users/register/free par account banaya
- [ ] Dashboard se **Cloud Name** copy kiya
- [ ] Upload Preset banaya (Unsigned mode)
- [ ] `js/app.js` me lines 7-8 update kiye

**Values to fill:**
```javascript
cloudinaryCloudName: 'YOUR_CLOUD_NAME_HERE',
cloudinaryUploadPreset: 'YOUR_PRESET_NAME_HERE',
```

---

### 2️⃣ Web3Forms Setup (3 minutes)
- [ ] https://web3forms.com par account banaya
- [ ] Access Key generate kiya
- [ ] Email settings configure kiye
- [ ] `js/app.js` me line 11 update kiya

**Value to fill:**
```javascript
web3formsKey: 'YOUR_ACCESS_KEY_HERE',
```

---

### Supabase Registration Storage (Aushadhi Yog Org)
- [ ] In the Aushadhi Yog Supabase project (`yswvzollytzwfrzqodbp`), apply `supabase/migrations/20261221_farmer_collector_submissions.sql` once
- [ ] Apply `supabase/migrations/20261221_legacy_farmer_registrations_rls.sql` to enable RLS and revoke public client access to the legacy ID ledger
- [ ] Apply `supabase/migrations/20261221_financial_year_registration_ids.sql` once to this shared project (do not apply separately per repo)
- [ ] Deploy the updated `supabase/functions/registration-submit/index.ts` as `registration-submit` with JWT verification enabled
- [ ] Confirm the completed form appears in `public.agri_registration_intakes`; it stores the form payload and server-issued registration ID
- [ ] Keep this table service-role-only; do not add public read/write policies

**New IDs:** Farmer: `VA/FR/<first 5 letters of farmer name>/26-27/0016`; Collector: `VA/CR/<first 5 letters of applicant name>/26-27/0017` (examples if Farmer submits first). The prefixes distinguish forms, while one atomic sequence is shared across both forms per financial year. Existing IDs are not rewritten; current FY continues after `0015`.

The website first registers the form with this project, then generates the PDF using the returned ID. The `registration-pdf` sender also runs in this same project so it uses this project's Telegram secrets.

### 3️⃣ Telegram PDF Delivery (secure setup)
- [ ] Telegram me @BotFather se bot token banaya ya purana exposed token revoke karke naya token liya
- [ ] Bot ko intended Telegram group me add kiya aur document bhejne ki permission di
- [ ] Group ka `TELEGRAM_CHAT_ID` hasil kiya
- [ ] Supabase Dashboard → Aushadhi Yog Org project (`yswvzollytzwfrzqodbp`) → Edge Functions → Secrets me `TELEGRAM_BOT_TOKEN` aur `TELEGRAM_CHAT_ID` set kiye
- [ ] Is repo ke `supabase/functions/registration-pdf/index.ts` ko isi Org project me deploy kiya, JWT verification enabled ke saath

**Important:** Dono values Aushadhi Yog Org ke Supabase Edge Function Secrets me honi chahiye—`js/app.js`, `index.html`, CSS, GitHub Secrets, ya kisi committed file me nahi. Supabase secrets project-specific hote hain; doosre project (`wopegverenacfsrxyvoe`) me set values yahan apply nahi hoti. Farmer website isi Org project ke `registration-pdf` endpoint ko call karti hai. Endpoint URL aur publishable key public ho sakte hain; bot token nahi.

**Local testing:** Repo root ke ignored `.env.local` file me `TELEGRAM_BOT_TOKEN=...` aur `TELEGRAM_CHAT_ID=...` rakhein. Function ko Supabase CLI/local Edge Runtime se run karein; secret values ko kabhi commit na karein. Local frontend ka `Origin` `index.ts` ki `ALLOWED_ORIGINS` list me hona chahiye.

**Chat ID:** Bot ko group me add karke ek test message bhejein; Bot API `getUpdates` se group chat ka numeric ID dekhein. Token ko browser URL, source code, ya chat me paste na karein.

---

### 4️⃣ GitHub Repository Setup (5 minutes)
- [ ] GitHub par login kiya
- [ ] New repository banaya (name: `aushadi-portal`)
- [ ] Repository public set kiya
- [ ] Sare files upload kiye:
  - [ ] index.html
  - [ ] success.html
  - [ ] css/style.css
  - [ ] js/app.js
  - [ ] README.md
- [ ] Commit kiya

---

### 5️⃣ GitHub Pages Deploy (2 minutes)
- [ ] Repository Settings me gaya
- [ ] Pages section khola
- [ ] Source: `Deploy from a branch` select kiya
- [ ] Branch: `main` select kiya
- [ ] Save kiya
- [ ] 2-3 minutes wait kiya
- [ ] Website link copy kiya

**Your website:** `https://YOUR_USERNAME.github.io/aushadi-portal/`

---

## 🧪 Testing Checklist

- [ ] Website khuli properly
- [ ] Form ka Step 1 dikha
- [ ] Next button se Step 2 me gaya
- [ ] All 5 steps navigate kiye
- [ ] Upload button click kiya (Cloudinary widget khula)
- [ ] Test image upload kiya
- [ ] Form submit kiya
- [ ] Success page dikha
- [ ] Email received kiya (Web3Forms se)
- [ ] Telegram message received kiya

---

## 🎨 Customization (Optional)

- [ ] Phone number update kiya (`index.html` + `success.html`)
- [ ] Email address update kiya
- [ ] Brand color change kiya (agar chahiye)
- [ ] Logo add kiya (agar hai)

---

## 📊 Final Check

- [ ] Website mobile me properly khul rahi hai
- [ ] All links working hain
- [ ] Images upload ho rahe hain
- [ ] Notifications aa rahe hain (Email + Telegram)
- [ ] Success page redirect ho raha hai

---

## 🎉 Congratulations!

Agar sare checkboxes tick hain, to tumhara portal **100% ready** hai! 🚀

**Website URL:** _____________________________

**Live Date:** _____________________________

---

## 📞 Need Help?

Agar kisi step me problem aa rahi hai:

1. README.md file ka "Common Issues & Solutions" section padho
2. Browser console (F12) me errors check karo
3. Sare configuration values double-check karo
4. Har service ka dashboard dekho (working hai ya nahi)

---

**Time Estimate:**
- Total setup: ~20-25 minutes
- Testing: ~10 minutes
- Customization: ~15 minutes (optional)

**Total: Under 1 hour me pura portal live! 🌱**
