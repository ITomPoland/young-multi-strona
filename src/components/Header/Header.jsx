import { motion } from 'framer-motion';
import './Header.css';
import logoYFL from '../../assets/logoyflczarne.avif?format=webp';
import HamburgerMenuIcon from '../HamburgerMenuIcon/HamburgerMenuIcon';
import { glideTo } from '../../lib/scrollLock';
import { useLanguage } from '../../i18n/LanguageContext';

function Header({ onMenuClick, isMenuOpen, onCloseClick, startAnimation = false }) {
  const { t } = useLanguage();

  const handleLogoClick = () => {
    if (isMenuOpen && onCloseClick) onCloseClick();
    if (window.scrollY <= 1) return;
    glideTo(0, { duration: 1.5 });
  };

  return (
    <motion.header
      className="header-container"
      initial={{ y: -60, opacity: 0 }}
      animate={startAnimation ? { y: 0, opacity: 1 } : { y: -60, opacity: 0 }}
      transition={{ duration: 0.8, delay: 0.7 }}
    >
      <button
        type="button"
        className="header-logo-btn"
        onClick={handleLogoClick}
        aria-label={t.header.logoAlt}
      >
        <img src={logoYFL} alt="" aria-hidden="true" className="header-logo" />
      </button>

      <nav className="header-actions" aria-label={t.menu.navAria}>
        <a
          href="https://sklep.yfl.pl"
          target="_blank"
          rel="noopener noreferrer"
          className="header-shop-link"
          aria-label={t.header.shopAria}
        >
          <span>{t.header.shopLabel}</span>
          <span className="header-shop-arrow" aria-hidden="true">↗</span>
        </a>

        <div className="header-menu-icon-wrapper">
          <HamburgerMenuIcon
            isOpen={isMenuOpen}
            onClick={isMenuOpen ? onCloseClick : onMenuClick}
            openLabel={t.header.menuOpenAria}
            closeLabel={t.header.menuCloseAria}
          />
        </div>
      </nav>
    </motion.header>
  );
}

export default Header;
