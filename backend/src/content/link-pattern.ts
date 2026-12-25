// A link set in the panel: a path on the store ("/products?search=...")
// or a full http(s) address. Nothing else - no javascript:, no //host,
// nor /\host, which browsers read as the same thing.
export const CONTENT_LINK_PATTERN = /^(\/(?![/\\])\S*|https?:\/\/\S+)$/i;
export const CONTENT_LINK_MESSAGE =
  'A link is a store path starting with / or a full http(s) address';
