import { lazy, Suspense, useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { TopNav } from './components/TopNav'
import { ScrollRail } from './components/ScrollRail'
import { FeedPage } from './pages/FeedPage'
import { StoryPage } from './pages/StoryPage'
import { WallBackdrop, wallIsPhoto } from './components/WallBackdrop'
import { usePrefs } from './hooks/PrefsContext'
import { usePrefersReducedTransparency } from './hooks/useMediaQuery'
import { useApplyTheme } from './hooks/useTheme'

// Settings and the liquid-glass back-to-top are not needed for first paint.
// Splitting them keeps `simple-liquid-glass` out of the initial JS bundle.
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })),
)
const BackToTop = lazy(() =>
  import('./components/BackToTop').then((module) => ({ default: module.BackToTop })),
)

function DefaultFeedRedirect() {
  const { prefs } = usePrefs()
  return <Navigate to={`/feed/${prefs.defaultFeed}`} replace />
}

function NotFoundPage() {
  return (
    <section className="notfound">
      <h2>Nothing here</h2>
      <p>
        That page does not exist. <a href="/">Back to the feed</a>
      </p>
    </section>
  )
}

/** Mount the (glass) back-to-top only once the reader has scrolled a little. */
function DeferredBackToTop() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (ready) return
    const onScroll = () => {
      if (window.scrollY > 240) setReady(true)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => window.removeEventListener('scroll', onScroll)
  }, [ready])

  if (!ready) return null
  return (
    <Suspense fallback={null}>
      <BackToTop />
    </Suspense>
  )
}

function SettingsFallback() {
  return (
    <div className="settings-wrap" role="status" aria-label="Loading settings">
      <div className="skeleton skeleton-title" style={{ width: '32%', height: 30 }} />
      <div className="skeleton skeleton-meta" style={{ width: '64%', marginTop: 18 }} />
      <div className="settings-panel-skeleton" />
    </div>
  )
}

export function App() {
  useApplyTheme()
  const { prefs } = usePrefs()
  const reducedTransparency = usePrefersReducedTransparency()
  const photo = wallIsPhoto(prefs.wall) && !reducedTransparency
  return (
    <div className={photo ? 'app-shell has-wall' : 'app-shell'}>
      <WallBackdrop />
      <div className="app-backdrop" aria-hidden="true" />
      <TopNav />
      <main className="page" id="main">
        <Routes>
          <Route path="/" element={<DefaultFeedRedirect />} />
          <Route path="/feed/:feed" element={<FeedPage />} />
          <Route path="/story/:id" element={<StoryPage />} />
          <Route
            path="/settings"
            element={
              <Suspense fallback={<SettingsFallback />}>
                <SettingsPage />
              </Suspense>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      <ScrollRail />
      <DeferredBackToTop />
    </div>
  )
}
