import type { ForumRow } from '@souspli/shell/chrome/forum.js'

/** Where to write if a report cannot be sent from the app. */
export const REPORT_TO = 'security@souspli.org'

export const REASONS = ['Spam or a scam', 'Harassment or threats', 'Sexual content', 'Illegal content', 'Bad manners, vulgar or off topic', 'Something else'] as const

export const kindOf = (r: ForumRow): 'comment' | 'post' => (r.type === 'comment' ? 'comment' : 'post')
