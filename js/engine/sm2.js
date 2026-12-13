/**
 * SM-2 间隔重复记忆引擎
 * quality: 0~5（0-2 表示忘却重置，3 表示勉强记住，4 表示熟练，5 表示秒杀）
 */
export function reviewSm2(prev = null, quality = 4) {
  const q = Math.max(0, Math.min(5, Number(quality)));
  let repetitions = prev ? Number(prev.repetitions || 0) : 0;
  let interval = prev ? Number(prev.interval || 0) : 0;
  let easeFactor = prev ? Number(prev.easeFactor || 2.5) : 2.5;

  if (q < 3) {
    repetitions = 0;
    interval = 1;
  } else {
    if (repetitions === 0) interval = 1;
    else if (repetitions === 1) interval = 4;
    else interval = Math.round(interval * easeFactor);
    repetitions += 1;
  }

  easeFactor = easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  if (easeFactor < 1.3) easeFactor = 1.3;

  const nextReview = Date.now() + interval * 24 * 3600 * 1000;
  return {
    repetitions,
    interval,
    easeFactor: Number(easeFactor.toFixed(2)),
    nextReview,
    lastQuality: q,
    updatedAt: Date.now()
  };
}
