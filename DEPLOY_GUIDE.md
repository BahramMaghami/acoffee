# راهنمای push و انتشار آ روی هاست جدید

آخرین بررسی ۱۵ دسامبر ۲۰۲۶ انجام شده است.

## وضعیت انتقال

کد هاست به کامیت `d3ce837` رسیده و working tree تمیز بوده است. نصب وابستگی‌ها، تولید Prisma Client و build دستی موفق شده‌اند. دیتابیس هنوز بازیابی نشده و DNS هنوز نباید تغییر کند. مقصد PostgreSQL 13.23 است و بکاپ از PostgreSQL 16.15 گرفته شده؛ منتظر پاسخ پشتیبانی برای نسخهٔ ۱۶ یا بالاتر هستیم.

**مراحل restart و انتشار عمومی این راهنما مربوط به بعد از آماده‌شدن و بررسی دیتابیس هستند.** build موفق به‌تنهایی آماده‌بودن سایت را ثابت نمی‌کند. اگر پس از بکاپ، اطلاعات تازه در سایت قبلی ثبت شده، انتقال نهایی به توقف کنترل‌شدهٔ نوشتن، تعیین تکلیف پرداخت‌های در جریان و بکاپ تازه نیاز دارد.

## مشخصات هاست

| مورد | مقدار |
| --- | --- |
| سرور و کاربر | `nphost7` / `zpbanyft` |
| آدرس SSH | `212.33.223.211` |
| پورت SSH | `22` |
| مسیر پروژه | `/home/zpbanyft/repositories/acoffee` |
| Node.js / npm | `22.18.0` / `10.9.3` |
| glibc | `2.34` |
| Application mode | `Production` |
| Startup file | `server.cjs` |
| دیتابیس | `zpbanyft_acoffee_live` |
| کاربر دیتابیس | `zpbanyft_acoffeeapp` |
| تنظیمات خصوصی | `.env.production` در ریشهٔ پروژه، مجوز `600` |

## ورود به SSH هاست جدید

در PowerShell کامپیوتر اجرا کن.

```powershell
ssh zpbanyft@212.33.223.211 -p 22
```

مقابل `Password:` رمز SSH هاست جدید را وارد کن. هنگام تایپ رمز چیزی نمایش داده نمی‌شود. در اولین اتصال، اثرانگشت سرور را با اطلاعات پشتیبانی تطبیق بده.

اتصال مستقیم SSH قبلاً timeout داشته و هنوز موفقیت آن تأیید نشده است. اگر همچنان وصل نشد، از Terminal داخل cPanel استفاده کن؛ دستورهای لینوکسی ادامهٔ راهنما در هر دو محیط یکسان‌اند. IP وب و IP خروجی زرین‌پال را جداگانه تأیید کن؛ برابر بودنشان با IP اتصال SSH را فرض نکن.

## مسیرها در File Manager هاست جدید

در File Manager از Settings گزینهٔ Show Hidden Files را فعال کن تا فایل‌های نقطه‌دار دیده شوند. می‌توانی مسیر کامل هر پوشه را در نوار مسیر وارد کنی.

| مورد | مسیر کامل |
| --- | --- |
| پوشهٔ اصلی حساب | `/home/zpbanyft` |
| ریشهٔ پروژه و مخزن Git | `/home/zpbanyft/repositories/acoffee` |
| تنظیمات محیطی | `/home/zpbanyft/repositories/acoffee/.env.production` |
| تنظیمات Next.js | `/home/zpbanyft/repositories/acoffee/next.config.ts` |
| فایل شروع برنامه | `/home/zpbanyft/repositories/acoffee/server.cjs` |
| اسکریپت build | `/home/zpbanyft/repositories/acoffee/scripts/build-cpanel.sh` |
| خروجی build | `/home/zpbanyft/repositories/acoffee/.next` |
| شناسهٔ انتشار پس از ثبت | `/home/zpbanyft/repositories/acoffee/.next/DEPLOY_COMMIT` |
| پوشهٔ بکاپ انتقال | `/home/zpbanyft/migration-backup` |
| بکاپ آپلودشده | `/home/zpbanyft/migration-backup/acoffee-live-20261214.dump` |
| پوشهٔ عمومی پیش‌فرض حساب | `/home/zpbanyft/public_html` |

مجوز پوشهٔ `migration-backup` برابر `700` و فایل بکاپ و `.env.production` برابر `600` باشد. پروژه از مسیر repositories اجرا می‌شود؛ بکاپ و تنظیمات خصوصی را در public_html قرار نده. مسیر Document Root دامنه را در بخش Domains بررسی کن؛ ممکن است با پوشهٔ عمومی پیش‌فرض تفاوت داشته باشد.

در Node.js App مقدار Application root برابر `repositories/acoffee` و Application startup file برابر `server.cjs` است.

## ۱. commit و push از کامپیوتر

در PowerShell اجرا کن.

```powershell
cd E:\my-projects\acoffee
git status --short
git diff --stat
```

فقط فایل‌های مربوط به تغییر را stage کن. نمونه برای همین راهنما:

```powershell
git add DEPLOY_GUIDE.md
git diff --cached
git commit -m "Update deployment guide for new cPanel host"
git push origin main
```

برای تغییرهای بعد، نام فایل و پیام commit را عوض کن. فایل‌های محیطی حاوی رمز، کلیدها و بکاپ دیتابیس را commit نکن. push به GitHub فعلاً انتشار خودکار روی هاست جدید انجام نمی‌دهد.

## ۲. دریافت کد در SSH یا Terminal سی‌پنل

```bash
cd /home/zpbanyft/repositories/acoffee
git status --short
```

اگر خروجی خالی بود، هر دستور را پس از موفقیت قبلی اجرا کن.

```bash
git fetch origin main
git merge --ff-only origin/main
git rev-parse HEAD
git rev-parse origin/main
git status --short
```

دو شناسه باید یکسان و status خالی باشد. اگر تغییر محلی یا خطای merge وجود دارد، ابتدا آن را بررسی و حفظ کن. از `reset --hard`، `clean` یا `stash pop` برای رفع خودکار مشکل استفاده نکن.

## ۳. فعال‌کردن محیط Node.js

دستور بالای صفحهٔ Node.js App در cPanel مرجع مسیر محیط است. برای ساختار فعلی:

```bash
source /home/zpbanyft/nodevenv/repositories/acoffee/22/bin/activate
cd /home/zpbanyft/repositories/acoffee
node -v
npm -v
```

انتظار داریم Node نسخهٔ `22.18.0` باشد. در صورت تغییر نسخه یا مسیر در پنل، دستور فعال‌سازی را هم اصلاح کن.

## ۴. وابستگی‌ها و Prisma Client

هنگام نصب اولیه یا تغییر وابستگی‌ها، دستورها را جداگانه اجرا کن. پس از هر خطا ادامه نده.

```bash
npm install --include=dev --package-lock=true --no-save --no-audit --no-fund --ignore-scripts
npm rebuild --ignore-scripts=false esbuild sharp @prisma/engines
```

پس از نصب یا تغییر schema، Prisma Client را از مسیر خود پروژه تولید کن.

```bash
node node_modules/prisma/build/index.js generate --config prisma.config.ts --no-hints
git status --short
```

CloudLinux از symlink برای node_modules استفاده می‌کند. روش نصب بالا جلوی اجرای خودکار postinstall پروژه از مسیر اشتباه را می‌گیرد. اگر نصب فایل tracked را تغییر داد، پیش از ادامه اختلاف را بررسی کن.

تولید Client دیتابیس را migrate نمی‌کند. **در انتقال فعلی migrate یا seed اجرا نکن.** تغییرات دیتابیس در انتشارهای بعد نیز نیازمند بررسی و اجرای جداگانه‌اند.

## ۵. build با محدودیت هم‌زمانی

در محیط فعال‌شده اجرا کن.

```bash
bash scripts/build-cpanel.sh
```

این اسکریپت فقط build می‌گیرد. دیتابیس را تغییر نمی‌دهد، برنامه را restart نمی‌کند و شناسهٔ انتشار را نمی‌نویسد.

روش موفق شامل `experimental.cpus: 1`، CPU affinity برابر `0,1` با taskset، تنظیم V8 pool برابر ۲، `RAYON_NUM_THREADS=2` و `UV_THREADPOOL_SIZE=2` است.

Node روی سرور ۸۸ CPU می‌دید. در build ناموفق حدود ۱۴۸ پردازش/ترد مشاهده شد و سقف NPROC حساب ۱۵۰ بود. کاهش workerهای Next.js به‌تنهایی کافی نبود؛ اجرای محدودشده با taskset موفق شد. RAM حساب ۲ گیگابایت است؛ ظرفیت runtime هنوز اندازه‌گیری نشده است.

اگر خطای affinity گرفتی، اجرا کن:

```bash
taskset -pc $$
```

روی میزبان متفاوت CPUهای مجاز را از این خروجی انتخاب و با متغیر `ACOFFEE_BUILD_CPUS` به اسکریپت بده. مقدار `0,1` روی هاست فعلی تأیید شده است. چند build را هم‌زمان اجرا نکن. ساخت در مسیر برنامه انجام می‌شود و پس از راه‌اندازی سایت ممکن است هنگام انتشار اختلال ایجاد کند.

## ۶. ثبت شناسه و restart — پس از آماده‌شدن دیتابیس

اگر build خطا داده، ادامه نده. اگر پس از build کد را تغییر یا pull کرده‌ای، ابتدا دوباره build بگیر. بعد از build موفق با کد تمیز و بدون تغییر هم‌زمان:

```bash
test -s .next/BUILD_ID && git rev-parse HEAD > .next/DEPLOY_COMMIT
cat .next/DEPLOY_COMMIT
```

در صفحهٔ Node.js App سی‌پنل Restart را بزن. رفتار restart روی این میزبان هنوز تأیید نشده؛ نتیجه باید با هدر نسخهٔ در حال اجرا بررسی شود.

## ۷. بررسی نسخهٔ در حال اجرا

پس از آماده‌شدن SSL و تنظیم DNS، در PowerShell:

```powershell
curl.exe -I --max-time 20 https://acoffeeroasters.com/login
```

پاسخ ۲۰۰ و هدر `X-Acoffee-Release` را بررسی کن. هدر باید با `.next/DEPLOY_COMMIT` برابر باشد. HEAD مخزن به‌تنهایی مشخص نمی‌کند چه buildی در حافظهٔ سرور اجرا می‌شود.

قبل از تغییر DNS، پس از دریافت IP وب صحیح و نصب گواهی معتبر دامنه روی هاست جدید، قالب زیر امکان بررسی مستقیم آن میزبان را می‌دهد. `NEW_WEB_IP` باید جایگزین شود.

```powershell
curl.exe -I --max-time 20 --resolve "acoffeeroasters.com:443:NEW_WEB_IP" https://acoffeeroasters.com/login
```

خطای SSL را با غیرفعال‌کردن بررسی گواهی نادیده نگیر. پاسخ ۲۰۰ صفحهٔ ورود سلامت دیتابیس یا پرداخت را ثابت نمی‌کند. ورود، محصولات، حساب و سفارش‌ها نیز باید بررسی شوند. پرداخت واقعی را بعد از تنظیم IP خروجی جدید در زرین‌پال و با هماهنگی آزمایش کن.

اگر هدر نسخه قدیمی بود، restart را موفق فرض نکن. لاگ برنامه و پردازش‌های فعلی همین حساب را بررسی کن؛ PIDهای هاست قبلی قابل استفاده نیستند.

## اسکریپت‌های قدیمی را فعلاً اجرا نکن

موارد زیر هنوز تنظیمات هاست قبلی را دارند:

- `.cpanel.yml`
- `scripts/deploy-cpanel.sh`
- `scripts/restart-cpanel.sh`
- `scripts/deploy-github.sh`
- `.github/workflows/deploy-cpanel.yml`

**Deploy HEAD Commit و workflow قدیمی را اجرا نکن.** مسیر حساب، محیط Node.js، آدرس SSH و IP بررسی HTTPS باید جداگانه اصلاح و تأیید شوند. راه معتبر فعلی مراحل دستی همین راهنما و `scripts/build-cpanel.sh` است.

## موارد باقی‌ماندهٔ انتقال

1. تعیین تکلیف PostgreSQL مقصد، بازیابی بکاپ در دیتابیس خالی و بررسی اطلاعات و migrations.
2. بررسی DATABASE_URL و DIRECT_URL در فایل خصوصی برای مقصد صحیح، با حفظ سایر secretها.
3. بررسی عملی سایت روی میزبان جدید و SSL، سپس انتقال DNS با رعایت بکاپ نهایی.
4. ثبت IP خروجی صحیح نزد زرین‌پال و آزمایش چرخهٔ پرداخت و callback.
5. تنظیم اجرای دوره‌ای بررسی پرداخت‌های معلق؛ Cron Job روی هاست قبلی تنظیم نشده بود.
6. هماهنگ‌کردن اسکریپت‌های انتشار کامل و بررسی restart و هدر نسخه.

Full Backup، بکاپ جداگانهٔ دیتابیس و تنظیمات خصوصی را تا تأیید انتقال در محل امن نگه دار.
