// Shared, deterministic pagination for PostgREST reads. Callers must supply a stable order.
export async function readPages(makeQuery, pageSize = 500) {
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) throw new RangeError("Invalid page size");
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await makeQuery().range(offset, offset + pageSize - 1);
    if (error) throw error;
    const page = data || [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

// Keep IN filters bounded and read every ledger row before computing balances.
export async function readInBatches(ids, makeQuery, batchSize = 100) {
  if (!Number.isInteger(batchSize) || batchSize < 1) throw new RangeError("Invalid batch size");
  const unique = [...new Set(ids)];
  const rows = [];
  for (let offset = 0; offset < unique.length; offset += batchSize) {
    rows.push(...await readPages(() => makeQuery(unique.slice(offset, offset + batchSize))));
  }
  return rows;
}
