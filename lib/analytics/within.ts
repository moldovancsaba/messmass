/** `query` limited to the documents of `filter`, whatever fields the two share; `query` itself when the filter is empty. */
export const within = (query: Record<string, unknown>, filter: Record<string, unknown>): Record<string, unknown> =>
  Object.keys(filter).length === 0 ? query : { $and: [query, filter] };
