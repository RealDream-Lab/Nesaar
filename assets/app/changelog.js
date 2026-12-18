/**
 * Changelog data for version update notifications
 * Each version should have a changes array with the list of changes
 */
window.CHANGELOG = {
  "1.6.9": {
    date: "۱۴۰۵/۰۹/۲۷",
    changes: [
      "نمایش فرم فعال‌سازی لایسنس در شروع نصب بدون هشدار راه‌اندازی اولیه.",
      "تعویق درخواست‌های وابسته به لایسنس تا پایان بررسی تنظیمات اولیه.",
    ],
  },
  "1.6.8": {
    date: "۱۴۰۵/۰۹/۲۶",
    changes: [
      "نمایش فرم تمدید لایسنس پس از انقضا یا نامعتبر شدن کد.",
      "حفظ دسترسی به فرم فعال‌سازی بدون نمایش اشتباه آن از داده‌های cache شده.",
    ],
  },
  "1.6.7": {
    date: "۱۴۰۵/۰۹/۲۵",
    changes: [
      "نمایش نام کامل دانشگاه پیام نور در فرم فعال‌سازی و بخش‌های برنامه.",
      "توضیح اینکه رمز مدیریت همان رمزی است که هنگام نصب وارد می‌کنید.",
      "تفکیک روشن‌تر راه دریافت رمز Recipient از رمز مدیریت.",
    ],
  },
  "1.6.6": {
    date: "۱۴۰۵/۰۹/۲۵",
    changes: [
      "جایگزینی بررسی وب‌هوک با لایسنس آفلاین امضاشده برای مرکز انتخاب‌شده.",
      "پشتیبانی از لایسنس دائمی و یک‌ساله با بررسی محلی.",
      "رفع خطای سازگاری PHP در اعتبارسنجی تاریخ لایسنس.",
    ],
  },
  "1.6.5": {
    date: "۱۴۰۴/۱۱/۲۰",
    changes: [
      "گروه‌بندی تاریخ‌های تقویم بر اساس هفتهٔ تقویمی و رفع نمایش نادرست.",
      "گسترش تقویم برای نمایش پنجشنبه و جمعه در صورت وجود آزمون.",
      "بهبود پیام خطا در APIهای گزارش‌گیری و ثبت خطا در لاگ سرور.",
      "سخت‌گیری بیشتر در احراز داخلی برای جلوگیری از سوءاستفاده هدرهای غیرمجاز.",
    ],
  },
  "1.6.0": {
    date: "۱۴۰۴/۱۱/۱۰",
    changes: [
      "افزودن کارت آمار پوش نوتیفیکیشن به داشبورد (دستی، زمان‌بندی شده، خودکار)",
      "نمایش تعداد ارسال، تحویل شده و ناموفق برای هر نوع پوش",
      "نمایش تعداد مشترکین فعال پوش (دانشجو/مراقب)",
      "افزودن آخرین به‌روزرسانی به کارت‌های آمار بازدید و پوش",
      "گروه‌بندی هوشمند ارسال‌های همزمان با batch_id",
    ],
  },
  "1.5.5": {
    date: "۱۴۰۴/۱۰/۱۸",
    changes: [
      "افزودن آیکون به کارت‌های داشبورد برای خوانایی بهتر",
      "انتقال و بهبود کارت آمار بازدیدکنندگان؛ شامل بازدیدکنندگان ناشناس در مجموع",
      "ثبت بازدیدکنندگان ناشناس (قبل از احراز هویت) و بهبود ردیابی مراقبین",
      "بهبود استایل کارت آمار برای کنتراست و خوانایی",
    ],
  },
  "1.5.1": {
    date: "۱۴۰۴/۱۰/۱۶",
    changes: [
      "کاهش رنگ نقطه‌ها در جای‌نماهای حاضر / غایب و حفظ رنگ اسلش برای خوانایی بهتر",
      "رفع مشکل گزارش برچسب پاکت پاسخنامه‌های تستی اسکن شده",
    ],
  },
  "1.5.0": {
    date: "۱۴۰۴/۱۰/۱۴",
    changes: [
      "افزایش قابلیت جستجوی شماره صندلی دانشجویان در جلسات فعال",
      "اضافه شدن امکان تولید گزارش اکسل برچسب دفترچه کلی با گزینه‌های فیلتری",
      "بهبود عملکرد Swal helper برای جلوگیری از recursion",
      "اضافه شدن عملکرد اصلی Swal.fire در helper برای انعطاف‌پذیری بیشتر",
      "بهبود صفحه‌بندی گزارشات (تغییر تعداد ردیف از 15 به 18 در هر صفحه)",
      "اصلاح برچسب‌های شماره صندلی برای وضوح بیشتر",
    ],
  },
  "1.4.7": {
    date: "۱۴۰۴/۱۰/۱۴",
    changes: [
      "دسترسی کاربران گزارش‌گیر به ماژول مراقبین (فقط مشاهده)",
      "اضافه شدن دکمه ماژول مراقبین در پنل گزارش‌گیری",
      "اضافه شدن API جدید privilegedSession برای احراز هویت دوگانه",
      "حذف نمودارها از دفترچه کلی آزمون برای افزایش سرعت تولید",
      "اضافه شدن فوتر صفحه‌بندی به گزارش دفترچه کلی آزمون",
      "اضافه شدن دانلود اکسل برای لیست دانشجویان بدون عکس",
      "تغییر یادآوری عکس از مودال به نوتیفیکیشن پوش (فقط ساعات ۹ صبح و ۹ شب)",
      "رفع مشکل ریدایرکت گزارشگیران به صفحه لاگین در ماژول مراقبین",
      "مخفی کردن دکمه جابجایی مراقبین برای کاربران گزارش‌گیر",
      "بهبود مرتب‌سازی دانشجویان بدون عکس بر اساس سال ورود",
      "حذف نوشته «شماره صندلی» از برچسب صندلی",
    ],
  },
  "1.4.5": {
    date: "۱۴۰۴/۱۰/۱۴",
    changes: [
      "اضافه شدن گزارش دفترچه کلی آزمون‌ها با امکان دسترسی سریع از داشبورد",
      "اضافه شدن گزارش برچسب شماره صندلی‌ها (۸ برچسب در هر صفحه A4)",
      "اضافه شدن قابلیت ارسال پوش نوتیفیکیشن زمان‌بندی‌شده با انتخاب‌گر تاریخ شمسی",
      "پشتیبان‌گیری خودکار ظرفیت مکان‌ها هنگام بارگذاری داده جدید",
      "بهبود گزارش دفترچه: حذف ستون نوع آزمون، راست‌چین نام درس، شماره‌گذاری مجدد در هر جلسه",
      "محاسبه خودکار تعداد برچسب از حداکثر دانشجویان جلسات",
      "اصلاح منطقه زمانی در ارسال پوش زمان‌بندی‌شده (Asia/Tehran)",
      "رفع مشکل نمایش منوی ملزومات در کاربر گزارش‌گیر",
      "بهبود استایل‌های CSS جداول گزارش جلسه",
    ],
  },

  "1.4.1": {
    date: "۱۴۰۴/۱۰/۰۹",
    changes: [
      "اصلاح آمار پاسخنامه‌های تستی: کسر آمار آزمون‌های الکترونیکی",
      "اصلاح جدول خلاصه پاسخنامه‌ها و امضاها: رفع مشکل همپوشانی با محتوا",
      "اضافه شدن صفحه‌بندی به گزارش برچسب مکان‌ها",
      "اصلاح پیام انتقال مکان: نمایش «از X به Y» به جای فقط شماره اصلی",
      "اصلاح مرتب‌سازی فهرست حضور و غیاب: گروه‌بندی بر اساس کلاس",
      "اصلاح شماره‌گذاری ردیف‌ها در گزارش جلسه: ادامه شماره‌گذاری در هر ساختمان",
      "اصلاح فرایند ارسال پوش به مراقبین",
    ],
  },

  "1.3.5": {
    date: "۱۴۰۴/۱۰/۰۵",
    changes: [
      "جداسازی صفحه دانشجویان چندآزمونی در گزارشات (وقتی صرفه‌جویی کاغذ غیرفعال است)",
      "بهبود سیستم ارسال خودکار نوتیفیکیشن - جلوگیری از ارسال تکراری",
      "بهبود تقویم جلسات: نمایش کم‌رنگ آزمون‌های گذشته",
      "اضافه شدن آمار ساختمان‌ها به برچسب پاکت تستی",
      "بهبود تنظیمات گزارش شماره صندلی",
      "اصلاح نمایش نام درس در فهرست حضور و غیاب",
      "اضافه / حذف شدن دروس دانشجویان چند آزمونی به برچسب پاکت سوالات",
    ],
  },

  "1.3.0": {
    date: "۱۴۰۴/۱۰/۰۴",
    changes: [
      "اضافه شدن مودال نمایش تغییرات نسخه در اولین ورود",
      "اضافه شدن راهنمای کوتاه (تولتیپ) برای گزینه‌های تنظیمات",
      "جداسازی صفحه دانشجویان چندآزمونی در گزارشات (وقتی صرفه‌جویی کاغذ غیرفعال است)",
      "بهبود سیستم ارسال خودکار نوتیفیکیشن - جلوگیری از ارسال تکراری",
      "بهبود تقویم جلسات: نمایش کم‌رنگ آزمون‌های گذشته",
      "اضافه شدن آمار ساختمان‌ها به برچسب پاکت تستی",
      "بهبود تنظیمات گزارش شماره صندلی",
      "اصلاح نمایش نام درس در فهرست حضور و غیاب",
      "اضافه / حذف شدن دروس دانشجویان چند آزمونی در برچسب پاکت سوالات",
    ],
  },
  "1.2.5": {
    date: "۱۴۰۴/۱۰/۰۵",
    changes: [
      "بهبود تقویم جلسات: نمایش کم‌رنگ آزمون‌های گذشته",
      "اضافه شدن چک داده قبل از تولید گزارشات PDF",
      "بهبود سیستم ارسال خودکار نوتیفیکیشن‌های یادآوری",
      "اضافه شدن آمار ساختمان‌ها به برچسب پاکت تستی",
      "اصلاح نمایش نام درس در فهرست حضور و غیاب",
    ],
  },
  "1.2.4": {
    date: "۱۴۰۴/۰۹/۲۸",
    changes: [
      "بهبود عملکرد مدیریت چندآزمونی",
      "اضافه شدن گزینه تفکیک حضور و غیاب بر اساس درس",
      "بهبود گزارش منشی جلسه",
    ],
  },
};

/**
 * Show version changelog modal on first login after version update
 * Saves seen version to localStorage to avoid showing again
 * Shows changelog for the last 3 versions with scrollable content
 */
async function showVersionChangelogModal() {
  const currentVersion = window.APP_VERSION;
  if (!currentVersion) return;

  const storageKey = "nesaar_seen_version";
  const seenVersion = localStorage.getItem(storageKey);

  // If user has already seen this version, skip
  if (seenVersion === currentVersion) return;

  // Get last 3 versions from changelog
  const allVersions = Object.keys(window.CHANGELOG || {});
  if (allVersions.length === 0) {
    localStorage.setItem(storageKey, currentVersion);
    return;
  }

  // Sort versions in descending order (newest first)
  const sortedVersions = allVersions.sort((a, b) => {
    const partsA = a.split(".").map(Number);
    const partsB = b.split(".").map(Number);
    for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
      const numA = partsA[i] || 0;
      const numB = partsB[i] || 0;
      if (numA !== numB) return numB - numA;
    }
    return 0;
  });

  // Get last 3 versions
  const recentVersions = sortedVersions.slice(0, 3);

  // Check if there's any changelog to show
  const hasAnyChanges = recentVersions.some((ver) => {
    const changelog = window.CHANGELOG[ver];
    return changelog?.changes?.length > 0;
  });

  if (!hasAnyChanges) {
    localStorage.setItem(storageKey, currentVersion);
    return;
  }

  // Build changelog HTML for all recent versions
  let changesHtml = `
    <div style="text-align:right;direction:rtl;line-height:1.9;font-size:0.9rem;max-height:400px;overflow-y:auto;padding-left:10px;scrollbar-width:none;-ms-overflow-style:none;">
      <style>.changelog-scroll::-webkit-scrollbar{display:none;}</style>
      <div class="changelog-scroll" style="max-height:400px;overflow-y:auto;scrollbar-width:none;-ms-overflow-style:none;">
  `;

  recentVersions.forEach((version, index) => {
    const changelog = window.CHANGELOG[version];
    if (!changelog?.changes?.length) return;

    changesHtml += `
      <div style="font-size:1.1em;margin-bottom:12px;color:#60a5fa;${
        index > 0
          ? "margin-top:20px;padding-top:15px;border-top:1px solid #374151;"
          : ""
      }">
        نسخه <strong>${version}</strong> ${
          changelog.date ? `- ${changelog.date}` : ""
        }
      </div>
      <ul style="margin:0;padding-right:20px;padding-left:0;">
    `;

    changelog.changes.forEach((change) => {
      changesHtml += `<li style="margin-bottom:6px;">${change}</li>`;
    });

    changesHtml += `</ul>`;
  });

  changesHtml += `</div></div>`;

  // Show modal with 30-second countdown before allowing close
  const countdownSeconds = 30;
  let remainingSeconds = countdownSeconds;
  let countdownInterval;

  await Swal.fire({
    title: "✨ به‌روزرسانی جدید",
    html: changesHtml,
    width: 650,
    showCloseButton: false,
    showConfirmButton: false,
    allowOutsideClick: false,
    allowEscapeKey: false,
    customClass: {
      popup: "swal2-rtl swal2-glass",
    },
    didOpen: () => {
      const popup = Swal.getPopup();

      // Create countdown element in top-left corner
      const countdownEl = document.createElement("div");
      countdownEl.className = "version-countdown";
      countdownEl.style.cssText =
        "position:absolute;top:12px;left:12px;font-size:1.2rem;font-weight:bold;color:#94a3b8;font-family:'Vazir', Tahoma, Arial, sans-serif;min-width:2ch;text-align:center;";
      countdownEl.textContent = remainingSeconds;
      popup?.appendChild(countdownEl);

      countdownInterval = setInterval(() => {
        remainingSeconds--;
        countdownEl.textContent = remainingSeconds;

        if (remainingSeconds <= 0) {
          clearInterval(countdownInterval);

          // Remove countdown element
          countdownEl.remove();

          // Add close button dynamically
          const closeBtn = document.createElement("button");
          closeBtn.type = "button";
          closeBtn.className = "swal2-close";
          closeBtn.innerHTML = "×";
          closeBtn.style.cssText =
            "position:absolute;top:8px;left:8px;font-size:2rem;color:#94a3b8;background:none;border:none;cursor:pointer;z-index:10;";
          closeBtn.onclick = () => Swal.close();
          popup?.appendChild(closeBtn);
        }
      }, 1000);
    },
    willClose: () => {
      if (countdownInterval) {
        clearInterval(countdownInterval);
      }
      // Mark version as seen when modal closes
      localStorage.setItem(storageKey, currentVersion);
    },
  });
}
