import type { LetterCredential } from './api.js'

/** A verdict in words. What is proved is said plainly, and so is what is not:
 *  a proof names no person. */
export function credentialWords(v: LetterCredential): string {
  if (v.status !== 'verified') return v.status === 'invalid' ? `✗ The proof it carries failed the check: ${v.reason}.` : `The proof it carries cannot be checked here: ${v.reason}.`
  const p = v.proof
  const claims = [
    ...(p.minAge !== undefined ? [`aged ${p.minAge} or over`] : []),
    ...(p.nationalityIn?.length ? [`a citizen of ${p.nationalityIn.length === 1 ? p.nationalityIn[0] : `one of ${p.nationalityIn.join(', ')}`}`] : [])
  ]
  const day = new Date(p.provedAt * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  return `✓ Passport proof, checked on this phone: the signer holds a valid passport${claims.length ? ` and is ${claims.join(' and ')}` : ''}, as of ${day}. Passports: ${p.anchor}.`
}
