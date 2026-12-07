/**
 * Students and teachers. A teacher account is someone teaching the course,
 * using the app for their own preparation: there is no link to any student
 * and no student's results are ever shown to them (scripts/113).
 *
 * On its own, with nothing from React, because lib/access.js uses it and the
 * API routes use lib/access.js on the server. The device memory and its hook
 * are in lib/account.js, for pages.
 */
export const isTeacher = (profile) => profile?.account_type === 'teacher'
