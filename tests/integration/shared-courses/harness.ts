/**
 * Learners, an operator, and requests to the real routes of the shared courses.
 *
 * IMPORT THIS FILE FIRST, for the reason `../sync/harness` gives.
 */
import { newReader, read, send } from '../sync/harness';

import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';

import { eq } from 'drizzle-orm';
import { RouterContextProvider } from 'react-router';
import { z } from 'zod';

import type { OwnCourse } from '../../../app/lib/own-course/format';
import { ownSharedCoursesSchema, shareAnswerSchema, shareRefusalSchema, type CourseLicence, type OwnSharedCourse } from '../../../app/lib/shared-courses/contract';
import { CLIENT_IP_HEADER, resetRateLimits } from '../../../app/middleware/rate-limit';
import { serveShare } from '../../../app/middleware/shared-courses/share';
import * as listRoute from '../../../app/routes/api.v2.courses';
import * as courseRoute from '../../../app/routes/api.v2.courses.$id';
import * as reportRoute from '../../../app/routes/api.v2.courses.$id.report';
import * as takeBackRoute from '../../../app/routes/api.v2.courses.$id.take-back';
import * as mineRoute from '../../../app/routes/api.v2.courses.mine';
import * as shareRoute from '../../../app/routes/api.v2.courses.share';
import * as superList from '../../../app/routes/super/courses';
import * as superCourse from '../../../app/routes/super/courses.$id';
import { getRawDb } from '../../../drizzle/db';
import { sharedCourses, users, type SelectSharedCourse } from '../../../drizzle/schema';
import type { TestUserSession } from '../../fixtures/user-session';

export { newReader };
export type Reader = TestUserSession;

beforeEach(() => resetRateLimits());

/** A licence of these tests, so that they do not depend on whether the community is open today. */
export const LICENCE: CourseLicence = { id: 'test-1', text: { en: 'Anyone may use it.', de: 'Alle dürfen es nutzen.' } };

/** The share route on the day after the licence was decided. */
const openShareRoute = {
  loader: ({ request }: { request: Request }) => serveShare({ request, licence: LICENCE }),
  action: ({ request }: { request: Request }) => serveShare({ request, licence: LICENCE }),
};

export const routes = { listRoute, courseRoute, reportRoute, takeBackRoute, mineRoute, shareRoute, openShareRoute };

/** Somebody who may decide. */
export async function newOperator(): Promise<Reader> {
  const operator = await newReader('operator');
  await getRawDb().update(users).set({ isSuperadmin: true }).where(eq(users.id, operator.userId));
  return operator;
}

interface Shared {
  status: number;
  /** `waiting` or `public` for a course that was taken, else the refusal. */
  said: string;
  faults: number;
}

/** Sends a course in the way of the app, or any other value in its place. */
export async function share(reader: Reader, course: OwnCourse | z.core.util.JSONType, publicName: string | null = null): Promise<Shared> {
  resetRateLimits();
  const body = JSON.stringify({ course, publicName, licence: LICENCE.id });
  const response = await send(openShareRoute, { path: '/api/v2/courses/share', reader, body });
  const { status, body: answer } = await read(response, z.union([shareAnswerSchema, shareRefusalSchema]));
  return 'error' in answer ? { status, said: answer.error, faults: answer.faults?.length ?? 0 } : { status, said: answer.state, faults: 0 };
}

export async function shareOk(reader: Reader, course: OwnCourse, publicName: string | null = null): Promise<void> {
  assert.deepEqual(await share(reader, course, publicName), { status: 200, said: 'waiting', faults: 0 });
}

export async function mine(reader: Reader): Promise<OwnSharedCourse[]> {
  const response = await send(mineRoute, { path: '/api/v2/courses/mine', method: 'GET', reader });
  return (await read(response, ownSharedCoursesSchema)).body.courses;
}

/** `v1 public`, `v2 waiting` and so on, as the author reads it, newest version first. */
export async function statesOf(reader: Reader, id: string): Promise<string[]> {
  const versions = (await mine(reader)).filter((course) => course.id === id);
  return versions.toSorted((a, b) => b.version - a.version).map(({ version, state }) => `v${version} ${state}`);
}

export async function takeBack(reader: Reader, id: string): Promise<{ status: number; body: z.core.util.JSONType }> {
  return read(await send(takeBackRoute, { path: `/api/v2/courses/${id}/take-back`, params: { id }, reader }), z.json());
}

/** Every row of a course, as it is stored. */
export function rowsOf(id: string): Promise<SelectSharedCourse[]> {
  return getRawDb().select().from(sharedCourses).where(eq(sharedCourses.courseId, id)).orderBy(sharedCourses.version);
}

/** A request without a session, unless the case adds one to show that it changes nothing. */
export function openPage(path: string, { reader, headers }: { reader?: Reader; headers?: Record<string, string> } = {}): Promise<Response> {
  const url = new URL(path, 'https://kenning.test');
  const request = new Request(url, { headers: { ...headers, ...(reader !== undefined && { Cookie: reader.cookie }) } });
  const id = url.pathname.split('/')[4];
  const args = { request, url, pattern: url.pathname, params: id === undefined ? {} : { id }, context: new RouterContextProvider() };
  return id === undefined ? listRoute.loader(args) : courseRoute.loader(args);
}

export async function isPublic(id: string): Promise<boolean> {
  return (await openPage(`/api/v2/courses/${id}`)).status === 200;
}

let lastNetwork = 0;

export interface SentReport {
  id: string;
  json: z.core.util.JSONType;
  /** A new address for each report, unless the case is about the limit. */
  address?: string;
  reader?: Reader;
}

export async function report({ id, json, address, reader }: SentReport): Promise<{ status: number; body: z.core.util.JSONType }> {
  lastNetwork += 1;
  const headers = { [CLIENT_IP_HEADER]: address ?? `10.0.${Math.floor(lastNetwork / 250)}.${lastNetwork % 250}` };
  const response = await send(reportRoute, { path: `/api/v2/courses/${id}/report`, params: { id }, body: JSON.stringify(json), headers, reader });
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  return { status: response.status, body: z.json().parse(await response.json()) };
}

/** A request to a page of the owner, without its layout. */
function superRequest(path: string, { reader, form }: { reader?: Reader; form?: Record<string, string> }) {
  const url = new URL(path, 'https://kenning.test');
  const headers = new Headers(reader === undefined ? {} : { Cookie: reader.cookie });
  const request = new Request(url, form === undefined ? { headers } : { method: 'POST', headers, body: new URLSearchParams(form) });
  return { request, url, context: new RouterContextProvider() };
}

export function visitList(reader?: Reader) {
  return superList.loader({ ...superRequest('/super/courses', { reader }), pattern: '/super/courses', params: {} });
}

export function visitCourse(reader: Reader | undefined, id: string, search = '') {
  return superCourse.loader({ ...superRequest(`/super/courses/${id}${search}`, { reader }), pattern: '/super/courses/:id', params: { id } });
}

/** One button on the page of a course. `null`: it was done. */
export async function decide(reader: Reader | undefined, id: string, form: Record<string, string>): Promise<string | null> {
  const args = superRequest(`/super/courses/${id}`, { reader, form });
  return (await superCourse.action({ ...args, pattern: '/super/courses/:id', params: { id } })).error;
}

export async function publish(operator: Reader, { id, version }: Pick<OwnCourse, 'id' | 'version'>): Promise<void> {
  assert.equal(await decide(operator, id, { intent: 'publish', version: String(version) }), null);
}

/** The status of a `Response` that was thrown, as React Router reads it. */
export async function thrownStatus(work: Promise<object | string | null>): Promise<number> {
  const thrown: unknown = await work.then(
    () => null,
    (cause: unknown) => cause,
  );
  assert.ok(thrown instanceof Response, 'nothing was refused');
  return thrown.status;
}

/** Today, as the answers write it. */
export function today(): string {
  return new Date().toISOString().slice(0, 10);
}
