import type { Metadata } from 'next'
import { ResetPasswordForm } from '@/components/password-reset'

export const metadata: Metadata = { title: 'Choose a new password · Colosseum', robots: { index: false }, referrer: 'no-referrer' }
export default function ResetPasswordPage() { return <ResetPasswordForm /> }
