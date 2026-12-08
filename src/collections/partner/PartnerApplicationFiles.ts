import type { CollectionConfig } from 'payload'
import path from 'path'
import { fileURLToPath } from 'url'

import { roleAccess } from '../../access/roles'
import { maxUpload } from '../uploadLimit'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/* What an applicant attaches to a partner application (tester round, 2026-12-07): the certificate of incorporation, the GST
   registration, anything a Channel Manager asks for in a clarification. Uploaded on the join flow's last step while the
   application is a draft or sent back, stored outside public/ under uploads/partner-applications (git-ignored), served only
   through the K7 application sheet's route to Channel Managers. Written by src/lib/partner/registration.ts only. */
export const APPLICATION_FILE_MIME = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip', 'application/x-zip-compressed']
export const APPLICATION_FILE_MAX = 10 * 1024 * 1024
/** At most this many documents on one application. */
export const APPLICATION_FILE_COUNT = 10

export const PartnerApplicationFiles: CollectionConfig = {
  slug: 'partner-application-files',
  labels: { singular: 'Application document', plural: 'Application documents' },
  access: { create: () => false, delete: roleAccess('admin'), read: roleAccess('admin'), update: () => false },
  admin: { group: 'Partner portal', description: 'Supporting documents on partner applications, up to 10 MB each, written by the portal; served only through the K7 application sheet.' },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'applicationId', type: 'text', index: true, admin: { width: '34%', description: 'The partner-applications row.' } },
        { name: 'uploadedBy', type: 'text', admin: { width: '33%' } },
        { name: 'label', type: 'text', admin: { width: '33%', description: 'What it is, in the applicant’s words.' } },
      ],
    },
  ],
  hooks: { beforeValidate: [maxUpload(APPLICATION_FILE_MAX)] },
  upload: {
    staticDir: path.resolve(dirname, '../../../uploads/partner-applications'),
    mimeTypes: APPLICATION_FILE_MIME,
    disableLocalStorage: false,
    crop: false,
    focalPoint: false,
  },
}
