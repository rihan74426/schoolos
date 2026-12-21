import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { assertTenantBulk, tenantBulkWrite } from "../tenant-bulk.js";

const school = new mongoose.Types.ObjectId();
const other = new mongoose.Types.ObjectId();
const upd = (filter, update = { $set: { a: 1 } }) => ({ updateOne: { filter, update, upsert: true } });

describe("assertTenantBulk", () => {
  it("accepts operations scoped to the one school, as ObjectId or hex string", () => {
    const ops = [upd({ institutionId: school, k: 1 }), upd({ institutionId: String(school), k: 2 }), { insertOne: { document: { institutionId: school } } }, { deleteMany: { filter: { institutionId: school } } }];
    expect(assertTenantBulk(school, ops)).toBe(ops);
    expect(() => assertTenantBulk(String(school), ops)).not.toThrow();
  });
  it("rejects a missing, foreign, operator or wrong-typed scope", () => {
    expect(() => assertTenantBulk(school, [upd({ k: 1 })])).toThrow(/Tenant scope required/);
    expect(() => assertTenantBulk(school, [upd({ institutionId: other })])).toThrow(/Tenant scope required/);
    expect(() => assertTenantBulk(school, [upd({ institutionId: { $ne: other } })])).toThrow(/Tenant scope required/);
    expect(() => assertTenantBulk(school, [upd({ institutionId: { $in: [school, other] } })])).toThrow();
    expect(() => assertTenantBulk(school, [{ insertOne: { document: { name: "x" } } }])).toThrow(/Tenant scope required/);
    expect(() => assertTenantBulk(school, [{ deleteMany: { filter: {} } }])).toThrow(/Tenant scope required/);
  });
  it("rejects moving a row to another school and pipeline updates", () => {
    expect(() => assertTenantBulk(school, [upd({ institutionId: school }, { $set: { institutionId: other } })])).toThrow(/Invalid tenant scope/);
    expect(() => assertTenantBulk(school, [upd({ institutionId: school }, { $setOnInsert: { institutionId: other } })])).toThrow(/Invalid tenant scope/);
    expect(() => assertTenantBulk(school, [upd({ institutionId: school }, { $unset: { institutionId: 1 } })])).toThrow(/Invalid tenant scope/);
    expect(() => assertTenantBulk(school, [upd({ institutionId: school }, [{ $set: { a: 1 } }])])).toThrow(/operator update/);
    expect(() => assertTenantBulk(school, [{ replaceOne: { filter: { institutionId: school }, replacement: { institutionId: other } } }])).toThrow(/Invalid tenant scope/);
  });
  it("allows the same school written inside the update, and rejects bad shapes and a bad scope", () => {
    expect(() => assertTenantBulk(school, [upd({ institutionId: school }, { $setOnInsert: { institutionId: school } })])).not.toThrow();
    expect(() => assertTenantBulk(school, [{ bogus: {} }])).toThrow(/Unsupported/);
    expect(() => assertTenantBulk(school, [{ updateOne: {}, deleteOne: {} }])).toThrow(/Unsupported/);
    expect(() => assertTenantBulk(undefined, [])).toThrow(/Invalid tenant scope/);
    expect(() => assertTenantBulk({ $ne: school }, [])).toThrow(/Invalid tenant scope/);
  });
  it("does nothing, and never reaches the model, for an empty list or a bad operation", async () => {
    let calls = 0;
    const Model = { bulkWrite: async () => { calls += 1; return {}; } };
    expect(await tenantBulkWrite(Model, school, [])).toMatchObject({ upsertedCount: 0 });
    await expect(tenantBulkWrite(Model, school, [upd({ k: 1 })])).rejects.toThrow();
    expect(calls).toBe(0);
    await tenantBulkWrite(Model, school, [upd({ institutionId: school })], { ordered: false });
    expect(calls).toBe(1);
  });
});
