/** A redirect from the address bar, kept only when it stays inside the app. */
export function safeRedirect(target: string | null | undefined): string {
  if (!target || !target.startsWith('/')) return '/'
  // "//host" and "/\host" both leave the site.
  if (target.startsWith('//') || target.startsWith('/\\')) return '/'
  return target
}
