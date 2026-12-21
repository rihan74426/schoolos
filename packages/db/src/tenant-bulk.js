// Tenant-safe bulkWrite. Model.bulkWrite skips the tenant plugin, so every operation is checked here before it runs:
// each filter, inserted document and replacement must carry the one institution, and nothing may move a row to another.

const OPS = ['insertOne', 'updateOne', 'updateMany', 'replaceOne', 'deleteOne', 'deleteMany'];
const HEX = /^[a-f0-9]{24}$/i;
const key = (v) => (v && typeof v === 'object' && v._bsontype === 'ObjectId' ? String(v) : typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : null);

/** Throws if any operation could touch another school. Returns the operations unchanged. */
export function assertTenantBulk(institutionId, ops) {
  const scope = key(institutionId);
  if (!scope) throw new Error('Invalid tenant scope: bulkWrite');
  if (!Array.isArray(ops)) throw new Error('bulkWrite needs a list of operations');
  const same = (v) => key(v) === scope;
  ops.forEach((op, i) => {
    const kinds = Object.keys(op ?? {});
    if (kinds.length !== 1 || !OPS.includes(kinds[0])) throw new Error(`Unsupported bulkWrite operation at ${i}`);
    const kind = kinds[0];
    const body = op[kind];
    if (kind === 'insertOne') {
      if (!same(body.document?.institutionId)) throw new Error(`Tenant scope required: bulkWrite insertOne at ${i}`);
      return;
    }
    if (!same(body.filter?.institutionId)) throw new Error(`Tenant scope required: bulkWrite ${kind} at ${i}`);
    if (kind === 'replaceOne') {
      const r = body.replacement?.institutionId;
      if (r !== undefined && !same(r)) throw new Error(`Invalid tenant scope: bulkWrite replaceOne at ${i}`);
    }
    if (kind === 'updateOne' || kind === 'updateMany') {
      if (!body.update || Array.isArray(body.update)) throw new Error(`bulkWrite ${kind} at ${i} needs an operator update`);
      for (const [operator, fields] of Object.entries(body.update)) {
        const moved = fields && typeof fields === 'object' ? fields.institutionId : undefined;
        if (moved !== undefined && !same(moved)) throw new Error(`Invalid tenant scope: bulkWrite ${kind} at ${i} (${operator})`);
        if (operator === '$unset' && fields && 'institutionId' in fields) throw new Error(`Invalid tenant scope: bulkWrite ${kind} at ${i} ($unset)`);
      }
    }
  });
  return ops;
}

/** Run a bulkWrite after checking tenant scope. An empty list is a no-op. */
export async function tenantBulkWrite(Model, institutionId, ops, options = {}) {
  assertTenantBulk(institutionId, ops);
  if (!ops.length) return { insertedCount: 0, matchedCount: 0, modifiedCount: 0, deletedCount: 0, upsertedCount: 0 };
  return Model.bulkWrite(ops, options);
}
