import { memo, useCallback, useState } from 'react'
import type { Ref } from 'react'
import { useCachedItem } from '../hooks/useFeedStories'
import { useInView } from '../hooks/useInView'
import { ageStamp, hnItemUrl, timeFull } from '../lib/format'
import { sanitizeHtml } from '../lib/html'

/** Past this depth the connector keeps a fixed indent so threads stay readable. */
const DEEP_DEPTH = 6

export interface CommentNodeProps {
  id: number
  depth?: number
}

function deepClass(depth: number): string {
  return depth >= DEEP_DEPTH ? ' comment--deep' : ''
}

/**
 * Placeholder shown while a comment's item is still in flight. It mirrors the
 * real shape (author line, then a few text lines) so the list does not jump
 * when the text arrives — and, crucially, never flashes "[removed]".
 * The shimmer only animates once the node is about to be read, so an expanded
 * thread with hundreds of off-screen replies stays cheap.
 */
function CommentSkeleton({
  depth,
  innerRef,
  active,
}: {
  depth: number
  innerRef: Ref<HTMLLIElement>
  active: boolean
}) {
  const bar = active ? 'skeleton skeleton-line' : 'skeleton skeleton-line skeleton--static'
  return (
    <li ref={innerRef} className={`comment comment--loading${deepClass(depth)}`} aria-hidden="true">
      <div className="comment-skeleton-head">
        <span className={active ? 'skeleton skeleton-author' : 'skeleton skeleton-author skeleton--static'} />
        <span className={active ? 'skeleton skeleton-time' : 'skeleton skeleton-time skeleton--static'} />
      </div>
      <span className={bar} style={{ width: '94%' }} />
      <span className={bar} style={{ width: '83%' }} />
      <span className={bar} style={{ width: '51%' }} />
    </li>
  )
}

/**
 * One comment and its replies, nested the way Hacker News shows them. Replies
 * open by default; a node only fires its own fetch once it scrolls near the
 * viewport, so deep threads stream in instead of blocking on hundreds of
 * requests at once. Each node owns its query and reads through the shared item
 * cache primed by the feed.
 */
export const CommentNode = memo(function CommentNode({ id, depth = 0 }: CommentNodeProps) {
  const { ref, inView } = useInView<HTMLLIElement>()
  // Fetch a comment only as it nears the viewport (with a generous margin), so
  // a 164-comment thread loads the visible slice instead of all of it at once.
  const query = useCachedItem(id, inView)
  const [open, setOpen] = useState(true)
  const toggle = useCallback(() => setOpen((value) => !value), [])
  const item = query.data

  if (query.isError) {
    return (
      <li ref={ref} className={`comment${deepClass(depth)}`}>
        <p className="comment-error">
          Comment did not arrive.
          <button className="comment-retry" onClick={() => void query.refetch()}>
            Try again
          </button>
        </p>
      </li>
    )
  }

  if (query.isPending) {
    return <CommentSkeleton depth={depth} innerRef={ref} active={inView} />
  }

  const removed = !item || item.deleted === true
  const dead = item?.dead === true
  const kidIds = item?.kids ?? []
  const text = removed ? '' : sanitizeHtml(item?.text)
  const hasKids = kidIds.length > 0

  return (
    <li ref={ref} className={`comment${deepClass(depth)}`}>
      <div className="comment-head">
        {hasKids ? (
          <button
            className="collapse"
            aria-expanded={open}
            aria-label={open ? 'Collapse replies' : 'Expand replies'}
            onClick={toggle}
          >
            <span className="glyph" aria-hidden="true">
              ▾
            </span>
          </button>
        ) : null}

        {removed ? (
          <span className="comment-author is-dead">[removed]</span>
        ) : (
          <>
            <span className={`comment-author${dead ? ' is-dead' : ''}`}>
              {item?.by ?? '[unnamed]'}
            </span>
            {item?.time ? (
              <a
                className="comment-time"
                href={hnItemUrl(item.id)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <time dateTime={timeFull(item.time)}>{ageStamp(item.time)} ago</time>
              </a>
            ) : null}
          </>
        )}
      </div>

      {removed ? (
        <div className="hn-text comment-body is-dead">[comment removed]</div>
      ) : text ? (
        <div
          className={`hn-text comment-body${dead ? ' is-dead' : ''}`}
          dangerouslySetInnerHTML={{ __html: text }}
        />
      ) : (
        <div className="hn-text comment-body is-dead">[no text]</div>
      )}

      {hasKids && !open ? (
        <button className="comment-thread-action" aria-expanded={false} onClick={toggle}>
          <span className="glyph" aria-hidden="true">
            ▾
          </span>
          {kidIds.length} {kidIds.length === 1 ? 'reply' : 'replies'}
        </button>
      ) : null}

      {hasKids && open ? (
        <ul className="comment-list comment-list--nested">
          {kidIds.map((kid) => (
            <CommentNode key={kid} id={kid} depth={depth + 1} />
          ))}
        </ul>
      ) : null}
    </li>
  )
})

export interface CommentListProps {
  kids: readonly number[]
}

export function CommentList({ kids }: CommentListProps) {
  if (kids.length === 0) {
    return <p className="no-comments">No comments yet.</p>
  }
  return (
    <ul className="comment-list">
      {kids.map((kid) => (
        <CommentNode key={kid} id={kid} />
      ))}
    </ul>
  )
}
