// Tuning constants from GDD §9. Literals only (DET-02): no trig at runtime.

/** sin 8°: minimum upward component of a launch direction (RULE-AIM-02). */
export const MIN_LAUNCH_SIN = 0.13917310096006544;

/** Epsilon for geometric comparisons (DET-06). */
export const GEOM_EPS = 1e-9;
