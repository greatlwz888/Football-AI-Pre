export interface GoalProbabilities {
  "0": number;
  "1": number;
  "2": number;
  "3+": number;
}

export interface MatchGoalAnalysis {
  homeTeam: string;
  awayTeam: string;
  competition: string;
  dateTime: string;
  homeGoals: GoalProbabilities;
  awayGoals: GoalProbabilities;
  poissonInsight: string;
}

export interface FourMatchGoalsAnalysis {
  matches: MatchGoalAnalysis[];
  summary: string;
}

export interface BettingPlan {
  budget: number;
  selections: {
    matchIndex: number;
    team: 'home' | 'away';
    goals: string[]; // ["0", "1", etc]
  }[];
  totalBets: number;
  totalCost: number;
  coverageProbability: number;
}

export interface TotalGoalsPlan {
  matches: {
    homeTeam: string;
    awayTeam: string;
    selections: string[]; // e.g. ["1", "2"]
    probability: number;
  }[];
  combinedProbability: number;
}

export interface MatchAnalysis {
  matchInfo: {
    homeTeam: string;
    awayTeam: string;
    competition: string;
    dateTime: string;
    venue: string;
  };
  injuries: {
    home: InjuryInfo[];
    away: InjuryInfo[];
    impactAnalysis: string;
  };
  environment: {
    weather: string;
    forecast: string;
    pitchCondition: string;
  };
  tactics: {
    homeFormation: string;
    awayFormation: string;
    tacticalBattle: string;
  };
  context: {
    schedules: string;
    importance: string;
    motivation: string;
  };
  marketData: {
    betfairVolume: string;
    europeanOdds: {
      williamHill: string;
      ladbrokes: string;
      bet365: string;
    };
    asianHandicap: string;
    oddsMovement: string;
    dataRefreshedAt: string;
    marketTrends: {
      bookmaker: string;
      type: '欧指' | '亚盘';
      initial: string;
      current: string;
      trend: '上升' | '下降' | '平稳';
      history: { label: string; value: number }[];
    }[];
  };
  simulation: {
    expectedGoalsHome: number;
    expectedGoalsAway: number;
    xGSteps: string[];
    upsetProbability: number;
    upsetLevel: '很低' | '较低' | '中等' | '高' | '极高';
    upsetResult: string;
    upsetReasoning: string;
    modelUsed: '赛季初期' | '赛季中期' | '赛季末期' | '杯赛/淘汰赛';
    weightedFactors: {
      xg: number;
      injuries: number;
      motivation: number;
      h2h: number;
      defensiveStability: number;
    };
    actualWeights: {
      xg: string;
      injuries: string;
      motivation: string;
      h2h: string;
      defensiveStability: string;
    };
    detailedMetrics: {
      rollingXGHome: number;
      rollingXGAway: number;
      actualGoalsRecentHome: number;
      actualGoalsRecentAway: number;
      injuryGoalAdjustmentHome: number;
      injuryGoalAdjustmentAway: number;
    };
  };
  prediction: {
    scores: {
      score: string;
      probability: string;
    }[];
    result: '主胜' | '平局' | '客胜';
    confidence: number;
    reasoning: string;
    strategicInterpretation: {
      coreConclusion: string;
      dataInterpretation: string;
      practicalSuggestions: string;
    };
    recommendedPlay: {
      play: string;
      odds: string;
      probability: string;
      reason: string;
    };
    exportContent: {
      title: string;
      preview: string;
      analysis: string;
    };
    analysisSteps: string[];
    totalGoalsProbabilities: {
      "0": number;
      "1": number;
      "2": number;
      "3": number;
      "4": number;
      "5": number;
      "6": number;
      "7+": number;
    };
  };
}

export interface InjuryInfo {
  player: string;
  position: string;
  status: string;
  impact: 'High' | 'Medium' | 'Low';
}
