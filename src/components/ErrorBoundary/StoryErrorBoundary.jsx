import React from 'react';
import { useLanguage } from '../../i18n/LanguageContext';

class ErrorBoundaryInner extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      const { copy } = this.props;
      return (
        <div
          role="alert"
          style={{
            minHeight: '100dvh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '1rem',
            padding: '2rem',
            background: '#080a0c',
            color: '#e4eef2',
            textAlign: 'center',
            fontFamily: 'var(--font-ui)'
          }}
        >
          <h2 style={{ margin: 0, fontFamily: 'var(--font-title)', fontSize: 'clamp(1.8rem, 4vw, 3rem)', letterSpacing: '0.04em' }}>
            {copy.title}
          </h2>
          <p style={{ margin: 0, color: 'rgba(228, 238, 242, 0.72)', maxWidth: '30rem' }}>{copy.desc}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: '0.5rem',
              padding: '0.65rem 1.4rem',
              border: '1px solid rgba(140, 217, 242, 0.55)',
              background: 'rgba(140, 217, 242, 0.1)',
              color: '#ffffff',
              fontFamily: 'var(--font-ui)',
              fontSize: '0.8rem',
              letterSpacing: '0.12em',
              cursor: 'pointer'
            }}
          >
            {copy.reload}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function StoryErrorBoundary({ children }) {
  const { t } = useLanguage();
  return <ErrorBoundaryInner copy={t.errorBoundary}>{children}</ErrorBoundaryInner>;
}
