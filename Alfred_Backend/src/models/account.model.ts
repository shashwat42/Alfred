import mongoose, { Schema } from "mongoose";
import type { AccountPreferences } from "../workspace/preferences.ts";

export type AccountType = "guest" | "user";

export interface IAccount {
    _id: mongoose.Types.ObjectId;
    type: AccountType;
    guestId?: string | undefined;
    googleId?: string | undefined;
    email?: string | undefined;
    name?: string | undefined;
    picture?: string | undefined;
    sessionVersion?: number;
    revokedDeviceSessions?: Array<{ hash: string; expiresAt: Date }>;
    migratedTo?: mongoose.Types.ObjectId;
    guestWriteVersion?: number;
    syncVersion?: number;
    syncInitialized?: boolean;
    syncBootstrap?: {kind:number;after:string};
    storageBytes?: number;
    cloudSyncEnabled?: boolean;
    onboardingCompleted?: boolean;
    preferences?: AccountPreferences;
    createdAt: Date;
    updatedAt: Date;
}

const accountSchema = new Schema<IAccount>(
    {
        type: {
            type: String,
            enum: ["guest", "user"],
            required: true,
        },
        sessionVersion: { type: Number, default: 0 },
        revokedDeviceSessions: { type: [{ _id: false, hash: String, expiresAt: Date }], default: undefined },
        migratedTo: { type: Schema.Types.ObjectId, ref: "Account" },
        guestWriteVersion: { type: Number, default: 0 },
        syncVersion: { type: Number, default: 0 },
        syncInitialized: { type: Boolean, default: false },
        syncBootstrap: { kind: {type:Number,default:0}, after:{type:String,default:""} },
        storageBytes: { type: Number, default: 0 },
        cloudSyncEnabled: { type: Boolean, default: false },
        onboardingCompleted: { type: Boolean, default: false },
        preferences: {
            overlayMode: { type: String, enum: ["quick_input", "voice"], default: "quick_input" },
            silenceTimeout: { type: Number, enum: [1000, 1500, 2000, 2500], default: 1500 },
            launchOnStartup: { type: Boolean, default: false },
            sidebarCollapsed: { type: Boolean, default: false },
        },
        guestId: {
            type: String,
            unique: true,
            sparse: true,
        },
        googleId: {
            type: String,
            unique: true,
            sparse: true,
        },
        email: {
            type: String,
            default: undefined,
        },
        name: {
            type: String,
            default: undefined,
        },
        picture: {
            type: String,
            default: undefined,
        },
    },
    {
        timestamps: true,
    }
);

export const Account = mongoose.model<IAccount>("Account", accountSchema);
