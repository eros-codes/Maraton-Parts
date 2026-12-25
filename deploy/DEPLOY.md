# استقرار Maraton Parts

همه‌ی کارهای سرور با یک دستور انجام می‌شود: `maraton`. فهرست کامل روی خود سرور: `sudo maraton help`.

| می‌خواهی… | بزن |
|---|---|
| نسخه‌ی جدید را از گیت‌هاب بالا بیاوری | `sudo maraton update` |
| به نسخه‌ی قبلی برگردی | `sudo maraton rollback` |
| ببینی همه‌چیز سالم است | `sudo maraton status` |
| کد ثبت‌نام‌ها را ببینی (فقط در حالت دمو) | `sudo maraton otp` یا زنده: `sudo maraton otp -f` |
| لاگ ببینی | `sudo maraton logs api`، `logs errors`، `logs nginx`، `logs backup` |
| پشتیبان بگیری یا فهرستش را ببینی | `sudo maraton backup`، `sudo maraton backups` |
| یک پشتیبان را برگردانی | `sudo maraton restore <نام فایل>` (با عکس‌ها: `--images`) |
| تنظیمات را عوض کنی | `sudo maraton env edit` یا `sudo maraton env set KEY` |
| داده‌ی دمو را پاک کنی و کالاها بمانند | `sudo maraton clean-demo` |
| فروشگاه را واقعاً باز کنی | `sudo maraton go-live` |
| دامنه را عوض کنی | `sudo maraton domain example.ir` |
| ببینی خود سرور چقدر امن است (SSH، فایروال، سایت‌های دیگر) | `sudo maraton report` |

---

## ۱. سروری که فروشگاه از قبل رویش هست

فقط بار اول:

```bash
cd /srv/maraton-parts
sudo -u maratonparts git pull --ff-only
sudo bash deploy/maraton update
```

از آن به بعد فقط `sudo maraton update`. همین بار اول، کد از کاربر API گرفته می‌شود و مال root می‌شود؛ اگر گیت‌هاب با کلید یا توکن آن کاربر باز می‌شد، اسکریپت می‌گوید که دسترسی را به root بدهی. تنظیمات، دیتابیس، عکس‌ها و گواهی HTTPS همان قبلی‌ها می‌مانند.

`update` به ترتیب این کارها را می‌کند:

1. کد جدید را می‌گیرد و در پوشه‌ی جدا (`releases/<زمان>`) build می‌کند. سایت در این مدت با نسخه‌ی قبلی کار می‌کند؛ اگر build نشود، هیچ چیز عوض نشده.
2. بررسی می‌کند که نسخه‌ی جدید با `backend.env` بالا می‌آید.
3. از دیتابیس پشتیبان می‌گیرد و مایگریشن‌ها را اجرا می‌کند.
4. نسخه را عوض می‌کند و منتظر جواب API می‌ماند. اگر جواب ندهد، **خودش به نسخه‌ی قبلی برمی‌گردد** و خطا را نشان می‌دهد.
5. اگر تنظیمات nginx عوض شده باشد، آن را هم به‌روز می‌کند.

سه نسخه‌ی آخر روی سرور می‌مانند. `rollback` فقط کد را برمی‌گرداند، نه دیتابیس را.

---

## ۲. سرور نو

اوبونتو ۲۲.۰۴ یا ۲۴.۰۴ با حدود ۲ گیگ رم. اول در DNS دو رکورد `A` به IP سرور بساز: `example.ir` و `admin.example.ir` (و اگر خواستی `www`). بعد:

```bash
sudo git clone <آدرس مخزن> /srv/maraton-parts
sudo bash /srv/maraton-parts/deploy/maraton install --domain example.ir --email you@example.ir
```

بسته‌ها، دیتابیس، رمزها، فایروال، fail2ban، به‌روزرسانی امنیتی خودکار، گواهی HTTPS، سرویس‌ها، پشتیبان شبانه، کالاهای اولیه و حساب مدیر را خودش می‌سازد. با `--empty` بدون کالا شروع می‌کند.

فروشگاه در **حالت آزمایشی** بالا می‌آید: درگاه تست زرین‌پال، و کد پیامکی در لاگ (`sudo maraton otp`). برای فروش واقعی `go-live` را بزن.

> اگر سرور به npm یا NodeSource دسترسی نداشت، از mirror میزبانت استفاده کن.

---

## ۳. باز کردن فروشگاه

```bash
sudo maraton go-live
```

1. شناسه‌ی پذیرنده‌ی زرین‌پال و کلید و قالب sms.ir را می‌پرسد (اگر در تنظیمات نباشند).
2. همان `clean-demo` را اجرا می‌کند.
3. پرداخت واقعی را روشن و `DEMO_MODE` را حذف می‌کند. اگر API با تنظیمات جدید بالا نیاید، تنظیمات قبلی را برمی‌گرداند.
4. گزارش آمادگی را نشان می‌دهد (`sudo maraton check`). تا وقتی `[FAIL]` هست، سفارش واقعی نگیر.

بعد، اولین ورود هر مدیر یک کد QR نشان می‌دهد؛ با Google Authenticator اسکنش کن. اگر گوشی تنها مدیر گم شد: `sudo maraton admin reset-2fa 09xxxxxxxxx`.

در آخر یک خرید واقعی با مبلغ کم انجام بده و از پنل لغوش کن. فقط این کار ثابت می‌کند که درگاه، پیامک و برگشت پول کار می‌کنند.

### `clean-demo` چه چیزی را پاک می‌کند

| پاک می‌شود | می‌ماند |
|---|---|
| مشتری‌ها، سفارش‌ها، کیف پول‌ها، نظرها، تیکت‌ها و مرجوعی‌های ساختگی | همه‌ی کالاها، چه اولیه و چه آن‌هایی که کارفرما اضافه یا ویرایش کرده |
| پنج کد تخفیف دمو | دسته‌ها، برندها، عکس‌ها، بنرها، مقاله‌ها، ارسال و سئو |
| حساب‌های دمو، از جمله مدیر `09120000001` | مدیرهای واقعی (اگر نباشد، اول می‌سازد) |

- قبل از پاک کردن، پشتیبان کامل می‌گیرد و تأیید می‌خواهد.
- حساب‌هایی که دمو نساخته را نشان می‌دهد و می‌پرسد که آن‌ها هم پاک شوند یا نه.
- تا وقتی درگاه روی تست است، کیف پول همه خالی می‌شود، چون آن پول واقعی نبوده.
- **موجودی انبار ۷۰ کالای اولیه ساختگی است.** قبل از فروش در پنل درستش کن، یا با `--zero-stock` همه را صفر کن.
- بازنشانی شبانه را هم برای همیشه خاموش می‌کند. فقط همین یک کار: `sudo maraton keep-data`.

### تنظیمات دیگری که بهتر است پر شوند

با `sudo maraton env edit`؛ توضیح هر کدام در `deploy/env/backend.env.example` است:

- مشخصات فروشگاه (`SHOP_*`) و اینماد (`ENAMAD_ID`، `ENAMAD_CODE`)
- قالب پیامک سفارش‌ها (`SMSIR_ORDER_*_TEMPLATE_ID`) و «موجود شد خبرم کن» (`SMSIR_RESTOCK_TEMPLATE_ID`، با پارامتر `PRODUCT`)
- هشدار امنیتی: پیامک (`SECURITY_ALERT_MOBILES` و `SMSIR_SECURITY_ALERT_TEMPLATE_ID`، با پارامتر `EVENT`) یا بات بله (`ALERT_BOT_TOKEN`، `ALERT_BOT_CHAT_ID`)
- گزارش خطا (`SENTRY_DSN`)

مقداری که فاصله یا علامت خاص دارد باید داخل `'...'` باشد. `env set` خودش این کار را می‌کند. تنظیم خراب اعمال نمی‌شود: قبلی برمی‌گردد و سایت پایین نمی‌آید.

---

## ۴. دامنه

رکوردهای DNS را بساز و بعد:

```bash
sudo maraton domain example.ir
```

گواهی می‌گیرد، تنظیمات و nginx را عوض می‌کند و آدرس عکس‌ها و فایل‌های داخل دیتابیس را هم به دامنه‌ی جدید می‌برد. پنل همیشه `admin.<دامنه>` است.

---

## ۵. پشتیبان‌گیری

هر شب ساعت ۳:۳۰ به وقت تهران، و قبل از هر `update`، `clean-demo`، `restore` و `domain`. هر نسخه همان لحظه در یک دیتابیس موقت بازگردانی می‌شود تا معلوم شود سالم است. از هر نوع ۱۴ نسخه‌ی آخر می‌ماند.

```bash
sudo maraton backups
sudo maraton restore daily-db-20261213-033000.sql.gz             # فقط دیتابیس
sudo maraton restore daily-db-20261213-033000.sql.gz --images    # عکس‌های همان لحظه هم
sudo maraton restore daily-db-20261213-033000.sql.gz --check     # فقط امتحان؛ به سایت دست نمی‌زند
```

قبل از بازگردانی، از وضعیت فعلی یک نسخه‌ی `pre-restore` گرفته می‌شود.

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

### اگر کل سرور از بین رفت

روی سرور نو `install` را بزن (بخش ۲)، `rclone.conf` را با همان رمزها بساز، آخرین دو فایل `daily-db` و `daily-uploads` را بیاور و `restore` کن:

```bash
sudo rclone --config /etc/maraton-parts/rclone.conf copy maraton-parts-crypt:nightly/<نام فایل> /var/backups/maraton-parts/
sudo maraton restore <daily-db-...> --images
```

---

## ۶. کجا چه چیزی هست

| مسیر | چه چیزی |
|---|---|
| `/srv/maraton-parts` | کد (git) |
| `/srv/maraton-parts/releases/`، `current` | نسخه‌های build‌شده، و پیوند به نسخه‌ی در حال اجرا |
| `/etc/maraton-parts/backend.env` | تنظیمات و رمزها |
| `/etc/maraton-parts/backup.env` | تنظیمات پشتیبان‌گیری |
| `/var/lib/maraton-parts/uploads` | عکس‌ها و فایل‌ها |
| `/var/backups/maraton-parts` | پشتیبان‌ها |

## ۷. امنیت سرور

آنچه خود اسکریپت انجام می‌دهد:

- کد و اسکریپت‌ها فقط با root عوض می‌شوند. API فقط می‌تواند در پوشه‌ی آپلودها بنویسد و بقیه‌ی سرور، از جمله پروژه‌های دیگرِ داخل `/srv`، را نمی‌بیند.
- build با کاربر جدای `maratonbuild` انجام می‌شود که به رمزها دسترسی ندارد.
- nginx تعداد درخواست هر IP را محدود می‌کند، فقط TLS 1.2 و 1.3 را می‌پذیرد و متن جستجوها را در لاگ نمی‌نویسد.
- `sudo maraton check` همه‌ی این‌ها را بررسی می‌کند.

> اگر روزی CDN (مثل ابر آروان) جلوی سایت گذاشتی، اول تنظیم IP واقعی را در nginx اضافه کن؛ وگرنه همه‌ی مشتری‌ها یک IP دیده می‌شوند و با هم محدود می‌شوند.

### ورود SSH فقط با کلید

این یکی را خودت انجام بده، چون اشتباه در آن تو را پشت در می‌گذارد. **پنجره‌ی SSH فعلی را تا آخر کار نبند.**

۱. روی کامپیوتر خودت (PowerShell). اگر کلید نداری اول آن را بساز:

```powershell
ssh-keygen -t ed25519
type $env:USERPROFILE\.ssh\id_ed25519.pub | ssh <کاربر>@<سرور> "mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys"
```

۲. یک پنجره‌ی **جدید** باز کن و مطمئن شو که بدون پرسیدن رمزِ سرور وارد می‌شوی:

```powershell
ssh -o PasswordAuthentication=no <کاربر>@<سرور>
```

۳. فقط اگر مرحله‌ی ۲ کار کرد، روی سرور:

```bash
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' | sudo tee /etc/ssh/sshd_config.d/00-keys-only.conf
sudo sshd -t && sudo systemctl reload ssh
```

۴. دوباره از یک پنجره‌ی جدید وارد شو. اگر نشد، در پنجره‌ی باز قبلی: `sudo rm /etc/ssh/sshd_config.d/00-keys-only.conf && sudo systemctl reload ssh`

## ۸. دموی عمومی

اگر روزی این پروژه فقط به‌عنوان دمو بالا باشد (حساب‌های `09120000001` تا `09120000004` با رمز `Passw0rd1`)، `reset-demo.sh` همه‌چیز را پاک می‌کند و داده‌ی ساختگی می‌ریزد. فقط با `DEMO_MODE=true` و بدون فایل `/etc/maraton-parts/keep-data` اجرا می‌شود. **هیچ‌وقت آن را روی سروری که کارفرما با آن کار می‌کند فعال نکن.**
