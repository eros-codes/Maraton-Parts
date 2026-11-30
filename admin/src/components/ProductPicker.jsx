import { useEffect, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { api, buildQuery } from '../lib/api';

// Picks a few products by searching their title or technical code.
// `value` is [{ id, title }].
export default function ProductPicker({ value, onChange, max = 100 }) {
  const [term, setTerm] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const query = term.trim();
    if (query.length < 2) {
      setResults([]);
      return undefined;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      api
        .get(`/products${buildQuery({ search: query, limit: 8, includeDrafts: 'true' })}`, {
          auth: true,
        })
        .then((data) => {
          if (!cancelled) setResults(data?.items ?? []);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [term]);

  const chosen = new Set(value.map((product) => product.id));
  const add = (product) => {
    if (chosen.has(product.id) || value.length >= max) return;
    onChange([...value, { id: product.id, title: product.title }]);
  };

  return (
    <div className="stack" style={{ gap: 8 }}>
      {value.length ? (
        <div className="picker-chips">
          {value.map((product) => (
            <span className="picker-chip" key={product.id}>
              {product.title}
              <button
                type="button"
                aria-label={`حذف ${product.title}`}
                onClick={() => onChange(value.filter((item) => item.id !== product.id))}
              >
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <div className="picker-search">
        <Search size={15} />
        <input
          className="input"
          value={term}
          placeholder="جستجوی نام یا کد فنی کالا…"
          onChange={(event) => setTerm(event.target.value)}
          onKeyDown={(event) => {
            // Enter adds the first match instead of submitting the form.
            if (event.key === 'Enter') {
              event.preventDefault();
              const first = results.find((product) => !chosen.has(product.id));
              if (first) add(first);
            }
          }}
        />
      </div>
      {term.trim().length >= 2 ? (
        <div className="picker-results">
          {searching && results.length === 0 ? (
            <div className="tiny muted">در حال جستجو…</div>
          ) : results.length === 0 ? (
            <div className="tiny muted">کالایی پیدا نشد</div>
          ) : (
            results.map((product) => (
              <button
                type="button"
                key={product.id}
                className="picker-result"
                disabled={chosen.has(product.id)}
                onClick={() => add(product)}
              >
                <Plus size={14} />
                <span>{product.title}</span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
