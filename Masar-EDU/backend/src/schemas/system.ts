import { Type } from '@sinclair/typebox';
const text = Type.String();
const strict = { additionalProperties: false } as const;
export const errorSchema = Type.Object({ error: Type.Object({ code: text, message: text, requestId: text }, strict) }, strict);
export const noQuery = Type.Object({}, strict);
export const liveSchema = Type.Object({ status: Type.Literal('ok') }, strict);
export const readinessSchema = Type.Object({
  status: Type.Union([Type.Literal('ready'), Type.Literal('not_ready')]),
  checks: Type.Object({ configuration: Type.Literal('ok'), application: Type.Union([Type.Literal('ok'), Type.Literal('unavailable')]), database: Type.Union([Type.Literal('disabled'), Type.Literal('checking'), Type.Literal('ready'), Type.Literal('unavailable')]) }, strict),
}, strict);
export const versionSchema = Type.Object({ application: text, version: text, apiVersion: Type.Literal('v1') }, strict);
export const statusSchema = Type.Object({ status: Type.Literal('ok'), apiVersion: Type.Literal('v1'), uptimeSeconds: Type.Integer({ minimum: 0 }) }, strict);
export const capabilitiesSchema = Type.Object({
  backend: Type.Literal(true), database: Type.Boolean(), authentication: Type.Literal(false),
  cloudSync: Type.Literal(false), remoteExecution: Type.Literal(false),
}, strict);
export function routeSchema<T extends Record<number, object>>(tag: string, summary: string, response: T) {
    return { tags: [tag], summary, querystring: noQuery, response: { 400: errorSchema, 403: errorSchema, 429: errorSchema, 500: errorSchema, ...response } };
}
