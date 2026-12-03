/**
 * Students and teachers. A teacher account is someone teaching the course,
 * using the app for their own preparation: there is no link to any student
 * and no student's results are ever shown to them (scripts/113).
 */
export const isTeacher = (profile) => profile?.account_type === 'teacher'
