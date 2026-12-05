export const ANALYSIS_CONFIG_VERSION = 3;

export const ANALYSIS_CONFIG = {
  version: ANALYSIS_CONFIG_VERSION,
  winPct: {
    k: 0.00368208,
  },
  eloCalibration: {
    enabled: false,
    version: 1,
  },
  loss: {
    best: 0,
    excellentMax: 0.02,
    goodMax: 0.05,
    inaccuracyMax: 0.1,
    mistakeMax: 0.2,
  },
  accuracy: {
    coefficient: 103.1668,
    decay: 0.04354,
    offset: 3.1669,
    floor: 1,
    min: 0,
    max: 100,
  },
  brilliant: {
    minSacrificePoints: 2,
    maxLoss: 0.02,
    maxEvalAfterCp: -50,
    maxWinPctBefore: 0.9,
  },
  great: {
    minSecondLoss: 0.1,
    losingBelow: 0.45,
    drawUpper: 0.55,
  },
  missed: {
    minRecoveredFraction: 0.5,
  },
  theory: {
    maxPly: 20,
  },
} as const;
