// Plik: /src/App.jsx

import React, { useState, useRef, useCallback, Suspense, lazy } from 'react';
import { AnimatePresence } from 'framer-motion';

// Critical components - load immediately
import Hero from './components/Hero/Hero';
import Preloader from './components/Preloader/Preloader';
import Header from './components/Header/Header';
import WaveMenu from './components/WaveMenu/WaveMenu';
import PixelCursor from './components/PixelCursor/PixelCursor';
import SmoothScroll from './components/SmoothScroll/SmoothScroll';
import FanBanner from './components/FanBanner/FanBanner';
import GridOverlay from './components/GridOverlay/GridOverlay';
// import NoiseOverlay from './components/NoiseOverlay/NoiseOverlay'; // DISABLED
import useAdaptiveFavicon from './hooks/useAdaptiveFavicon';
import StorySection from './story/StorySection';
import { useStoryVh } from './story/useStoryScroll';

// Lazy-loaded components - load when needed (below the fold)
const NotFound = lazy(() => import('./components/NotFound/NotFound'));

import { PerformanceProvider } from './context/PerformanceContext';

function App() {
  const path = window.location.pathname;
  const isHome = path === '/' || path === '/index.html';

  return (
    <PerformanceProvider>
      {isHome ? (
        <HomePage />
      ) : (
        <Suspense fallback={null}>
          <NotFound />
        </Suspense>
      )}
      <FanBanner />
      <GridOverlay />
    </PerformanceProvider>
  );
}

function HomePage() {
  const [isLoading, setIsLoading] = useState(true);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // One scroll clock for the whole story (scroll position in vh)
  const storyVh = useStoryVh();

  // === ADAPTIVE FAVICON ===
  useAdaptiveFavicon();

  // === SECTION REFS FOR DYNAMIC NAVIGATION ===
  const heroRef = useRef(null);
  const storyRef = useRef(null);

  const openMenu = useCallback(() => setIsMenuOpen(true), []);
  const closeMenu = useCallback(() => setIsMenuOpen(false), []);

  // === ASSET PRELOADING ===
  React.useEffect(() => {
    // Code Splitting Preload
    import('./story/StoryCanvas');
  }, []);

  const handlePreloaderComplete = useCallback(() => {
    setIsLoading(false);
  }, []);

  return (
    <>
      {/* bitmap cursor (mouse only) */}
      <PixelCursor />
      <SmoothScroll />

      {/* NOISE OVERLAY - DISABLED
       <NoiseOverlay />
      */}

      {/* UNIFIED PRELOADER */}
      <AnimatePresence>
        {isLoading && <Preloader onComplete={handlePreloaderComplete} />}
      </AnimatePresence>

      {/* MAIN CONTENT */}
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
          <StorySection ref={storyRef} storyVh={storyVh} startAnimation={!isLoading} />
        </main>
      </>
    </>
  );
}

export default App;
