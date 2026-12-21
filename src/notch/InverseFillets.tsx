import type { NotchPosition } from '../types';

interface InverseFilletsProps {
  position: NotchPosition;
  fill?: string;
}

/**
 * Renders concave inverse corner fillets that blend an edge-docked notch seamlessly
 * into the monitor bezel (top, bottom, left, or right). Hidden for custom_floating.
 */
export function InverseFillets({ position, fill = 'var(--surface-notch)' }: InverseFilletsProps) {
  if (position === 'custom_floating') {
    return null;
  }

  const size = 16;

  if (position === 'right_edge') {
    return (
      <>
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          aria-hidden="true"
          className="pointer-events-none absolute -top-4 right-0"
        >
          <path d="M16 0 V16 H0 A16 16 0 0 0 16 0 Z" fill={fill} />
        </svg>
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-4 right-0"
        >
          <path d="M16 16 V0 H0 A16 16 0 0 1 16 16 Z" fill={fill} />
        </svg>
      </>
    );
  }

  if (position === 'left_edge') {
    return (
      <>
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          aria-hidden="true"
          className="pointer-events-none absolute -top-4 left-0"
        >
          <path d="M0 0 V16 H16 A16 16 0 0 1 0 0 Z" fill={fill} />
        </svg>
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-4 left-0"
        >
          <path d="M0 16 V0 H16 A16 16 0 0 0 0 16 Z" fill={fill} />
        </svg>
      </>
    );
  }

  if (position === 'top_center' || position === 'top_left' || position === 'top_right') {
    return (
      <>
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          aria-hidden="true"
          className="pointer-events-none absolute -left-4 top-0"
        >
          <path d="M16 0 H0 A16 16 0 0 1 16 16 Z" fill={fill} />
        </svg>
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          aria-hidden="true"
          className="pointer-events-none absolute -right-4 top-0"
        >
          <path d="M0 0 H16 A16 16 0 0 0 0 16 Z" fill={fill} />
        </svg>
      </>
    );
  }

  // Bottom anchored
  return (
    <>
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        aria-hidden="true"
        className="pointer-events-none absolute -left-4 bottom-0"
      >
        <path d="M16 16 H0 A16 16 0 0 0 16 0 Z" fill={fill} />
      </svg>
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        aria-hidden="true"
        className="pointer-events-none absolute -right-4 bottom-0"
      >
        <path d="M0 16 H16 A16 16 0 0 1 0 0 Z" fill={fill} />
      </svg>
    </>
  );
}
