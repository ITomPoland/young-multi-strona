import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import './Preloader.css';
import logoWhite from '../../assets/logoyflbiale.avif?format=webp';
import { whenStoryReady } from '../../story/storyReady';

const containerVariants = {
  initial: { opacity: 1 },
  exit: {
    opacity: 1,
    transition: { staggerChildren: 0.1, delayChildren: 0.2 }
  }
};

const blindVariants = {
  initial: { scaleY: 1 },
  exit: {
    scaleY: 0,
    transition: {
      duration: 0.9,
      ease: [0.76, 0, 0.24, 1]
    }
  }
};

// Logo moves up WITH the middle blind
const logoExitVariant = {
  initial: { y: 0, opacity: 1 },
  animate: { y: 0, opacity: 1 },
  exit: {
    y: '-120vh',
    opacity: 1,
    transition: {
      duration: 0.9,
      delay: 0.3,
      ease: [0.76, 0, 0.24, 1]
    }
  }
};

function Preloader({ onComplete }) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let isCancelled = false;
    let progressInterval;

    const runSequence = async () => {
      window.scrollTo(0, 0);
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';

      // Fast progress tween (~1.05 s); lift as soon as Hero + fonts are ready instead of
      // stalling at 94% for S6-S8 3D models (those warm progressively in the background).
      const duration = 1050;
      const start = Date.now();
      let ready = false;

      progressInterval = setInterval(() => {
        if (isCancelled) return;
        const elapsed = Date.now() - start;
        const p = Math.min((elapsed / duration) * 100, ready ? 100 : 94);
        setProgress(p);
        if (p >= 100) clearInterval(progressInterval);
      }, 30);

      await Promise.all([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, duration)),
        whenStoryReady().then(() => {
          ready = true;
        })
      ]);

      if (isCancelled) return;

      clearInterval(progressInterval);
      setProgress(100);

      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
      window.scrollTo(0, 0);

      if (onComplete) onComplete();
    };

    runSequence();

    return () => {
      isCancelled = true;
      if (progressInterval) clearInterval(progressInterval);
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
    };
  }, [onComplete]);

  return (
    <motion.div
      className="preloader-container"
      variants={containerVariants}
      initial="initial"
      exit="exit"
    >
      {/* 5 Vertical Blinds */}
      <div className="blinds-layer">
        {[...Array(5)].map((_, i) => (
          <motion.div
            key={i}
            className="blind-col"
            variants={blindVariants}
          />
        ))}
      </div>

      {/* Content - Logo & Percentage */}
      <motion.div
        className="preloader-content"
        variants={logoExitVariant}
        initial="initial"
        animate="animate"
        exit="exit"
      >
        <div className="minimal-logo-wrapper">
          <img src={logoWhite} className="logo-base" alt="YFL Logo" />
          <div className="logo-fill-container" style={{ height: `${progress}%` }}>
            <img src={logoWhite} className="logo-filled" alt="" aria-hidden="true" />
          </div>
        </div>

        <div className="minimal-counter">
          {Math.round(progress)}%
        </div>
      </motion.div>
    </motion.div>
  );
}

export default Preloader;
