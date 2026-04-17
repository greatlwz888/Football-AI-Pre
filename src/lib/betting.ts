import { MatchGoalAnalysis, BettingPlan, GoalProbabilities } from "../types";

export function generateOptimalBettingPlan(
  matches: MatchGoalAnalysis[],
  budget: number
): BettingPlan {
  // Flatten the 4 matches into 8 positions (home/away for each match)
  const positions: { team: 'home' | 'away', matchIndex: number, probs: GoalProbabilities }[] = [];
  matches.forEach((m, i) => {
    positions.push({ team: 'home', matchIndex: i, probs: m.homeGoals });
    positions.push({ team: 'away', matchIndex: i, probs: m.awayGoals });
  });

  // Initial state: select the single highest probability for each position
  const selections: string[][] = positions.map(pos => {
    const entries = Object.entries(pos.probs);
    entries.sort((a, b) => b[1] - a[1]);
    return [entries[0][0]];
  });

  const getBets = (sels: string[][]) => sels.reduce((acc, s) => acc * s.length, 1);
  const getProb = (sels: string[][]) => {
    return sels.reduce((acc, s, i) => {
      const posProb = s.reduce((sum, goal) => sum + (positions[i].probs as any)[goal], 0);
      return acc * posProb;
    }, 1);
  };

  // Greedy approach: find which position to add an option to that gives the best probability boost per bet increase
  while (true) {
    let bestPos = -1;
    let bestGoal = "";
    let bestGain = -1;

    for (let i = 0; i < 8; i++) {
      const currentSels = selections[i];
      if (currentSels.length >= 4) continue; // Max 4 options per position (0, 1, 2, 3+)

      const availableGoals = Object.entries(positions[i].probs)
        .filter(([goal]) => !currentSels.includes(goal))
        .sort((a, b) => b[1] - a[1]);

      if (availableGoals.length === 0) continue;

      const nextGoal = availableGoals[0][0];
      const nextGoalProb = availableGoals[0][1];

      const currentPosProb = currentSels.reduce((sum, goal) => sum + (positions[i].probs as any)[goal], 0);
      const probGainRatio = currentPosProb > 0 ? (currentPosProb + nextGoalProb) / currentPosProb : nextGoalProb;
      
      // Check if adding this option keeps us within budget
      const newBets = (getBets(selections) / currentSels.length) * (currentSels.length + 1);
      if (newBets * 2 <= budget) {
        // We want to maximize the total probability. 
        // The one that gives the highest relative gain in probability is the best greedy choice.
        if (probGainRatio > bestGain) {
          bestGain = probGainRatio;
          bestPos = i;
          bestGoal = nextGoal;
        }
      }
    }

    if (bestPos === -1) break; // No more options can be added within budget

    selections[bestPos].push(bestGoal);
  }

  return {
    budget,
    selections: selections.map((sels, i) => ({
      matchIndex: positions[i].matchIndex,
      team: positions[i].team,
      goals: sels
    })),
    totalBets: getBets(selections),
    totalCost: getBets(selections) * 2,
    coverageProbability: getProb(selections)
  };
}
