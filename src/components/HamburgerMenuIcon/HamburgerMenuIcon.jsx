// Plik: /src/components/HamburgerMenuIcon/HamburgerMenuIcon.jsx

import React from 'react';
import './HamburgerMenuIcon.css';

// Two bars that fold into an X. The fold is pure CSS (HamburgerMenuIcon.css): each bar moves
// by half the distance between the bars' centres, read from the same variables that size
// them, so the X is exactly centred at every size (fixed px offsets broke it on phones).
// No 'theme' prop: the header's mix-blend-mode handles light / dark.
function HamburgerMenuIcon({ isOpen, onClick }) {
  return (
    <button
      className={`hamburger-menu-icon${isOpen ? ' is-open' : ''}`}
      onClick={onClick}
      type="button"
      aria-label={isOpen ? 'Zamknij menu' : 'Otwórz menu'}
      aria-expanded={isOpen}
    >
      <span className="hamburger-bar top-bar" aria-hidden="true" />
      <span className="hamburger-bar bottom-bar" aria-hidden="true" />
    </button>
  );
}

export default HamburgerMenuIcon;
