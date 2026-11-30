import { useMemo } from 'react';
import { useArticles } from './content';

// The articles are set in the panel (Articles): an uploaded PDF or a link
// to a page elsewhere. These six, shipped in public/articles/, are what the
// shop opened with, shown only if the list cannot be loaded at all.
const FALLBACK_ARTICLES = [
  {
    file: 'wheel-bearing-failure.pdf',
    title: 'راهنمای تشخیص خرابی بلبرینگ چرخ',
    summary: 'از صدای وزوز در سرعت بالا تا لقی چرخ؛ چطور بفهمیم کدام بلبرینگ خراب است.',
  },
  {
    file: 'timing-belt-interval.pdf',
    title: 'تسمه تایم را کی عوض کنیم؟',
    summary: 'دوره‌ی تعویض، نشانه‌های فرسودگی و انتخاب تسمه‌ی درست برای موتور.',
  },
  {
    file: 'belt-and-tensioner-together.pdf',
    title: 'چرا تسمه و بلبرینگ سفت‌کن را با هم عوض کنیم؟',
    summary: 'یک دستمزد برای دو قطعه، و تسمه‌ای که زودتر از موعد پاره نمی‌شود.',
  },
  {
    file: 'reading-bearing-codes.pdf',
    title: 'شماره فنی بلبرینگ را چطور بخوانیم؟',
    summary: '2RS، ZZ و C3 یعنی چه و اندازه‌ها از کجای شماره خوانده می‌شوند.',
  },
  {
    file: 'ball-vs-roller.pdf',
    title: 'بلبرینگ ساچمه‌ای یا رولبرینگ مخروطی؟',
    summary: 'تفاوت دو نوع اصلی و اینکه هر کدام در کجای خودرو به کار می‌رود.',
  },
  {
    file: 'bearing-installation-mistakes.pdf',
    title: 'اشتباهات رایج در نصب بلبرینگ',
    summary: 'ضربه‌ی چکش، گشتاور مهره و جهت حلقه‌ی ABS؛ چیزهایی که بلبرینگ نو را خراب می‌کند.',
  },
];

const fallback = FALLBACK_ARTICLES.map((article) => ({
  key: article.file,
  kind: 'pdf',
  url: `/articles/${article.file}`,
  title: article.title,
  summary: article.summary,
  show_in_footer: true,
}));

// { key, kind, url, title, summary, show_in_footer }[], in the panel's order.
export function useArticleList() {
  const { items, loading, failed } = useArticles();
  return useMemo(() => {
    if (failed) return fallback;
    if (loading) return [];
    return items.map((article) => ({ ...article, key: article.id }));
  }, [items, loading, failed]);
}
