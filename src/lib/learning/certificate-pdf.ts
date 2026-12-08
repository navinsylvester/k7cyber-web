import 'server-only'
import { PDFDocument } from 'pdf-lib'

import { certificateKit as K, type CertificateKitCtx } from '@/lib/partner/certificate-pdf'

import type { LCertificate, LearningCertSettings } from './model'

/* The employee certificate as a PDF (decision 4): the partner certificate's sheet (section 10 P33: A4 landscape on paper, Archivo
   and Plex Mono, the hairline frame with its tab on the 7's 24.5°, the K7 mark, the pixel beside the number, the QR) with the
   learning portal's words: the person and their department, the course and its track, the score and band when there was a
   test, the validity or *No expiry*, and the verification page, which is for signed-in K7 staff. */

export const renderLearningCertificate = async (o: { certificate: LCertificate; verifyUrl: string; settings: LearningCertSettings }): Promise<Uint8Array> => {
  const { certificate: cert, verifyUrl, settings } = o
  const doc = await PDFDocument.create()
  doc.setTitle(`${cert.number} · ${cert.courseTitle} · K7 Learning`)
  doc.setAuthor(settings.issuer)
  doc.setSubject(`${cert.personName}, ${cert.courseTitle}`)
  doc.setProducer('K7 learning portal')
  doc.setCreator('K7 learning portal')
  const page = doc.addPage([K.W, K.H])
  const f = await K.loadFonts(doc)
  const c: CertificateKitCtx = { page, f }
  const { W, H, M } = K

  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: K.PAPER })
  page.drawRectangle({ x: M, y: M, width: W - 2 * M, height: H - 2 * M, borderColor: K.LINE, borderWidth: 1 })
  K.tab(c, 'Certificate of completion · K7 Learning', M, M + 1)
  K.mark(c, W - M - 150, M + 18, 34)

  const left = M + 36
  const right = W - M - 36
  const width = right - left

  K.label(c, 'This certifies that', left, 128)
  const nameSize = K.fitSize(f.semibold, cert.personName, 38, width)
  K.text(c, cert.personName, left - 1, 128 + nameSize + 10, f.semibold, nameSize)
  const of = [cert.department, 'K7 Computing'].filter(Boolean).join(', ')
  K.text(c, of, left, 200, f.regular, 15, K.MUTED)
  K.label(c, cert.score !== null ? `has passed the ${cert.trackName || 'learning'} course` : `has completed the ${cert.trackName || 'learning'} course`, left, 246)
  const title = K.wrap(f.medium, cert.courseTitle, 26, width, 2)
  title.forEach((ln, i) => K.text(c, ln, left, 246 + 32 + i * 31, f.medium, 26))
  const facts = 246 + 32 + title.length * 31 + 22
  const cols: [string, string][] = [
    [cert.score !== null ? 'Score' : 'Assessment', cert.score !== null ? `${cert.score}% · ${cert.band || 'Pass'}` : 'Modules completed'],
    [cert.score !== null ? 'Passed on' : 'Completed on', K.dmy(cert.issuedAt)],
    ['Valid to', cert.expiresAt ? K.dmy(cert.expiresAt) : 'No expiry'],
    ['Course version', `v${cert.courseVersion || 1}`],
  ]
  cols.forEach(([k, v], i) => {
    const x = left + i * 150
    K.label(c, k, x, facts)
    K.text(c, v, x, facts + 20, f.mono, 12.5)
  })
  K.rule(c, left, facts + 34, right)

  const footTop = H - M - 118
  K.qr(c, verifyUrl, left, footTop, 84)
  K.label(c, 'Certificate number', left + 100, footTop + 8)
  const nw = K.text(c, cert.number, left + 100, footTop + 8 + 26, f.mono, 20)
  page.drawRectangle({ x: left + 100 + nw + 10, y: H - (footTop + 8 + 26) + 2, width: 8, height: 8, color: K.SIGNAL })
  K.label(c, 'Verify at (K7 staff)', left + 100, footTop + 58)
  const url = verifyUrl.replace(/^https?:\/\//, '')
  K.text(c, url, left + 100, footTop + 72, f.mono, K.fitSize(f.mono, url, 9.5, 300, 7), K.MUTED)

  const sigLeft = right - 220
  K.rule(c, sigLeft, footTop + 52, right, K.INK)
  K.text(c, 'Learning & Development', sigLeft, footTop + 68, f.medium, 11.5)
  K.text(c, settings.issuer, sigLeft, footTop + 82, f.regular, 9.5, K.MUTED)

  K.label(c, `${settings.issuer} · Chennai, India · internal certificate`, left, H - M - 14)
  return doc.save()
}
