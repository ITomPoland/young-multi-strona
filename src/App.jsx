import React, { useState, useRef, useCallback, Suspense, lazy } from 'react';
import { AnimatePresence } from 'framer-motion';

import Hero from './components/Hero/Hero';
import Preloader from './components/Preloader/Preloader';
import Header from './components/Header/Header';
import WaveMenu from './components/WaveMenu/WaveMenu';
import PixelCursor from './components/PixelCursor/PixelCursor';
import SmoothScroll from './components/SmoothScroll/SmoothScroll';
import GridOverlay from './components/GridOverlay/GridOverlay';
import StoryErrorBoundary from './components/ErrorBoundary/StoryErrorBoundary';
import useAdaptiveFavicon from './hooks/useAdaptiveFavicon';
import StorySection from './story/StorySection';
import { useStoryVh } from './story/useStoryScroll';
import { LanguageProvider, useLanguage } from './i18n/LanguageContext';

// the 404 page is its own chunk
const NotFound = lazy(() => import('./components/NotFound/NotFound'));

import { PerformanceProvider } from './context/PerformanceContext';

function AppRoutes() {
  const { isHome } = useLanguage();

  return (
    <>
      <PixelCursor />
      {isHome ? (
        <HomePage />
      ) : (
        <Suspense fallback={null}>
          <NotFound />
        </Suspense>
      )}
      <GridOverlay />
    </>
  );
}

function App() {
  return (
    <LanguageProvider>
      <PerformanceProvider>
        <AppRoutes />
      </PerformanceProvider>
    </LanguageProvider>
  );
}

function HomePage() {
  const [isLoading, setIsLoading] = useState(true);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // One scroll clock for the whole story (scroll position in vh)
  const storyVh = useStoryVh();

  useAdaptiveFavicon();

  const heroRef = useRef(null);
  const storyRef = useRef(null);

  const openMenu = useCallback(() => setIsMenuOpen(true), []);
  const closeMenu = useCallback(() => setIsMenuOpen(false), []);

  // start fetching the story canvas chunk while the preloader runs
  React.useEffect(() => {
    import('./story/StoryCanvas');
  }, []);

  const handlePreloaderComplete = useCallback(() => {
    setIsLoading(false);
  }, []);

  return (
    <>
      <SmoothScroll />

      <AnimatePresence>
        {isLoading && <Preloader onComplete={handlePreloaderComplete} />}
      </AnimatePresence>

      <>
        <Header
          onMenuClick={openMenu}
          onCloseClick={closeMenu}
          isMenuOpen={isMenuOpen}
          startAnimation={!isLoading}
        />

        {/* the menu: a wave out of the hamburger */}
        <WaveMenu isOpen={isMenuOpen} onClose={closeMenu} />

        <main>
          <Hero ref={heroRef} />
          <StoryErrorBoundary>
            <StorySection ref={storyRef} storyVh={storyVh} startAnimation={!isLoading} />
          </StoryErrorBoundary>
        </main>
      </>
    </>
  );
}

export default App;
