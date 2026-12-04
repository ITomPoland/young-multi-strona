import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import './Preloader.css';
import logoWhite from '../../assets/logoyflbiale.avif?format=webp';
import { getLoadProgress, whenAppReady } from '../../story/storyReady';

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

      // Keep the blinds closed while fonts, hero video, World, Tower, Studio GPGPU particles,
      // TvRoom glTFs, and GPU shader/texture warm-up finish so the reveal & hero run smoothly.
      const minDuration = 950;
      const start = Date.now();
      let ready = false;
      let displayed = 0;

      progressInterval = setInterval(() => {
        if (isCancelled) return;
        const elapsed = Date.now() - start;
        const timeP = Math.min(elapsed / minDuration, 1);
        const realP = getLoadProgress();
        // Smoothly follow actual warm-up milestones (never race to 100% before GPU is warm)
        const target = ready ? 100 : Math.min(96, (timeP * 0.35 + realP * 0.65) * 96);
        displayed += (target - displayed) * 0.22;
        if (ready && displayed > 99.4) displayed = 100;
        setProgress(displayed);
        if (displayed >= 100) clearInterval(progressInterval);
      }, 30);

      await Promise.all([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, minDuration)),
        whenAppReady(7000).then(() => {
          ready = true;
        })
      ]);

      if (isCancelled) return;

      clearInterval(progressInterval);
      setProgress(100);

      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
      window.scrollTo(0, 0);

      // Give the browser & GPU two clean frames after restoring overflow / finishing warm-up
      // before kicking off the 5-blind reveal animation so the first reveal frame is 0-hitch.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (isCancelled) return;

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
