/** Typing this in a 3D view shows or hides the castle view. */
const SECRET_WORD = 'castle'

/** The last typed letters after one more key, no longer than the secret word. */
export function addTypedKey(typed: string, key: string): string {
  return (typed + key.toLowerCase()).slice(-SECRET_WORD.length)
}

export function isSecretWord(typed: string): boolean {
  return typed === SECRET_WORD
}
