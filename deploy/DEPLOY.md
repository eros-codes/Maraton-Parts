# استقرار Maraton Parts روی سرور

این راهنما یک **دموی عمومی برای پورتفولیو** را روی یک سرور ابری اوبونتو (۲۲.۰۴ یا ۲۴.۰۴) بالا می‌آورد:

| آدرس | چه چیزی |
|---|---|
| `https://shop.aboutarvin.ir` | فروشگاه |
| `https://admin.shop.aboutarvin.ir` | پنل مدیریت |

هر کدام `/api` را روی همان میزبان به بک‌اند پراکسی می‌کنند — همان کاری که Vite در توسعه می‌کند. پس کوکی‌ها first-party می‌مانند و کوکی فروشگاه و پنل از هم جدا هستند.

همه‌ی این پیکربندی قبل از نوشتن این راهنما پشت یک nginx واقعی با HTTPS و `NODE_ENV=production` تست شده است.

---

## ۰. پیش از شروع

- **سرور ابری (VPS)، نه هاست اشتراکی.** NestJS یک پروسه‌ی دائمی است و MySQL هم کنارش لازم است. برای دمو حدود **۲ گیگ رم** کافی است.
- در DNS دامنه‌ی `aboutarvin.ir` دو رکورد `A` بساز که به IP سرور اشاره کنند:
  - `shop` → IP سرور
  - `admin.shop` → IP سرور

> **یک نکته‌ی عملی:** اگر سرور به مخازن خارجی (npm، NodeSource) دسترسی محدود داشت، از mirror داخلی که میزبانت ارائه می‌دهد استفاده کن.

---

## ۱. نصب بسته‌ها

```bash
sudo apt update
sudo apt install -y nginx mysql-server git curl certbot python3-certbot-nginx

# Node.js 22
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
sudo apt install -y nodejs
node -v   # باید v22.x باشد
```

---

## ۲. کاربر و پوشه‌ها

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin maratonparts

# کد: سه پوشه‌ی backend، front، admin و همین پوشه‌ی deploy
sudo mkdir -p /srv/maraton-parts
# ... کد را اینجا بگذار (git clone یا آپلود) ...
sudo chown -R maratonparts:maratonparts /srv/maraton-parts
# اسکریپت‌ها همیشه با `bash` اجرا می‌شوند، پس اجرایی‌بودنشان (chmod +x) مهم نیست.

# تصاویر آپلودشده، بیرون از پوشه‌ی کد تا استقرار بعدی دستشان نزند.
# هر دو سطح باید مال maratonparts باشند - `install -d` فقط پوشه‌ی آخر را
# به کاربر می‌دهد.
sudo install -d -o maratonparts -g maratonparts /var/lib/maraton-parts
sudo install -d -o maratonparts -g maratonparts /var/lib/maraton-parts/uploads

sudo install -d /etc/maraton-parts
```

---

## ۳. دیتابیس

```bash
sudo mysql
```

```sql
CREATE DATABASE maraton_parts CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'maraton_parts'@'localhost' IDENTIFIED BY 'یک-رمز-قوی';
-- فقط همین یک دیتابیس، و فقط کارهایی که برنامه و مایگریشن‌ها لازم دارند
-- (نه GRANT، نه FILE، نه دسترسی به دیتابیس‌های دیگر):
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES,
      CREATE TEMPORARY TABLES, LOCK TABLES, TRIGGER, SHOW VIEW, EVENT
  ON maraton_parts.* TO 'maraton_parts'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

رمز دیتابیس حداقل ۱۲ کاراکتر باشد (برنامه در production کوتاه‌ترش را قبول نمی‌کند). با این بساز:

```bash
openssl rand -base64 24
```

MySQL باید فقط روی خود سرور گوش بدهد. در `/etc/mysql/mysql.conf.d/mysqld.cnf` این خط باشد و بعد `sudo systemctl restart mysql`:

```
bind-address = 127.0.0.1
```

فایروال هم فقط SSH و nginx را باز بگذارد:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

API در production خودش فقط روی `127.0.0.1:3000` گوش می‌دهد و درخواست HTTP ساده (بدون HTTPS) را با 403 رد می‌کند؛ `launch-check.sh` همهٔ این‌ها را چک می‌کند.

---

## ۴. فایل env

```bash
sudo cp /srv/maraton-parts/deploy/env/backend.env.example /etc/maraton-parts/backend.env
sudo nano /etc/maraton-parts/backend.env
```

هر `CHANGE_ME` را پر کن:

- `DB_PASSWORD` همان رمزی که در قدم ۳ گذاشتی
- `JWT_SECRET_KEY` و `OTP_HASH_SECRET` — هر کدام را جدا بساز:
  ```bash
  openssl rand -hex 32
  ```

بعد دسترسی را ببند — این فایل رمزها را دارد:

```bash
sudo chown root:maratonparts /etc/maraton-parts/backend.env
sudo chmod 640 /etc/maraton-parts/backend.env
```

تنظیمات پشتیبان‌گیری فایل جدای خودش را دارد (فعلاً با همان پیش‌فرض‌ها؛ در قدم ۹ کاملش می‌کنیم):

```bash
sudo cp /srv/maraton-parts/deploy/env/backup.env.example /etc/maraton-parts/backup.env
sudo chown root:root /etc/maraton-parts/backup.env
sudo chmod 600 /etc/maraton-parts/backup.env
```

---

## ۵. سرویس‌ها

```bash
sudo cp /srv/maraton-parts/deploy/systemd/*.service /srv/maraton-parts/deploy/systemd/*.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable maraton-parts-api
sudo systemctl enable --now maraton-parts-demo-reset.timer
sudo systemctl enable --now maraton-parts-backup.timer
```

---

## ۶. اولین استقرار و داده‌ی دمو

```bash
sudo bash /srv/maraton-parts/deploy/scripts/deploy.sh
```

این اسکریپت بک‌اند و هر دو فرانت را build می‌کند، مایگریشن‌ها را اجرا می‌کند و سرویس را بالا می‌آورد. در production اسکیما هرگز خودکار عوض نمی‌شود، پس این تنها راه به‌روز شدن دیتابیس است.

بعد یک بار داده‌ی دمو را بریز (همان اسکریپتی که هر شب اجرا می‌شود):

```bash
sudo bash /srv/maraton-parts/deploy/scripts/reset-demo.sh
```

---

## ۷. nginx

```bash
sudo cp /srv/maraton-parts/deploy/nginx/maraton-parts-common.conf  /etc/nginx/snippets/
sudo cp /srv/maraton-parts/deploy/nginx/maraton-parts-headers.conf /etc/nginx/snippets/
sudo cp /srv/maraton-parts/deploy/nginx/maraton-parts.conf /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/maraton-parts.conf /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

---

## ۸. HTTPS

**این قدم اختیاری نیست.** در production کوکی رفرش `Secure` است و مرورگر روی HTTP اصلاً ذخیره‌اش نمی‌کند — همه بعد از ۱۵ دقیقه بی‌صدا از حساب خارج می‌شوند.

```bash
sudo certbot --nginx -d shop.aboutarvin.ir -d admin.shop.aboutarvin.ir
```

certbot listener‌های HTTPS و ریدایرکت را خودش به فایل nginx اضافه می‌کند، و تمدید خودکار را هم راه می‌اندازد. یک بار امتحانش کن:

```bash
sudo certbot renew --dry-run
```

---

## ۹. پشتیبان‌گیری

سفارش‌ها، مشتری‌ها و **موجودی کیف پول‌ها** فقط در همین دیتابیس‌اند. اگر دیسک خراب شود، یک مایگریشن اشتباه اجرا شود یا کسی چیزی را پاک کند، بدون نسخه‌ی پشتیبان راهی برای برگرداندن نیست.

### چه کار می‌کند

`maraton-parts-backup.timer` هر شب ساعت **۳:۳۰ به وقت تهران** (نیم ساعت قبل از بازنشانی دمو) `deploy/scripts/backup.sh` را اجرا می‌کند:

1. از دیتابیس یک dump فشرده می‌گیرد، بدون اینکه فروشگاه قفل شود.
2. **مطمئن می‌شود dump سالم است.** بررسی می‌کند فایل کامل نوشته شده باشد، بعد آن را در یک دیتابیس موقت بازگردانی می‌کند، جدول‌ها و ردیف‌ها را می‌شمارد و دیتابیس موقت را پاک می‌کند. به نسخه‌ای که هیچ‌وقت بازگردانی نشده نمی‌شود اعتماد کرد.
3. از تصاویر آپلودشده هم یک آرشیو می‌سازد.
4. یک نسخه را **بیرون از سرور** می‌فرستد. پشتیبانی که روی همان دیسک باشد، با خود دیسک از بین می‌رود.
5. فقط ۱۴ نسخه‌ی آخر را روی سرور نگه می‌دارد و بقیه را پاک می‌کند.

علاوه بر این، `deploy.sh` هم **قبل از هر مایگریشن** یک نسخه با برچسب `pre-deploy` می‌گیرد. اگر این پشتیبان‌گیری شکست بخورد، استقرار ادامه پیدا نمی‌کند (`SKIP_BACKUP=1` این را دور می‌زند).

### کپی بیرون از سرور (rclone)

این کپی اطلاعات همه‌ی مشتری‌ها را دارد، پس قبل از خروج از سرور رمز می‌شود. برای این کار از یک remote از نوع `crypt` در rclone استفاده می‌کنیم:

```bash
sudo apt install -y rclone
sudo rclone config --config /etc/maraton-parts/rclone.conf
```

در منوی rclone:

1. یک remote برای فضای ذخیره‌ات بساز: فضای ابری S3 (مثلاً Object Storage ابر آروان)، هر S3 دیگر، یا SFTP به یک سیستم دیگر. اسمش را مثلاً `store` بگذار.
2. یک remote دوم از نوع **`crypt`** بساز به اسم `maraton-parts-crypt` و آن را روی پوشه‌ای از اولی بگذار، مثلاً `store:my-bucket/maraton-parts`. بگذار rclone دو رمزش را خودش بسازد.
3. **این دو رمز را همین الان بیرون از سرور ذخیره کن** (در password manager یا هر جای امن). فایل `rclone.conf` روی همین سرور است؛ اگر سرور از بین برود و رمزها جای دیگری نباشند، کپی‌های بیرون از سرور هم دیگر خوانده نمی‌شوند.

```bash
sudo chmod 600 /etc/maraton-parts/rclone.conf
sudo nano /etc/maraton-parts/backup.env     # BACKUP_RCLONE_REMOTE=maraton-parts-crypt:nightly
```

### خبردار شدن از شکست

پشتیبانی که بی‌صدا از کار افتاده باشد، معمولاً روزی کشف می‌شود که به آن نیاز داری. در [healthchecks.io](https://healthchecks.io) (یا Uptime Kuma از نوع push) یک check روزانه بساز و آدرسش را در `BACKUP_HEALTHCHECK_URL` بگذار. اسکریپت بعد از هر پشتیبان موفق آن آدرس را صدا می‌زند و بعد از هر شکست `<آدرس>/fail` را. اگر یک روز هیچ خبری نرسد، همان سرویس به تو اطلاع می‌دهد.

### اولین اجرا

```bash
sudo systemctl start maraton-parts-backup
journalctl -u maraton-parts-backup -n 30            # باید با «Backup complete.» تمام شود
ls -lh /var/backups/maraton-parts/
sudo rclone --config /etc/maraton-parts/rclone.conf ls maraton-parts-crypt:nightly
systemctl list-timers 'maraton-parts-*'             # زمان اجرای بعدی
```

### بازگردانی

**فقط امتحان** (به دیتابیس اصلی دست نمی‌زند):

```bash
sudo bash /srv/maraton-parts/deploy/scripts/restore.sh --check /var/backups/maraton-parts/daily-db-20261011-033000.sql.gz
```

**بازگردانی واقعی:** کل دیتابیس (و با `--uploads` تصاویر هم) با نسخه‌ی پشتیبان جایگزین می‌شود. اسکریپت قبل از شروع اسم دیتابیس را از تو می‌پرسد:

```bash
sudo bash /srv/maraton-parts/deploy/scripts/restore.sh \
  /var/backups/maraton-parts/daily-db-20261011-033000.sql.gz \
  --uploads /var/backups/maraton-parts/daily-uploads-20261011-033000.tar.gz
```

قبل از جایگزینی، از وضعیت فعلی یک نسخه با برچسب `pre-restore` گرفته می‌شود. پس اگر فایل اشتباهی را بازگردانی کردی، می‌توانی برگردی. اگر نسخه‌ی پشتیبان از قبل از یک مایگریشن باشد، بعد از بازگردانی مایگریشن‌ها اجرا می‌شوند تا دیتابیس با کد فعلی جور شود. تصاویر قبلی هم کنار گذاشته می‌شوند (`uploads.before-restore-…`) و پاک نمی‌شوند.

برای برداشتن یک نسخه از کپی بیرون از سرور:

```bash
sudo rclone --config /etc/maraton-parts/rclone.conf copy maraton-parts-crypt:nightly/daily-db-20261011-033000.sql.gz /var/backups/maraton-parts/
```

**اگر کل سرور از بین رفت:** روی سرور جدید قدم‌های ۱ تا ۵ را انجام بده. `rclone.conf` را با همان رمزهایی که بیرون از سرور ذخیره کرده بودی دوباره بساز، آخرین dump و آرشیو تصاویر را با دستور بالا بیاور، و `restore.sh` را با `--uploads` اجرا کن. بعد قدم‌های ۷ و ۸ را انجام بده.

**ماهی یک بار** یک نسخه را از کپی بیرون از سرور دانلود کن و با `--check` امتحانش کن. پشتیبان‌گیری شبانه خودش هر نسخه را امتحان می‌کند، ولی فقط این کار ثابت می‌کند که کپی بیرون از سرور و رمزهایش هم واقعاً کار می‌کنند.

---

## ۱۰. بررسی نهایی

- [ ] `https://shop.aboutarvin.ir` باز می‌شود و کالاها و تصاویر دیده می‌شوند
- [ ] ورود با حساب مشتری کار می‌کند
- [ ] `https://admin.shop.aboutarvin.ir` باز می‌شود و ورود ادمین کار می‌کند
- [ ] `curl -s https://shop.aboutarvin.ir/api/health` جواب می‌دهد
- [ ] `journalctl -u maraton-parts-backup -n 5` با «Backup complete.» تمام می‌شود

---

## ۱۱. صفحه‌ی پروژه در پورتفولیو

پیامک در دمو تنظیم نشده، پس کد تأیید به جای پیامک در لاگ سرور چاپ می‌شود (فقط با `DEMO_MODE=true`؛ روی فروشگاه واقعی هرگز). برای دیدنش:

```bash
journalctl -u maraton-parts-api -f | grep --line-buffered -E '\[OTP|\[SMS'
```

بازدیدکننده‌ها به لاگ دسترسی ندارند، پس برای آن‌ها این حساب‌ها را روی صفحه‌ی پروژه بنویس:

| نقش | موبایل | رمز |
|---|---|---|
| مشتری | `09120000002` | `Passw0rd1` |
| مدیر | `09120000001` | `Passw0rd1` |

و بنویس که داده‌ها **هر شب ساعت ۴ صبح** به حالت اول برمی‌گردند — هر چه بازدیدکننده‌ها پاک یا اضافه کنند.

پرداخت آنلاین به sandbox زرین‌پال وصل است و پول واقعی جابه‌جا نمی‌شود.

---

## به‌روزرسانی بعدی

```bash
sudo bash /srv/maraton-parts/deploy/scripts/deploy.sh
```

قبل از مایگریشن‌ها یک پشتیبان `pre-deploy` گرفته می‌شود (قدم ۹).

## لاگ‌ها

```bash
journalctl -u maraton-parts-api -f                  # بک‌اند
journalctl -u maraton-parts-demo-reset -n 50        # آخرین بازنشانی
journalctl -u maraton-parts-backup -n 50            # آخرین پشتیبان‌گیری
sudo tail -f /var/log/nginx/error.log          # nginx
```

---

## روزی که مشتری واقعی پیدا شد

در `/etc/maraton-parts/backend.env`:

1. خط `DEMO_MODE=true` را **حذف کن.** بدون آن، بک‌اند با sandbox بالا نمی‌آید و اسکریپت بازنشانی هم از کار می‌افتد — این دو محافظ عمدی‌اند.
2. `ZARINPAL_MODE=production` و `ZARINPAL_MERCHANT_ID` واقعی.
3. `SMSIR_API_KEY` و `SMSIR_OTP_TEMPLATE_ID` از پنل sms.ir، و ترجیحاً `SMSIR_ACCOUNT_EXISTS_TEMPLATE_ID`. برای «موجود شد خبرم کن» هم یک قالب با پارامتر `PRODUCT` بساز (مثلاً «#PRODUCT# در ماراتون پارتز موجود شد.») و شناسه‌اش را در `SMSIR_RESTOCK_TEMPLATE_ID` بگذار. ورود با کد پیامکی از همان `SMSIR_OTP_TEMPLATE_ID` استفاده می‌کند.
   `FRONTEND_URL` باید آدرس واقعی فروشگاه باشد؛ نقشه‌ی سایت (`/sitemap.xml`) لینک‌هایش را از آن می‌سازد. بعد از راه‌اندازی، آن را در Google Search Console ثبت کن.
4. مشخصات کسب‌وکار (`SHOP_*`) و اینماد (`ENAMAD_ID`، `ENAMAD_CODE`) برای صفحه‌های تماس و قوانین.
5. `SENTRY_DSN`، تا خطاهای سرور فقط در لاگ گم نشوند.
6. هشدار امنیتی (یکی از دو راه، یا هر دو):
   - پیامک: یک قالب در پنل sms.ir با یک پارامتر `EVENT` (مثلاً «هشدار امنیتی ماراتون پارتز: #EVENT#»)، شناسه‌اش در `SMSIR_SECURITY_ALERT_TEMPLATE_ID` و شماره‌ی خودت در `SECURITY_ALERT_MOBILES`.
   - بات بله: در بله به `@botfather` پیام بده و یک بات بساز. توکنش را در `ALERT_BOT_TOKEN` بگذار، به بات خودت یک پیام بده، و شناسه‌ی چتت را در `ALERT_BOT_CHAT_ID` بگذار. برای تلگرام (فقط روی سرور خارج از ایران) `ALERT_BOT_API=https://api.telegram.org` را هم اضافه کن.

   وقتی حساب یک مدیر با رمز اشتباه قفل شود، نشست یک مدیر دزدیده شده به نظر برسد، کسی مدیر شود، یا ورود دومرحله‌ای خاموش یا ریست شود، هشدار فوراً می‌رسد.

**ورود دومرحله‌ای مدیرها** بدون `DEMO_MODE` خودبه‌خود اجباری است. اولین ورود هر مدیر بعد از این تغییر، قبل از باز شدن پنل یک کد QR نشان می‌دهد. آن را با Google Authenticator یا Microsoft Authenticator اسکن کن و کد ۶ رقمی را وارد کن. از آن به بعد، بعد از رمز عبور همین کد پرسیده می‌شود. اگر گوشی یک مدیر گم شد، مدیر دیگری از صفحه‌ی «کاربران» ورودش را ریست می‌کند. اگر تنها مدیر هستی، روی سرور بزن:

```bash
sudo -u maratonparts bash -c 'cd /srv/maraton-parts/backend && set -a && . /etc/maraton-parts/backend.env && set +a && npm run admin:reset-2fa -- 09xxxxxxxxx'
```

کلید برنامه‌ی احراز هویت رمزنگاری‌شده در دیتابیس ذخیره می‌شود و رمز آن از `OTP_HASH_SECRET` گرفته می‌شود. اگر این مقدار را عوض کنی، مدیرها در ورود بعدی دوباره QR را اسکن می‌کنند.

و روی سرور:

```bash
sudo systemctl disable --now maraton-parts-demo-reset.timer
```

### دیتابیس تمیز با کالاهای فروشگاه

دیتابیس دمو پر از سفارش، مشتری و نظر ساختگی است. سایت واقعی از یک دیتابیس خالی شروع می‌کند: فقط حساب مدیر و کالاهای فروشگاه (همان ۷۰ کالا، دسته‌بندی‌ها، برندها و روش‌های ارسال). سرویس را متوقف کن، دیتابیس را از نو بساز و بعد:

```bash
sudo systemctl stop maraton-parts-api
sudo mysql -e "DROP DATABASE maraton_parts; CREATE DATABASE maraton_parts CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
sudo -u maratonparts bash -c 'cd /srv/maraton-parts/backend && set -a && . /etc/maraton-parts/backend.env && set +a \
  && npm run migration:run \
  && ALLOW_PRODUCTION_SEED=true ADMIN_MOBILE=09xxxxxxxxx ADMIN_PASSWORD="یک-رمز-قوی" ADMIN_DISPLAY_NAME="مدیر فروشگاه" npm run seed:admin \
  && npm run seed:catalog'
sudo systemctl start maraton-parts-api
```

`seed:catalog` (بدون `--fresh`) فقط روی فروشگاهی کار می‌کند که هنوز هیچ کالا، دسته‌بندی یا سفارشی ندارد و چیزی پاک نمی‌کند؛ اگر اشتباهی دوباره اجرا شود، بدون تغییر دادن چیزی خطا می‌دهد. `seed:mock` و `--fresh` روی production اصلاً اجرا نمی‌شوند. عکس‌های کالاهای دمو هم در `/var/lib/maraton-parts/products` می‌مانند و دیگر به کار نمی‌آیند؛ می‌توانی پیش از `seed:catalog` آن پوشه را خالی کنی.

بعد دامنه‌ی خود فروشگاه را بخر، آدرس‌ها را در nginx و env عوض کن، و پشتیبان‌گیری بیرون از سرور را (قدم ۹) راه بینداز.

در آخر این را اجرا کن. همه‌ی موارد بالا را یکی‌یکی بررسی می‌کند: تنظیمات، پشتیبان‌ها و تازگی‌شان، حساب‌های دمو و HTTPS. تا وقتی خطی با `[FAIL]` در خروجی هست، سفارش واقعی نگیر:

```bash
sudo bash /srv/maraton-parts/deploy/scripts/launch-check.sh
```

یک خرید واقعی با مبلغ کم هم انجام بده و بعد از پنل لغوش کن. فقط این کار ثابت می‌کند که درگاه واقعی، پیامک و بازگشت پول به کیف پول از اول تا آخر کار می‌کنند.
