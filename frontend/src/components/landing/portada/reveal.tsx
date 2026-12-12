import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ElementType,
  type ReactNode,
} from 'react';

const quiet = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Says once whether the element has come into view (straight away with reduced motion). */
export function useInView<T extends Element>(threshold = 0.3) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(quiet);
  useEffect(() => {
    const el = ref.current;
    if (!el || inView || typeof IntersectionObserver === 'undefined') {
      if (typeof IntersectionObserver === 'undefined') setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inView, threshold]);
  return [ref, inView] as const;
}

type RevealProps = {
  as?: ElementType;
  delay?: number;
  from?: number;
  className?: string;
  children?: ReactNode;
  threshold?: number;
} & Record<string, unknown>;

/** Rises 24 px and fades in when it comes into view; `is-in` also starts what is inside. */
export function Reveal({
  as: Tag = 'div',
  delay = 0,
  from,
  className = '',
  children,
  threshold = 0.2,
  ...rest
}: RevealProps) {
  const [ref, inView] = useInView<HTMLElement>(threshold);
  const style = {
    '--d': `${delay}ms`,
    ...(from === undefined ? {} : { '--from': `${from}px` }),
  } as CSSProperties;
  return (
    <Tag
      ref={ref}
      className={`p-reveal${inView ? ' is-in' : ''} ${className}`.trim()}
      style={style}
      {...rest}
    >
      {children}
    </Tag>
  );
}
