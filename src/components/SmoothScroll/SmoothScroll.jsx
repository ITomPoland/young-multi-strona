import { useLayoutEffect } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { registerLenis, isScrollLocked, registerStorySnap } from '../../lib/scrollLock';
import { scrollSignals } from '../../lib/scrollSignals';
import { snapTarget } from '../../story/story.config';
import { isViewportResizing, scrollToStoryVh, storyVhToScroll } from '../../story/useStoryScroll';

gsap.registerPlugin(ScrollTrigger);

// STORY SNAP: stop half-way through a transition (between two rest zones, story.config) and
// the page finishes the move by itself: on if you were scrolling down, back if up. It waits
// until the glide has died out and no finger is on the screen; any new input takes over.
const IDLE_MS = 260;
const COARSE = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const SmoothScroll = () => {
    useLayoutEffect(() => {
        // Respect prefers-reduced-motion: leave native scrolling untouched
        if (reducedMotion()) return undefined;

        const lenis = new Lenis({
            duration: 1.2,
            easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), // https://www.desmos.com/calculator/brs54l4xou
            direction: 'vertical',
            gestureDirection: 'vertical',
            smooth: true,
            mouseMultiplier: 1,
            // Touch: Lenis drives the finger scroll too (syncTouch), so the page moves in step
            // with the WebGL frame, as it does for the wheel and the jumps. Native touch scrolling
            // ran on the compositor and the canvas trailed it: uneven steps per frame, the URL bar
            // sliding in and out mid-scroll, the tower dropping to ~45 fps on a phone that holds 60
            // with the same scroll driven by Lenis. 1:1 under the finger, Lenis's own fling after.
            syncTouch: COARSE,
            syncTouchLerp: 0.09,
            touchInertiaExponent: 1.6,
            touchMultiplier: 1,
            // the tape rails scrub on their own (touch-action: none): no scroll under them
            prevent: (node) => node.classList?.contains('tt-track') || node.classList?.contains('tt-mob-bar'),
        });

        registerLenis(lenis);
        lenis.on('scroll', ScrollTrigger.update);

        // --- story snap ---
        let dir = 1;
        let idle = 0;
        let touching = 0;
        let snapping = false;
        let lastY = window.scrollY;
        // (the sound design listens: a held transition resumes when the snap carries it on)
        const setSnapping = (on, to = null) => {
            snapping = on;
            scrollSignals.snapping = on;
            scrollSignals.snapTo = on ? to : null;
        };
        const trySnap = () => {
            idle = 0;
            // a snap cut off by lenis.stop() (an album opened mid-glide) never completes
            if (snapping && !lenis.isScrolling) setSnapping(false);
            if (snapping || touching > 0 || isScrollLocked() || reducedMotion() || window.__noSnap) return;
            if (Math.abs(lenis.velocity) > 0.05) {
                idle = setTimeout(trySnap, IDLE_MS);
                return;
            }
            const vh = scrollToStoryVh(window.scrollY);
            const to = snapTarget(vh, dir);
            if (to === null) return;
            const dist = Math.abs(to - vh);
            setSnapping(true, to);
            lenis.scrollTo(storyVhToScroll(to), {
                // a short hop is quick, a long transition takes its time (it is the show)
                duration: Math.min(Math.max(dist / 70, 0.7), 2.6),
                easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
                onComplete: () => setSnapping(false),
            });
        };
        const onScroll = () => {
            const y = window.scrollY;
            if (isViewportResizing()) {
                lastY = y;
                clearTimeout(idle);
                return;
            }
            // (the snap's own glide does not change which way the user was going)
            // (nor does the endless loop's ±1900vh wrap jump — fast timeline scrubs >=60vh DO update dir)
            const dy = Math.abs(y - lastY);
            if (!snapping && dy > 0.5 && dy < storyVhToScroll(1500)) dir = y > lastY ? 1 : -1;
            lastY = y;
            clearTimeout(idle);
            idle = setTimeout(trySnap, IDLE_MS);
        };
        // the user takes over: a snap in progress is theirs to stop
        const onInput = () => {
            if (snapping) {
                setSnapping(false);
                lenis.scrollTo(lenis.animatedScroll, { immediate: true, force: true });
            }
        };
        // Capture phase: cancel any active snap BEFORE Lenis reads the incoming wheel delta,
        // and immediately flip `dir` so a single opposite impulse always takes control.
        const onWheel = (e) => {
            if (isScrollLocked()) return;
            if (Math.abs(e.deltaY) > 0.5) dir = e.deltaY > 0 ? 1 : -1;
            onInput();
        };
        const onTouchStart = () => {
            touching += 1;
            onInput();
        };
        const onTouchEnd = (e) => {
            touching = e.touches?.length ?? 0;
            clearTimeout(idle);
            idle = setTimeout(trySnap, IDLE_MS + 200); // let the native momentum start
        };
        const onKey = (e) => {
            if (isScrollLocked()) return;
            if (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'Home') {
                dir = -1;
                onInput();
            } else if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ' || e.key === 'End') {
                dir = 1;
                onInput();
            }
        };
        lenis.on('scroll', onScroll);
        registerStorySnap(() => {
            clearTimeout(idle);
            idle = setTimeout(trySnap, IDLE_MS);
        });
        window.addEventListener('wheel', onWheel, { passive: true, capture: true });
        window.addEventListener('touchstart', onTouchStart, { passive: true });
        window.addEventListener('touchend', onTouchEnd, { passive: true });
        window.addEventListener('touchcancel', onTouchEnd, { passive: true });
        window.addEventListener('keydown', onKey, true);

        const tickerCallback = (time) => {
            lenis.raf(time * 1000);
        };

        gsap.ticker.add(tickerCallback);
        gsap.ticker.lagSmoothing(0);

        return () => {
            clearTimeout(idle);
            setSnapping(false);
            window.removeEventListener('wheel', onWheel, true);
            window.removeEventListener('touchstart', onTouchStart);
            window.removeEventListener('touchend', onTouchEnd);
            window.removeEventListener('touchcancel', onTouchEnd);
            window.removeEventListener('keydown', onKey, true);
            gsap.ticker.remove(tickerCallback);
            registerStorySnap(null);
            registerLenis(null);
            lenis.destroy();
        };
    }, []);

    return null;
};

export default SmoothScroll;
