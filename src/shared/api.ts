// What the interface may ask of the core worker, and what comes back. Plain
// data only: it crosses a postMessage.

import type { RelayStatus } from '@souspli/shell/nostr/index.js'

type Out = Promise<Record<string, unknown>>

export interface CoreApi {
  /** Open the library as this identity. Everything below needs it. */
  boot(secretHex: string): Promise<{ address: string }>
  /** A new private key, as hex. Not kept: the platform's key store keeps it. */
  newSecret(): Promise<string>
  /** A private key from what someone typed: the key itself, or a phrase. */
  readSecret(typed: string, account: number): Promise<{ secretHex: string; address: string } | { error: string }>
  forumState(): Out
  forumJoin(name: string): Out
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
  relays(): Promise<RelayStatus[]>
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
