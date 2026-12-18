# انتشار آ روی میهن‌وب‌هاست بعد از Push به main

بعد از Push به GitHub، انتشار روی این هاست دستی است. اگر فقط مستندات تغییر کرده، نیازی به انتشار نیست. برای تغییرات سایت، مراحل ۱ تا ۵ را در **Terminal سی‌پنل** و مرحلهٔ ۶ را روی کامپیوترت انجام بده.

**اگر مرحله‌ای خطا داد، همان‌جا توقف کن.** چون Build در مسیر سایت فعال انجام می‌شود، زمان کم‌ترافیک را انتخاب کن و تا پایان کار انتشار دیگری شروع نکن.

## ۱. ورود به پروژه و بررسی وضعیت

محیط Node.js مخصوص همین اپ را فعال کن تا دستورها با نسخهٔ درست Node و پکیج‌های هاست اجرا شوند.

```bash
source /home/zpbanyft/nodevenv/repositories/acoffee/22/bin/activate
cd /home/zpbanyft/repositories/acoffee
node -v
git branch --show-current
git status --short
```

باید Node نسخهٔ ۲۲، شاخهٔ `main` و خروجی خالی برای دستور آخر ببینی. اگر فایلی نمایش داده شد، قبل از Pull اختلافش را بررسی کن تا تغییرات روی هاست از بین نرود.

## ۲. دریافت نسخهٔ جدید

```bash
git pull --ff-only origin main &&
git rev-parse HEAD origin/main &&
git status --short
```

گزینهٔ `--ff-only` جلوی ساختن کامیت ادغام روی هاست را می‌گیرد. دو شناسه باید یکسان و مطابق کامیت موردنظر در GitHub باشند. وضعیت Git هم باید تمیز بماند.

برای دیدن تغییرات نسبت به آخرین نسخهٔ ساخته‌شده اجرا کن.

```bash
git diff --name-only "$(cat .next/DEPLOY_COMMIT)" HEAD
```

اگر فایل شناسه وجود نداشت، تغییرات را در GitHub از آخرین انتشار موفق بررسی کن. حتی اگر Pull پیام `Already up to date` داد، ممکن است برنامه هنوز نسخهٔ قبلی را اجرا کند.

## ۳. آماده‌سازی فقط در صورت نیاز

برای تغییرات معمول صفحات، فرم‌ها و منطق برنامه مستقیم به مرحلهٔ ۴ برو.

**اگر وابستگی‌ها در `package.json` یا `package-lock.json` تغییر کرده‌اند**، پکیج‌ها را نصب کن. در این هاست اجرای خودکار postinstall ممکن است Prisma را از مسیر اشتباه اجرا کند، بنابراین نصب و تولید Client جدا هستند.

```bash
npm install --include=dev --package-lock=true --no-save --no-audit --no-fund --ignore-scripts &&
npm rebuild --ignore-scripts=false esbuild sharp @prisma/engines
```

**بعد از نصب پکیج‌ها یا تغییر `prisma/schema.prisma`**، Prisma Client را از ریشهٔ پروژه بساز تا کد با مدل‌های جدید هماهنگ شود.

```bash
node node_modules/prisma/build/index.js generate --config prisma.config.ts --no-hints
```

**اگر فایل جدیدی در `prisma/migrations/` هست**، قبل از انتشار وضعیت دیتابیس را بررسی کن.

```bash
node --env-file=.env.production node_modules/prisma/build/index.js migrate status
```

اگر migration معلق بود، انتشار عادی را متوقف کن. فقط پس از تأیید جداگانه، بکاپ تازه و بررسی سازگاری با نسخهٔ در حال اجرا، migration تأییدشده را اعمال کن. اگر با نسخهٔ فعلی ناسازگار است، زمان توقف سرویس را جداگانه هماهنگ کن.

```bash
node --env-file=.env.production node_modules/prisma/build/index.js migrate deploy &&
node --env-file=.env.production node_modules/prisma/build/index.js migrate status
```

وقتی وضعیت دیتابیس به‌روز بود ادامه بده. اگر کد جدید متغیر محیطی تازه‌ای لازم دارد، قبل از Build آن را در `.env.production` همین پروژه تنظیم کن.

## ۴. ساخت برنامه و ثبت شناسهٔ انتشار

```bash
git status --short
```

اگر خروجی خالی بود، این بلوک را یکجا اجرا کن.

```bash
mkdir -p tmp &&
flock -n -E 75 tmp/deploy.lock bash -ec '
  release=$(git rev-parse HEAD)
  bash scripts/build-cpanel.sh
  test -s .next/BUILD_ID
  test "$(git rev-parse HEAD)" = "$release"
  printf "%s\n" "$release" > .next/DEPLOY_COMMIT
  echo "Build OK: $release"
'
```

اسکریپت Build تعداد پردازش‌ها و تردها را محدود می‌کند تا دوباره به سقف ۱۵۰ ترد هاست نرسیم. قفل مشترک هم از هم‌زمانی Build با بکاپ و بررسی پرداخت‌ها جلوگیری می‌کند.

**فقط با دیدن `Build OK` و شناسهٔ درست ادامه بده.** اگر پیامی نیامد، بلافاصله `echo $?` را اجرا کن. کد ۷۵ یعنی قفل مشغول است. چند دقیقه بعد همین بلوک را تکرار کن. اگر Build شکست خورد، برنامه را Restart نکن.

## ۵. جایگزینی پردازش‌های قدیمی

برنامه شناسهٔ انتشار را هنگام شروع می‌خواند. در این هاست قبلاً دکمهٔ Restart سی‌پنل پردازش‌های قدیمی را زنده نگه داشته بود. برای همین ابتدا پردازش‌های مربوط به همین پروژه را پیدا کن.

```bash
ps -ww -u "$(id -un)" -o pid,lstart,nlwp,rss,args | grep '[l]snode'
```

فقط ردیف‌هایی را انتخاب کن که مسیرشان دقیقاً `lsnode:/home/zpbanyft/repositories/acoffee/` است. در دستور زیر به‌جای نمونه‌ها، شماره‌های ستون اول خروجی همین لحظه را بگذار. اگر یک ردیف داری، فقط همان یک شماره را وارد کن. اگر ردیفی نیست، از این دستور بگذر.

```bash
kill -TERM PID1 PID2
```

این کار ممکن است چند ثانیه اختلال ایجاد کند. در حالی که Node.js App روشن است، [صفحهٔ ورود](https://acoffeeroasters.com/login) را باز کن تا هاست برنامه را از طریق `server-cpanel.cjs` با محدودیت CPU اجرا کند.

دستور `ps` بالا را دوباره اجرا کن. پردازش‌های قدیمی باید رفته باشند و پردازش جدید زمان شروع تازه داشته باشد.

## ۶. تأیید نسخهٔ آنلاین

در **PowerShell ویندوز** اجرا کن.

```powershell
curl.exe -I --max-time 30 https://acoffeeroasters.com/login
```

- پاسخ باید `200 OK` باشد.
- مقدار هدر `X-Acoffee-Release` باید دقیقاً با شناسهٔ `Build OK` در مرحلهٔ ۴ یکی باشد.
- صفحهٔ تغییرکرده را باز کن و عملکرد همان قابلیت را بررسی کن.

اگر هدر قدیمی بود، پردازش‌های مرحلهٔ ۵ را دوباره بررسی کن. اگر سایت خطا داد، در Terminal سی‌پنل آخرین خطاهای برنامه را ببین.

```bash
tail -n 40 stderr.log
```
