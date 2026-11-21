import { animate, useReducedMotion } from "framer-motion";
import { useEffect, useRef } from "react";

interface Props {
  value: number;
  format: (v: number) => string;
  /** Start value on mount (0 for the reveal count-up). Later changes tween from the previous value. */
  from?: number;
  duration?: number;
  delay?: number;
  className?: string;
}

/**
 * A number that rolls to its new value. The final frame always prints the exact `value`, so tweening never
 * leaves a rounded intermediate on screen. Reduced motion: changes are instant.
 */
export function AnimatedNumber({ value, format, from, duration = 0.9, delay = 0, className }: Props) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(from ?? value);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce || prev.current === value) {
      el.textContent = format(value);
      prev.current = value;
      return;
    }
    const controls = animate(prev.current, value, {
      duration,
      delay,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        el.textContent = format(v);
      },
      onComplete: () => {
        el.textContent = format(value);
      },
    });
    prev.current = value;
    return () => controls.stop();
  }, [value, format, reduce, duration, delay]);

  return (
    <span ref={ref} className={className}>
      {format(reduce ? value : from ?? value)}
    </span>
  );
}
