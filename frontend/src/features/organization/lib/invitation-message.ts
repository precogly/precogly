import i18n from '@/i18n'

export function invitationMessage(email: string, emailSent?: boolean, emailProblem?: string) {
  if (emailSent) return i18n.t('organization:invitationMessage.weEmailedTheInvitationToYou', { email })
  const reason = emailProblem ? ` ${emailProblem}` : ''
  return i18n.t('organization:invitationMessage.emailCouldNotBeSentCopy', { reason, email })
}
