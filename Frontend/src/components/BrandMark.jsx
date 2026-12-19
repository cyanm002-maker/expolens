export function BrandMark({ size = 32, showWordmark = true }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.65rem',
      }}
    >
      <span
        style={{
          width: size,
          height: size,
          borderRadius: 8,
          background: '#112920',
          border: '1px solid #265342',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#a3f7ce',
          flexShrink: 0,
        }}
      >
        <svg
          width={Math.round(size * 0.6)}
          height={Math.round(size * 0.6)}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="12"
            cy="12"
            r="8.25"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeOpacity="0.9"
          />
          <circle
            cx="12"
            cy="12"
            r="1.9"
            fill="currentColor"
          />
          <path
            d="M12 3.75v2.2M12 18.05v2.2"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeOpacity="0.7"
          />
        </svg>
      </span>
      {showWordmark && (
        <span
          style={{
            fontSize: '0.98rem',
            fontWeight: 600,
            letterSpacing: '-0.02em',
            color: 'var(--text-primary)',
          }}
        >
          ExoLens
        </span>
      )}
    </span>
  );
}
