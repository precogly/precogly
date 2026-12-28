/** The server's password rules, shown before someone types one. */
export function PasswordRules() {
  return (
    <p className="text-xs text-muted-foreground">
      At least 8 characters. Not a common password, not only numbers, and not close to your email.
    </p>
  )
}
