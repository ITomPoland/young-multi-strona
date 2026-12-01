import { useEffect } from 'react';

const useAdaptiveFavicon = () => {
    useEffect(() => {
        const link = document.querySelector("link[rel~='icon']");
        if (!link) return;

        const faviconWhite = '/favicon-white.png'; // For Dark Mode (White Logo)
        const faviconBlack = '/favicon-black.png'; // For Light Mode (Black Logo)

        const updateFavicon = (e) => {
            const isDarkMode = e.matches;
            link.href = isDarkMode ? faviconWhite : faviconBlack;
        };

        const matcher = window.matchMedia('(prefers-color-scheme: dark)');
        updateFavicon(matcher);

        if (matcher.addEventListener) {
            matcher.addEventListener('change', updateFavicon);
        } else {
            // Fallback for older browsers
            matcher.addListener(updateFavicon);
        }

        return () => {
            if (matcher.removeEventListener) {
                matcher.removeEventListener('change', updateFavicon);
            } else {
                matcher.removeListener(updateFavicon);
            }
        };
    }, []);
};

export default useAdaptiveFavicon;
