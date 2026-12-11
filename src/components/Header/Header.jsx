import { useEffect, useRef } from 'react';
import './Header.css';
import logoYFL from '../../assets/logoyflczarne.avif?format=webp';
import HamburgerMenuIcon from '../HamburgerMenuIcon/HamburgerMenuIcon';
import { seekToVh } from '../../lib/tapeSeek';
import { requestCloseAlbum } from '../../lib/modalState';
import { chapterCode } from '../../lib/tapeClock';
import { useLanguage } from '../../i18n/LanguageContext';
import { onHeroPlay } from '../../story/storyReady';
import { ditherIn } from '../../lib/ditherReveal';
import SoundToggle from '../SoundToggle/SoundToggle';

function Header({ onMenuClick, isMenuOpen, onCloseClick }) {
  const { t } = useLanguage();
  const logoRef = useRef(null);
  const shopRef = useRef(null);
  const soundRef = useRef(null);
  const menuRef = useRef(null);

  // It comes in at PLAY like the rest of the frame: each piece develops through the hero's
  // Bayer dither, one after another (logo, shop, sound, menu), while YOUNG MULTI locks its tracking.
  // No React render on those frames (a class and a CSS mask, lib/ditherReveal).
  useEffect(
    () =>
      onHeroPlay(() => {
        ditherIn(logoRef.current, { delay: 0.55, duration: 0.42 });
        ditherIn(shopRef.current, { delay: 0.72, duration: 0.42 });
        ditherIn(soundRef.current, { delay: 0.79, duration: 0.42 });
        ditherIn(menuRef.current, { delay: 0.86, duration: 0.42 });
      }),
    []
  );

  const handleLogoClick = () => {
    requestCloseAlbum();
    if (isMenuOpen && onCloseClick) onCloseClick();
    if (window.scrollY <= 1) return;
    seekToVh(0, { label: `${chapterCode(0)} · ${t.rail.chapters[0].label}`, glide: 1.5 });
  };

  return (
    <header className="header-container">
      <button
        ref={logoRef}
        type="button"
        className="header-logo-btn dither-pre"
        onClick={handleLogoClick}
        aria-label={t.header.logoAlt}
      >
        <img src={logoYFL} alt="" aria-hidden="true" className="header-logo" />
      </button>

      <nav className="header-actions" aria-label={t.menu.navAria}>
        <a
          ref={shopRef}
          href="https://sklep.yfl.pl"
          target="_blank"
          rel="noopener noreferrer"
          className="header-shop-link dither-pre"
          aria-label={t.header.shopAria}
        >
          <span>{t.header.shopLabel}</span>
          <span className="header-shop-arrow" aria-hidden="true">↗︎</span>
        </a>

        <SoundToggle ref={soundRef} label={t.header.soundLabel} />

        <div ref={menuRef} className="header-menu-icon-wrapper dither-pre">
          <HamburgerMenuIcon
            isOpen={isMenuOpen}
            onClick={isMenuOpen ? onCloseClick : onMenuClick}
            openLabel={t.header.menuOpenAria}
            closeLabel={t.header.menuCloseAria}
          />
        </div>
      </nav>
    </header>
  );
}

export default Header;
