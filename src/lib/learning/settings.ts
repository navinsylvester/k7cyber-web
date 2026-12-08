import 'server-only'
import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { isDeployed } from '@/lib/env'
import { forget, memo } from '@/lib/support/memo'

import { DEFAULT_LEARNING_SETTINGS, normaliseLearningSettings, type LearningSettings } from './model'

/* The global `learning-settings`, read with a short memo; callers have passed the session helpers, so access is overridden. */

const KEY = 'settings:learning'

export const getLearningSettings = (): Promise<LearningSettings> =>
  memo(KEY, 30_000, async () => {
    try {
      const payload = await getPayload({ config: configPromise })
      const g = (await payload.findGlobal({ slug: 'learning-settings', depth: 0, overrideAccess: true })) as unknown as Record<string, unknown>
      return normaliseLearningSettings(g)
    } catch (e) {
      console.error(`[learning settings] read failed: ${(e as Error).message}`)
      return DEFAULT_LEARNING_SETTINGS
    }
  })

export const saveLearningSettings = async (s: LearningSettings): Promise<void> => {
  const payload = await getPayload({ config: configPromise })
  await payload.updateGlobal({
    slug: 'learning-settings',
    overrideAccess: true,
    data: {
      staff: s.staff.map((m) => ({ email: m.email, name: m.name, roles: m.roles })),
      devStaffPass: s.devStaffPass,
      departments: s.departments.map((name) => ({ name })),
      dueSoonDays: s.dueSoonDays,
      newJoinerDays: s.newJoinerDays,
      notifyManagers: s.notifyManagers,
      emailEnabled: s.emailEnabled,
      training: { ...s.training },
      certificates: { ...s.certificates, reminderDays: s.certificates.reminderDays.map((days) => ({ days })) },
    } as never,
  })
  forget(KEY)
}

/** On in development; in production only with LEARNING_PORTAL_ENABLED=1 (decision 10). */
export const learningPortalEnabled = (): boolean => process.env.LEARNING_PORTAL_ENABLED === '1' || (!isDeployed() && process.env.LEARNING_PORTAL_ENABLED !== '0')
