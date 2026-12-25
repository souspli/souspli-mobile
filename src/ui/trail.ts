import type { ForumRoute } from '@souspli/shell/chrome/forum.js'

export type Place = { tab: 'you' } | { tab: 'letters'; open?: string; replies?: string } | { tab: 'forum'; route: ForumRoute }

export const HOME: Place = { tab: 'forum', route: { page: 'top' } }

const same = (a: Place, b: Place): boolean => JSON.stringify(a) === JSON.stringify(b)

/** Where Back goes.
 *
 *  Not a history of every screen: a list, the You tab and the front page are
 *  places of their own, one step from the front page however you got there.
 *  Only a post, the submit form, an open letter and a letter's replies lie on
 *  top of where they were opened from. */
export class Trail {
  private places: Place[] = [HOME]

  get here(): Place {
    return this.places.at(-1)!
  }

  go(next: Place): void {
    if (same(next, this.here)) return
    const onTop = (next.tab === 'forum' && (next.route.page === 'item' || next.route.page === 'submit')) || (next.tab === 'letters' && (next.open !== undefined || next.replies !== undefined))
    if (onTop) this.places.push(next)
    else this.places = same(next, HOME) ? [HOME] : [HOME, next]
  }

  /** The place before this one, or null at the front page: time to leave. */
  back(): Place | null {
    if (this.places.length === 1) return null
    this.places.pop()
    return this.here
  }
}
