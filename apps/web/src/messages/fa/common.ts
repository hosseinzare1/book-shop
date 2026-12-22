export const common = {
  appName: 'بوک‌شاپ',
  adminPanel: 'پنل مدیریت',
  actions: {
    cancel: 'انصراف',
    confirm: 'تأیید',
    save: 'ذخیره',
    retry: 'تلاش دوباره',
    logout: 'خروج',
    openMenu: 'باز کردن منو',
    backToHome: 'بازگشت به صفحهٔ اصلی',
    login: 'ورود',
  },
  table: {
    loading: 'در حال بارگذاری…',
    empty: 'موردی پیدا نشد.',
    actions: 'عملیات',
    previous: 'قبلی',
    next: 'بعدی',
    /** Example: صفحهٔ ۱ از ۳ (۵۲ مورد) */
    pageOf: (page: string, pages: string, total: string) => `صفحهٔ ${page} از ${pages} (${total} مورد)`,
    sortBy: (column: string) => `مرتب‌سازی بر اساس ${column}`,
  },
  filters: { all: 'همه' },
  currency: 'تومان',
  noValue: '—',
  home: {
    title: 'فروشگاه کتاب بوک‌شاپ',
    description: 'فروشگاه به‌زودی باز می‌شود.',
    goToAdmin: 'رفتن به پنل مدیریت',
  },
  forbidden: {
    title: 'به این بخش دسترسی ندارید',
    description: 'این بخش فقط برای مدیران فروشگاه است.',
  },
  unavailable: {
    title: 'سرویس موقتاً در دسترس نیست',
    description: 'چند لحظهٔ دیگر دوباره تلاش کنید.',
  },
  notFound: { title: 'صفحه پیدا نشد', description: 'نشانی را بررسی کنید.' },
  nav: {
    books: 'کتاب‌ها',
    orders: 'سفارش‌ها',
    users: 'کاربران',
    notifications: 'اعلان‌ها',
    payments: 'پرداخت‌ها',
  },
  placeholder: 'این بخش هنوز ساخته نشده است.',
};
