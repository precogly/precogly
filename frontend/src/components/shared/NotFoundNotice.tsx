/** The same words when a record is missing and when it is out of reach, so a
 *  link never confirms that something exists. */
export function NotFoundNotice() {
  return (
    <p className="py-10 text-center text-muted-foreground">
      This page doesn&apos;t exist, or you don&apos;t have access to it.
    </p>
  )
}
