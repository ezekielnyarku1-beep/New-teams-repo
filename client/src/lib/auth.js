import { createAuthClient } from '@neon/auth'
import { BetterAuthReactAdapter } from '@neon/auth/react/adapters'
import { safeRedirectPath, signUpSentCode } from './authPaths.js'
import { queryClient } from './queryClient.js'

export { safeRedirectPath, verifyEmailPath } from './authPaths.js'

// The deployed website talks to Neon Auth through its own /api/neon-auth route (client/proxy/neonAuthProxy.js), so the
// login cookie is first-party and works in browsers that block third-party cookies. Local development calls Neon
// Auth directly.
const authUrl = import.meta.env.PROD ? `${window.location.origin}/api/neon-auth` : import.meta.env.VITE_NEON_AUTH_URL

export const authClient = createAuthClient(authUrl, {
  adapter: BetterAuthReactAdapter(),
})

const tooManyAttempts = 'Too many attempts. Wait a few seconds and try again.'
const codeProblems = [
  ['INVALID_EMAIL_OR_PASSWORD', 'Invalid email or password', 'Email or password is incorrect.'],
  ['INVALID_OTP', 'Invalid OTP', 'That code is not right. Check the email and try again.'],
  ['OTP_EXPIRED', 'OTP expired', 'That code has expired. Send a new one.'],
  ['TOO_MANY_ATTEMPTS', 'Too many attempts', 'Too many wrong codes. Send a new one.'],
]
const codeMessage = error => codeProblems.find(([code, text]) => error.code === code || error.message === text)?.[2]
// Neon Auth only accepts sign-ins from its trusted domains. Vercel's per-deployment addresses are not on that list,
// and the refusal can also surface as a failed request, so say plainly which address was used.
const untrustedAddress = () =>
  `Signing in is not allowed from this address (${window.location.origin}). Open the app from its main address, or add this one to the Neon Auth trusted domains.`
const unreachable = () =>
  `Could not reach the sign-in service from ${window.location.origin}. Check your connection. If it keeps happening, this address may need adding to the Neon Auth trusted domains.`
const isNetworkFailure = error => error instanceof TypeError || error?.status === 0
function messageFor(error, fallback) {
  if (error?.code === 'INVALID_ORIGIN') return untrustedAddress()
  if (isNetworkFailure(error)) return unreachable()
  return error?.status === 429 ? tooManyAttempts : codeMessage(error ?? {}) ?? fallback
}

let cachedToken = null

function expiresAt(token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(payload)).exp * 1000
  } catch {
    return 0
  }
}

export async function getAccessToken() {
  if (cachedToken && expiresAt(cachedToken) - Date.now() > 60000) return cachedToken
  const { data } = await authClient.token()
  cachedToken = data?.token ?? data?.session?.token ?? null
  return cachedToken
}

export function forgetAccessToken() {
  cachedToken = null
}

async function callAuth(action, fallback) {
  let result
  try {
    result = await action()
  } catch (error) {
    throw Object.assign(new Error(messageFor(error, fallback), { cause: error }), { code: error?.code })
  }
  if (result?.error) throw Object.assign(new Error(messageFor(result.error, fallback)), { code: result.error.code })
  return result?.data
}

async function startFreshSession(action, fallback) {
  const data = await callAuth(action, fallback)
  forgetAccessToken()
  queryClient.clear()
  return data
}

export function signIn(email, password) {
  return startFreshSession(() => authClient.signIn.email({ email, password }), 'Sign-in failed. Try again in a moment.')
}

export function signInWithGoogle(redirectTo) {
  const target = safeRedirectPath(redirectTo)
  const errorCallbackURL = new URL(window.location.pathname, window.location.origin)
  if (redirectTo) errorCallbackURL.searchParams.set('redirectTo', target)
  return callAuth(
    () => authClient.signIn.social({
      provider: 'google',
      callbackURL: new URL(target, window.location.origin).href,
      errorCallbackURL: errorCallbackURL.href,
    }),
    'Google sign-in could not start. Try again.',
  )
}

const unverifiedEmailCodes = ['EMAIL_NOT_VERIFIED', 'email_not_confirmed']

export const isUnverifiedEmail = error => unverifiedEmailCodes.includes(error.code)

// Every signed-in account with an unverified email goes to the code page, in any tab or browser. The server refuses
// unverified accounts too, so this only decides where the person lands.
export function needsEmailCode(user) {
  return Boolean(user && !user.emailVerified)
}

export function sendEmailCode(email) {
  return callAuth(
    () => authClient.emailOtp.sendVerificationOtp({ email, type: 'email-verification' }),
    'The code could not be sent. Try again in a moment.',
  )
}

export async function verifyEmailCode(email, otp) {
  await startFreshSession(() => authClient.emailOtp.verifyEmail({ email, otp }), 'The code could not be checked. Try again.')
}

// Resolves to true when Neon Auth already emailed a code (see signUpSentCode).
export async function signUp({ name, email, password }) {
  const data = await startFreshSession(
    () => authClient.signUp.email({ name, email, password }),
    'The account could not be created. If you already have one, log in or reset your password.',
  )
  return signUpSentCode(data)
}

export function signOut() {
  return startFreshSession(() => authClient.signOut(), 'Log out failed. Try again in a moment.')
}

export function requestPasswordReset(email) {
  return callAuth(
    () => authClient.requestPasswordReset({ email, redirectTo: `${window.location.origin}/reset-password` }),
    'The reset email could not be sent. Try again.',
  )
}

export function resetPassword(token, newPassword) {
  return callAuth(
    () => authClient.resetPassword({ token, newPassword }),
    'This reset link has expired or was already used. Ask for a new one.',
  )
}
