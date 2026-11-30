import { ExternalLink, FileText, Link2 } from 'lucide-react';

// One article: its PDF, or the page it links to, opens in a new tab.
// Used by the home page's shelf and the product page's related reading.
export default function ArticleCard({ article }) {
  const isLink = article.kind === 'link';
  return (
    <a className="article-card" href={article.url} target="_blank" rel="noopener noreferrer">
      <span className="article-card-cover" aria-hidden="true">
        {isLink ? <Link2 size={34} strokeWidth={1.6} /> : <FileText size={34} strokeWidth={1.6} />}
        <span className="article-card-type">{isLink ? 'لینک' : 'PDF'}</span>
      </span>
      <span className="article-card-title">{article.title}</span>
      {article.summary ? <span className="article-card-summary">{article.summary}</span> : null}
      <span className="article-card-open">
        مطالعه
        <ExternalLink size={13} />
        <span className="sr-only">(در زبانه‌ی جدید)</span>
      </span>
    </a>
  );
}
