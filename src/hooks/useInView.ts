import { useEffect, useRef, useState } from 'react'

/**
 * Watch an element and report when it first enters the viewport (plus an
 * optional margin). Comment subtrees use this to defer their item fetches
 * until they are actually about to be read, so a deep Hacker News thread does
 * not fire hundreds of requests on open. Once seen, the element stays "in
 * view" so nothing is torn down when it scrolls away.
 */
export function useInView<T extends Element>(rootMargin = '700px 0px') {
  const ref = useRef<T | null>(null)
  const [inView, setInView] = useState(false)

  useEffect(() => {
    if (inView) return
    const node = ref.current
    if (!node) return

    // No observer (very old browser / test env): just load eagerly.
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true)
          observer.disconnect()
        }
      },
      { rootMargin },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [inView, rootMargin])

  return { ref, inView }
}
