/**
 * Was this GET started by this app, or by the person directly? For a download that must not be started by
 * another site.
 *
 * The session cookie is `SameSite=Lax`, so a link on any site can start a GET with the owner's session. That
 * site can't read the answer, but it can make the owner's computer save a sensitive file nobody asked for, and
 * make the core do the work. The rule, on `Sec-Fetch-Site` (set by the browser; a page can't change it):
 *
 * - `same-origin`: started by a page of this app. Allowed.
 * - `none`: started by the person, from the address bar or a bookmark. Allowed.
 * - `same-site`: another host of the same site (a shop, a landing page), or another port. Refused: sharing a
 *   domain is not being the admin.
 * - `cross-site`, and any other value: refused.
 * - **absent** (an old browser, or plain http to a host that isn't local): allowed only when `Referer` names
 *   this app's own origin, which is what a click inside the app sends (our `Referrer-Policy` is
 *   `strict-origin-when-cross-origin`) and what no other site can send. No `Referer` either: refused. An address
 *   typed into such a browser is refused with it; the button in the app still works.
 *
 * It comes before the permission check and never replaces it.
 */
export function startedHere(headers: Headers, appUrl: string): boolean {
  const site = headers.get('sec-fetch-site');
  if (site !== null) return site === 'same-origin' || site === 'none';
  const referer = headers.get('referer');
  if (referer === null) return false;
  try {
    return new URL(referer).origin === new URL(appUrl).origin;
  } catch {
    return false;
  }
}
