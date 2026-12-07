import type { Metadata } from 'next'
import { ForgotPasswordForm } from '@/components/password-reset'

export const metadata: Metadata = { title: 'Reset password · Colosseum', robots: { index: false } }
export default function ForgotPasswordPage() { return <ForgotPasswordForm /> }
