import { shell, type Session, type WebContents } from 'electron'

/** What the window may ask the system for. Everything else is refused. */
const ALLOWED_PERMISSIONS = ['geolocation'] // "My location" on the Maps page

export function limitPermissions(session: Session): void {
  session.setPermissionRequestHandler((_contents, permission, answer) => answer(ALLOWED_PERMISSIONS.includes(permission)))
  session.setPermissionCheckHandler((_contents, permission) => ALLOWED_PERMISSIONS.includes(permission))
}

/** Only web pages: the system would open or run other kinds of link, such as `file:`. */
export function isWebLink(url: string): boolean {
  return URL.canParse(url) && new URL(url).protocol === 'https:'
}

/** Whether going to `to` only loads the page again. */
export function isReload(from: string, to: string): boolean {
  return from !== '' && from.split('#')[0] === to.split('#')[0]
}

/**
 * Keeps the window on the app. Anything else it was sent to, such as a file dropped on it,
 * would take the place of the screens mid-flight. Links to web pages open in the browser.
 */
export function stayInApp(contents: WebContents): void {
  contents.setWindowOpenHandler(({ url }) => {
    if (isWebLink(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  contents.on('will-navigate', event => {
    if (!isReload(contents.getURL(), event.url)) event.preventDefault()
  })
}
