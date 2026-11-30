import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

// Copies a value with one click and says so for a moment. Safe inside a
// link (an order card): the click does not open it.
export default function CopyButton({ value, label = 'کپی', copiedLabel = 'کپی شد', className = '' }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const text = String(value ?? '');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // No clipboard API (an old browser, or not https): select-and-copy.
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
      } finally {
        area.remove();
      }
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      className={`copy-btn ${className}`}
      data-copied={copied}
      onClick={copy}
      aria-label={copied ? copiedLabel : `${label} ${value}`}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      <span aria-live="polite">{copied ? copiedLabel : label}</span>
    </button>
  );
}
