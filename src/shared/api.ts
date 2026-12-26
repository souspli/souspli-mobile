// What the interface may ask of the core worker, and what comes back. Plain
// data only: it crosses a postMessage.

import type { RelayStatus } from '@souspli/shell/nostr/index.js'

type Out = Promise<Record<string, unknown>>

/** A letter in the list. The title and type are what the letter says of itself. */
export interface LetterRow {
  envelopeHash: string
  title: string | null
  type: string
  authorScheme: string
  authorKey: string
  /** Your own name for whoever signed it, if you gave one. */
  petname: string | null
  /** Written so that only its readers can open it. */
  sealed: boolean
  received: number
  read: boolean
}

/** An admitted letter, taken apart for the container to show. */
export interface LetterOpen {
  header: LetterRow
  /** The letter's program. Untrusted: it runs only in the container. */
  html: Uint8Array
  /** What the program is given to draw from. */
  args: { type: string; args: unknown; attachments: { name: string; mime: string; size: number }[]; mode: 'view' }
  attachments: { name: string; mime: string; bytes: Uint8Array }[]
  /** The letter this one says it replies to. Its claim: nothing checks it.
   *  `held` is whether that letter is on this phone, and `title` is that
   *  letter's own, when it is. */
  replyTo: { envelopeHash: string; held: boolean; title: string | null; type: string | null } | null
  /** How many letters on this phone say they reply to this one. */
  replies: number
  /** Whether the letter's type carries something this app can vouch for:
   *  'checkable' — ask letterCredential; 'not-here' — it does, but only the
   *  desktop app can check it so far; null — it carries nothing of the kind. */
  credential: 'checkable' | 'not-here' | null
}

/** One of the forums joined on this phone. */
export interface ForumListed {
  root: string
  name: string | null
  /** The passport rule in words, or null. */
  requires: string | null
}

/** A forum an invitation leads to. */
export interface ForumInvited extends ForumListed {
  purpose: string | null
  members: number | null
  joined: boolean
}

/** What a proof must show to join the forum, and what it must be made for. */
export interface ForumAdmission {
  root: string
  /** The rule in words. */
  requires: string
  scope: string
  address: string
  minAge?: number
  nationalityIn?: string[]
}

/** What this phone concluded about the passport proof a letter carries. */
export type LetterCredential =
  | { status: 'verified'; proof: { minAge?: number; nationalityIn?: string[]; scope: string; provedAt: number; anchor: string } }
  | { status: 'invalid' | 'unverifiable'; reason: string }

export interface CoreApi {
  /** Open the library as this identity. Everything below needs it. */
  boot(secretHex: string): Promise<{ address: string }>
  /** A new private key, as hex. Not kept: the platform's key store keeps it. */
  newSecret(): Promise<string>
  /** A private key from what someone typed: the key itself, or a phrase. */
  readSecret(typed: string, account: number): Promise<{ secretHex: string; address: string } | { error: string }>
  forumState(): Out
  /** `invited`: a forum reached by invitation, in place of the one built in. */
  forumJoin(name: string, invited?: string): Out
  /** What an invitation leads to, before joining. Connects to the relay if the forum's letter is not here. */
  forumInvited(invitation: string): Promise<ForumInvited | { error: string }>
  /** Show another of the joined forums. */
  forumSwitch(root: string): Out
  forumLeave(root: string): Out
  /** What the forum asks of someone joining when it admits by passport proof; null when a name is enough. */
  forumAdmission(invited?: string): Promise<ForumAdmission | { error: string } | null>
  /** Joins with a proof made on this phone (ui/prove.ts). Nothing is published unless this phone would itself accept the proof. */
  forumJoinWithProof(name: string, proofPackage: unknown, invited?: string): Out
  forumFront(sort: 'top' | 'new'): Out
  forumItem(envelopeHash: string): Out
  forumSubmit(input: Record<string, unknown>): Out
  /** Your own post or comment: off the relay, then off this phone. */
  forumDelete(envelopeHash: string): Out
  /** Tell the people who run the forum, in a letter only they can open. */
  forumReport(envelopeHash: string, reason: string, note: string): Out
  forumLink(envelopeHash: string): Promise<string | null>
  setForumName(name: string): Out
  vote(envelopeHash: string, dir: 1 | -1 | 0): Out
  /** Whoever signed this letter. On this phone only, and nobody is told. */
  blockAuthor(envelopeHash: string, name: string): Out
  unblockAuthor(scheme: string, key: string): Promise<void>
  hideLetter(envelopeHash: string): Out
  showHiddenLetters(): Promise<void>
  blockList(): Promise<{ authors: { scheme: string; key: string; name: string }[]; hiddenLetters: number }>
  /** Whether posts with offensive words are folded. They are never posted from here. */
  wordFilter(): Promise<boolean>
  setWordFilter(on: boolean): Promise<void>
  /** The letters on this phone that are not part of the forum, newest first. */
  letters(): Promise<LetterRow[]>
  /** Check a letter from a file and keep it. `envelopeHash` when it was let in. */
  letterAdd(raw: Uint8Array): Out
  letterOpen(envelopeHash: string): Promise<LetterOpen | { error: string }>
  /** The letters on this phone that say they reply to this one, newest first.
   *  The list does not show them: a reply is kept under what it replies to. */
  /** Checks the proof a letter carries, which takes a few seconds the first
   *  time. Null when the letter carries none. */
  letterCredential(envelopeHash: string): Promise<LetterCredential | null>
  letterReplies(envelopeHash: string): Promise<LetterRow[]>
  relays(): Promise<RelayStatus[]>
  /** Every host this app itself has reason to reach: its relays. */
  relayHosts(): Promise<string[]>
  /** The app is in front again after being away: sockets may be dead. */
  reconnect(): Promise<void>
}

export type Method = keyof CoreApi

export interface Call {
  id: number
  method: Method
  args: unknown[]
}

export type FromWorker =
  | { id: number; ok: unknown }
  | { id: number; error: string }
  /** Something in the library changed. */
  | { event: 'changed' }
  /** A relay connected or went away. */
  | { event: 'relays'; relays: RelayStatus[] }
