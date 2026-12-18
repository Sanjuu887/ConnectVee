/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";
import type * as accessRequests from "../accessRequests.js";
import type * as documents from "../documents.js";
import type * as meetingFiles from "../meetingFiles.js";
import type * as meetings from "../meetings.js";
import type * as roomAccess from "../roomAccess.js";

/**
 * A utility for referencing Convex functions in your app's API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
declare const fullApi: ApiFromModules<{
  accessRequests: typeof accessRequests;
  documents: typeof documents;
  meetingFiles: typeof meetingFiles;
  meetings: typeof meetings;
  roomAccess: typeof roomAccess;
}>;
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;
