export function invitationMessage(email: string, emailSent?: boolean, emailProblem?: string) {
  if (emailSent) return `We emailed the invitation to ${email}. You can also send the link.`
  const reason = emailProblem ? ` ${emailProblem}` : ''
  return `Email could not be sent.${reason} Copy the link and send it to ${email}.`
}
