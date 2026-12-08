import { isDeployed } from '@/lib/env'

/* The learning portal's test code door (01-build-plan.md decision 11, 2026-12-08): for testing only, a one-time code opens
   /learning for the addresses the server's operator lists in LEARNING_CODE_DOOR, comma-separated, `*` standing for any run of
   characters before the @ (`lp-test-*@k7computing.com, someone@k7computing.com`). It exists because the Microsoft door only knows
   the k7support.onmicrosoft.com tenant: a tester without an account there, and the LP-TEST people placed under each tester, have no
   other way in. The session it makes is of its own kind (`learner`), which counts under /learning and nowhere else. Never on a
   deployment; empty or unset, the door is shut. Pure, so the address rule is tested without a server. */

export const LEARNING_OTP_PURPOSE = 'learning-sign-in' as const
export const LEARNING_OTP_COOKIE = 'k7-learning-otp'
export const LEARNING_DEVCODE_COOKIE = 'k7-learning-devcode'

const norm = (v: string): string => v.trim().toLowerCase()

/** The listed addresses and patterns; anything that is not an address or a pattern of one is dropped. */
export const codeDoorPatterns = (raw: string | undefined = process.env.LEARNING_CODE_DOOR): string[] =>
  (raw ?? '')
    .split(/[,\s]+/)
    .map(norm)
    .filter((p) => /^[a-z0-9._%+*-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(p))

const toRegex = (p: string): RegExp => new RegExp(`^${p.split('*').map((x) => x.replace(/[.+%-]/g, '\\$&')).join('[^@]*')}$`)

/** Whether an address is on the list. A `*` never crosses the @, so `lp-test-*@k7computing.com` cannot match another domain. */
export const codeDoorMatches = (email: string, patterns: string[]): boolean => {
  const e = norm(email)
  return !!e && patterns.some((p) => toRegex(p).test(e))
}

/** Open on the developer's machine and the testers' build when the list has an entry; shut on a deployment whatever it says. */
export const codeDoorOpen = (env: NodeJS.ProcessEnv = process.env): boolean => !isDeployed(env) && codeDoorPatterns(env.LEARNING_CODE_DOOR ?? '').length > 0

/** The door lets this address in: open, and the address listed. Checked when the code is asked for, when it is used, and on every
    request of a `learner` session, so taking an address off the list (or the door off) ends its sessions at once. */
export const codeDoorAllows = (email: string, env: NodeJS.ProcessEnv = process.env): boolean => codeDoorOpen(env) && codeDoorMatches(email, codeDoorPatterns(env.LEARNING_CODE_DOOR ?? ''))
