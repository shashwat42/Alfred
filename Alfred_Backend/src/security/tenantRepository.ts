import { modelKind, recordChange } from "../modules/sync/changes.ts";
import mongoose, { type Model } from "mongoose";
import { withTenantWrite } from "./tenantWrite.ts";
import { memoryRepository } from "./localWorkspace.ts";

// The accountId argument is an internal execution context supplied by authentication,
// never a request field. Guests already have canonical Account IDs in Alfred.
export function ownership(accountId: string) {
    if (typeof accountId !== "string" || !/^[a-f\d]{24}$/i.test(accountId)) {
        throw new Error("A valid tenant execution context is required");
    }
    return { accountId: new mongoose.Types.ObjectId(accountId) };
}

export function assertSafeFields(value: unknown): void {
    if (!value || typeof value !== "object" || value instanceof Date || value instanceof mongoose.Types.ObjectId) return;
    for (const [key, child] of Object.entries(value)) {
        if (key.startsWith("$") || key.includes(".") || ["accountId", "guestId", "googleId", "googleSub", "userId", "__proto__", "constructor", "prototype"].includes(key)) {
            throw new Error("Reserved persistence field");
        }
        assertSafeFields(child);
    }
}

/** Deliberately narrow repository: no save, replacement, raw collection, arbitrary
 * update operators, joins, output stages or bulkWrite escape hatch. New persistence
 * methods must be implemented and reviewed here before use by a service. */
export function tenantRepository<T, TQueryHelpers, TMethods, TVirtuals>(sourceModel: Model<T, TQueryHelpers, TMethods, TVirtuals>, accountId: string) {
    // Normalize virtual/helper generics; raw document T remains unchanged.
    const model = sourceModel as unknown as Model<T>;
    const owner = ownership(accountId);
    const scope = (filter: Record<string, unknown> = {}) => {
        // Service-built filters only. Reject even a matching owner to prevent callers
        // from treating a filter as proof of authorization.
        if ("accountId" in filter || "guestId" in filter) throw new Error("Reserved ownership filter");
        return { ...filter, ...owner, guestId: { $exists: false } };
    };
    const update = (fields: Record<string, unknown>) => { assertSafeFields(fields); return { $set: fields }; };
    const trackedWrite = <R>(filter: Record<string, unknown>, action: (session: mongoose.ClientSession) => PromiseLike<R>, createdIds: mongoose.Types.ObjectId[] = []) => withTenantWrite(accountId, async session => {
        if(!session)return action(session!);
        const kind = modelKind(model.modelName);
        const before = kind ? await model.find(scope(filter)).select('_id').session(session!).lean() : [];
        const result = await action(session!);
        if (kind) {
            const ids = new Map([...before.map(row => [String(row._id), row._id] as const), ...createdIds.map(id => [String(id), id] as const)]);
            for (const [id, value] of ids) {
                const row = await model.findOne(scope({ _id: value })).session(session!).lean();
                await recordChange(accountId, kind, id, row, session!);
            }
        }
        return result;
    }, true);
    const repository = {
        find: async (filter = {}, options: { sort?: Record<string, 1 | -1>; limit?: number } = {}) =>
            await model.find(scope(filter)).sort(options.sort ?? {}).limit(options.limit ?? 0).lean(),
        findOne: async (filter = {}) => await model.findOne(scope(filter)).lean(),
        exists: async (filter = {}) => await model.exists(scope(filter)),
        countDocuments: async (filter = {}) => await model.countDocuments(scope(filter)),
        create: (fields: Record<string, unknown>) => {
            assertSafeFields(fields);
            const document = { ...fields, ...owner } as T;
            return withTenantWrite(accountId, async session => {
                if(!session)return await model.create(document);
                const doc=new model(document);await doc.save({session});
                const kind=modelKind(model.modelName);
                if(kind)await recordChange(accountId,kind,String(doc._id),doc.toObject(),session);
                return doc;
            },true);
        },
        updateOne: (filter: Record<string, unknown>, fields: Record<string, unknown>) => {
            const changes = update(fields), scoped = scope(filter);
            return trackedWrite(filter, session => model.updateOne(scoped, changes, { runValidators: true, session }));
        },
        findOneAndUpdate: (filter: Record<string, unknown>, fields: Record<string, unknown>) => {
            const changes = update(fields), scoped = scope(filter);
            return trackedWrite(filter, session => model.findOneAndUpdate(scoped, changes, { returnDocument: "after", runValidators: true, session }).lean());
        },
        deleteOne: (filter: Record<string, unknown>) => trackedWrite(filter, session => model.deleteOne(scope(filter), { session })),
        deleteMany: (filter = {}) => trackedWrite(filter, session => model.deleteMany(scope(filter), { session })),
        findOneAndDelete: (filter: Record<string, unknown>) => trackedWrite(filter, session => model.findOneAndDelete(scope(filter), { session }).lean()),
        // Only this fixed pipeline is permitted; atomic toggle cannot alter ownership.
        toggleCompleted: (id: mongoose.Types.ObjectId) => trackedWrite({ _id: id }, session => model.findOneAndUpdate(scope({ _id: id }), [{ $set: { completed: { $not: "$completed" } } }], { returnDocument: "after", updatePipeline: true, ...(session ? { session } : {}) }).lean()),
    };
    return (memoryRepository(model.modelName, accountId) ?? repository) as typeof repository;
}
