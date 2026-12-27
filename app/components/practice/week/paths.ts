/** The lesson of the week is a page of Practice and then a session, so both keep the frame of their route. */
export const WEEK_PATH = '/practice?week';
export const WEEK_SESSION_PATH = '/practice/session?week';

export const isWeek = (search: URLSearchParams): boolean => search.has('week');
