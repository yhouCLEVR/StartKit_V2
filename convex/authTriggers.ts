// Trigger entrypoints for the Better Auth component.
//
// authComponent.triggersApi() returns three internal mutations (onCreate,
// onUpdate, onDelete) that the component invokes after writes against its
// own user/account/session tables. The mutations dispatch into the
// `triggers` callbacks configured on the client in convex/auth.ts.
//
// We assign each one to a distinct named export rather than destructuring
// the call, because Convex's deploy-time function scanner picks up
// `export const X = ...` shapes more reliably than destructured exports.
import { authComponent } from "./auth";

const triggers = authComponent.triggersApi();

export const onCreate = triggers.onCreate;
export const onUpdate = triggers.onUpdate;
export const onDelete = triggers.onDelete;
