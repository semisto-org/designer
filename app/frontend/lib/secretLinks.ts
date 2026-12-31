// Addresses that open something to whoever holds them, without an account (a
// client's walk, their conversation, their file): an error report leaves
// without them. The server does the same (lib/secret_links.rb). Pure, tested.

const PATHS = /(\/(?:balade|conversation|livrable)\/)[^/?#\s"'\\]+/g

export function withoutSecretLinks<T>(event: T): T {
  const said = JSON.stringify(event)
  const hidden = said?.replace(PATHS, '$1…')
  return hidden && hidden !== said ? (JSON.parse(hidden) as T) : event
}
