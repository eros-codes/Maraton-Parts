import { useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { useAuth } from '../context/AuthContext';

// Wholesale (partner) prices. They are not in the catalogue the API serves
// to everyone; an approved partner asks for the products on screen.

export const isPartner = (user) => user?.partner_status === 'approved';

// What one unit costs at this quantity: the wholesale price from its
// minimum on, and never more than the shop's own price (a sale can go
// below it). The checkout's quote is priced by the same rule on the server.
export function wholesaleUnitPrice(retail, quantity, terms) {
  if (!terms || terms.price == null || quantity < terms.minQty) return retail;
  return Math.min(retail, terms.price);
}

// productId -> { price, minQty } for the given products, for an approved
// partner; an empty map for anyone else.
export function useWholesalePrices(productIds) {
  const { user } = useAuth();
  const partner = isPartner(user);
  const key = useMemo(
    () => [...new Set((productIds ?? []).filter(Boolean).map(Number))].sort((a, b) => a - b).join(','),
    [productIds],
  );
  const [terms, setTerms] = useState(() => new Map());

  useEffect(() => {
    if (!partner || !key) {
      setTerms(new Map());
      return undefined;
    }
    let cancelled = false;
    api
      .get(`/products/wholesale-prices?ids=${key}`, { auth: true })
      .then((rows) => {
        if (cancelled) return;
        const next = new Map();
        for (const row of rows ?? []) {
          if (row.price != null) next.set(Number(row.productId), row);
        }
        setTerms(next);
      })
      .catch(() => {
        if (!cancelled) setTerms(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, [partner, key]);

  return terms;
}
