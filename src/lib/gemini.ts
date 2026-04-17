import { GoogleGenAI, Type } from "@google/genai";
import { MatchAnalysis, FourMatchGoalsAnalysis } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 8): Promise<T> {
  let lastError: any;
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (error: any) {
      lastError = error;
      const errorMessage = error?.message || String(error);
      const isRateLimit = errorMessage.includes("429") || errorMessage.includes("RESOURCE_EXHAUSTED");
      const isRetryable = 
        isRateLimit ||
        errorMessage.includes("xhr error") || 
        errorMessage.includes("500") || 
        errorMessage.includes("503") ||
        errorMessage.includes("fetch failed");
      
      if (!isRetryable) {
        throw error;
      }

      // Exponential backoff with jitter
      const baseWait = isRateLimit ? 5000 : 1000;
      const waitTime = Math.min(baseWait * Math.pow(2, i) + Math.random() * 1000, 60000);
      
      console.warn(`Gemini API ${isRateLimit ? 'Rate Limit' : 'Error'} (attempt ${i + 1}/${maxRetries}), retrying in ${Math.round(waitTime/1000)}s...`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }
  }
  throw lastError;
}

export async function analyzeFourMatchGoals(
  input: string,
  images?: { inlineData: { data: string; mimeType: string } }[],
  signal?: AbortSignal
): Promise<FourMatchGoalsAnalysis> {
  const prompt = `你是一个专业的足球进球彩（4场）分析专家。你必须确保提供的数据是 100% 真实且实时的。

分析要求（准确性第一，严禁杜撰）：
1. **数据真实性 [绝对红线]**：必须通过谷歌搜索（Google Search）实时核查每场比赛的准确开赛时间（北京时间 UTC+8）、最新伤停和首发名单。严禁凭空想象或使用过期数据。
2. **时区转换校验**：特别注意亚洲联赛（如日职联、韩职联）。日本/韩国时间 (UTC+9) 必须减去 1 小时转换为北京时间。必须在 'dateTime' 中注明转换逻辑。
3. **进球概率预测**：针对每场比赛的 8 个维度（主客各 4 个进球选项：0, 1, 2, 3+）给出精确百分比。
4. **总进球数优化**：参考主流公司最新赔率分布，结合防线稳固度严防高估。
5. **数据严谨性**：概率之和必须逻辑自洽。
6. **语言**：所有返回内容必须使用中文。

### 待分析比赛：
${input}

返回格式必须为 JSON，符合以下 Schema：
{
  "matches": [
    {
      "homeTeam": "主队名",
      "awayTeam": "客队名",
      "competition": "赛事名",
      "dateTime": "比赛时间",
      "homeGoals": { "0": 0.25, "1": 0.35, "2": 0.25, "3+": 0.15 },
      "awayGoals": { "0": 0.30, "1": 0.40, "2": 0.20, "3+": 0.10 },
      "poissonInsight": "基于泊松分布的简要分析..."
    }
  ],
  "summary": "整体赛事要点总结"
}

输入内容：${input}`;

  const contents: any[] = [{ role: "user", parts: [{ text: prompt }] }];
  if (images && images.length > 0) {
    images.forEach(img => {
      contents[0].parts.push(img);
    });
  }

  const response = await withRetry(() => ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents,
    config: {
      temperature: 0,
      tools: [{ googleSearch: {} }],
      toolConfig: { includeServerSideToolInvocations: true },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          matches: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                homeTeam: { type: Type.STRING },
                awayTeam: { type: Type.STRING },
                competition: { type: Type.STRING },
                dateTime: { type: Type.STRING },
                homeGoals: {
                  type: Type.OBJECT,
                  properties: {
                    "0": { type: Type.NUMBER },
                    "1": { type: Type.NUMBER },
                    "2": { type: Type.NUMBER },
                    "3+": { type: Type.NUMBER },
                  },
                  required: ["0", "1", "2", "3+"],
                },
                awayGoals: {
                  type: Type.OBJECT,
                  properties: {
                    "0": { type: Type.NUMBER },
                    "1": { type: Type.NUMBER },
                    "2": { type: Type.NUMBER },
                    "3+": { type: Type.NUMBER },
                  },
                  required: ["0", "1", "2", "3+"],
                },
                poissonInsight: { type: Type.STRING },
              },
              required: ["homeTeam", "awayTeam", "competition", "dateTime", "homeGoals", "awayGoals", "poissonInsight"],
            },
          },
          summary: { type: Type.STRING },
        },
        required: ["matches", "summary"],
      },
    },
  }), 3);

  try {
    return JSON.parse(response.text);
  } catch (error) {
    console.error("Gemini API Error in analyzeFourMatchGoals:", error);
    throw error;
  }
}

export async function analyzeMatches(
  homeTeam?: string, 
  awayTeam?: string, 
  images?: { inlineData: { data: string, mimeType: string } }[],
  bulkText?: string,
  signal?: AbortSignal
): Promise<MatchAnalysis[]> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured. Please check your environment variables.");
  }

  let matchContext = "";
  if (bulkText) {
    matchContext = `待分析比赛列表：\n${bulkText}`;
  } else if (homeTeam && awayTeam) {
    matchContext = `对阵双方：${homeTeam} 对阵 ${awayTeam}`;
  } else if (images && images.length > 0) {
    matchContext = "请从上传的图片中识别并分析比赛。";
  } else {
    throw new Error("请提供球队名称、上传比赛清单图片或输入比赛列表");
  }

  const prompt = `你是一个顶级的足球数据核查与分析专家。你必须确保提供的数据是 100% 真实、准确且实时的。

  ### 待分析比赛：
  ${matchContext}

  ### 核心指令（严禁杜撰，违者必究）：
  1. **数据来源与优先级 [重要]**：
     - 如果用户上传了包含博彩机构赔率、盘口数据的图片，你必须**优先提取并使用图片中的数据**（如初始赔率、即时赔率、让球盘口等）。
     - 如果图片中没有相关数据，或者数据不完整，你必须通过谷歌搜索（Google Search）实时核查并补全。
     - **严禁编造**任何赔率、盘口、伤停或时间。如果你无法获取某项实时数据，你必须在对应字段中明确填写 "暂无实时数据"，严禁使用历史数据或猜测数据。
  2. **开赛时间核实 [北京时间 UTC+8]**：
     - 必须核实比赛的准确开赛时间。
     - **时区转换校验**：日本/韩国时间 (UTC+9) 必须减去 1 小时转换为北京时间。欧洲中部时间 (CET, UTC+1) 必须加上 7 小时转换为北京时间。
     - 必须在 'matchInfo.dateTime' 中注明转换逻辑（例如：“15:00 北京时间，已由当地 16:00 转换”）。
  3. **博彩机构数据 [实时核对]**：
     - **必发 (Betfair)**：必须检索最新的交易量百分比。
     - **欧赔 (WH, Ladbrokes, Bet365)**：必须检索当前的即时赔率。如果搜索结果显示赔率已变动，必须以最新的为准。
     - **亚盘 (Asian Handicap)**：必须明确当前的让球盘口（如：半球/一球）及水位。
  4. **伤停名单 [24小时内更新]**：
     - 必须检索最近 24 小时内的球队新闻。
     - 必须在 'injuries.impactAnalysis' 中明确列出你参考的权威媒体名称（如：BBC, Sky Sports, Kicker 等）。
  5. **数据一致性检查**：
     - 预测比分必须符合胜平负逻辑。
     - 进球概率分布必须符合赔率暗示。
     - 冷门预警必须有明确的市场异常数据支持。
  6. **比分与总进球优化 [关键]**：
     - **严禁默认 2-1/2-0**：你必须根据双方的进攻/防守效率、xG 数据、伤停（如主力前锋或门将缺阵）以及历史交锋，给出最具可能性的比分。
     - 如果双方防守极佳且进攻乏力，必须考虑 0-0 或 1-0。
     - 如果双方风格激进且防线漏洞大，必须考虑 3-2、4-1 等高比分。
     - 预测比分必须与 'totalGoalsProbabilities' 中的最高概率区间保持逻辑一致。
  7. **战略解读与实战建议 [深度]**：
     - 'strategicInterpretation.coreConclusion'：必须一针见血，指出比赛的胜负手。
     - 'strategicInterpretation.practicalSuggestions'：必须提供具体的实战指导（如：建议关注下半场进球、建议避开热门方等）。
  8. **冷门深度预警 [具体化]**：
     - 必须明确指出如果发生冷门，可能的具体赛果（如：平局、客胜）。
     - 必须分析导致冷门的具体诱因（如：主力轮换、多线作战体力透支、战意不足等）。
  9. **输出规范**：
     - 所有内容必须使用中文。
     - 概率以百分比返回（如 75 表示 75%）。`;

  const contents: any[] = [{ role: "user", parts: [{ text: prompt }] }];
  if (images && images.length > 0) {
    images.forEach(img => {
      contents[0].parts.push(img);
    });
  }

  const response = await withRetry(() => ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents,
    config: {
      temperature: 0,
      tools: [{ googleSearch: {} }],
      toolConfig: { includeServerSideToolInvocations: true },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          matches: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                matchInfo: {
                  type: Type.OBJECT,
                  properties: {
                    homeTeam: { type: Type.STRING },
                    awayTeam: { type: Type.STRING },
                    competition: { type: Type.STRING },
                    dateTime: { type: Type.STRING, description: "北京时间 (UTC+8)" },
                    venue: { type: Type.STRING },
                  },
                  required: ["homeTeam", "awayTeam", "competition", "dateTime", "venue"],
                },
                injuries: {
                  type: Type.OBJECT,
                  properties: {
                    home: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          player: { type: Type.STRING },
                          position: { type: Type.STRING },
                          status: { type: Type.STRING },
                          impact: { type: Type.STRING, enum: ["High", "Medium", "Low"] },
                        },
                        required: ["player", "position", "status", "impact"],
                      },
                    },
                    away: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          player: { type: Type.STRING },
                          position: { type: Type.STRING },
                          status: { type: Type.STRING },
                          impact: { type: Type.STRING, enum: ["High", "Medium", "Low"] },
                        },
                        required: ["player", "position", "status", "impact"],
                      },
                    },
                    impactAnalysis: { type: Type.STRING },
                  },
                  required: ["home", "away", "impactAnalysis"],
                },
                environment: {
                  type: Type.OBJECT,
                  properties: {
                    weather: { type: Type.STRING },
                    forecast: { type: Type.STRING },
                    pitchCondition: { type: Type.STRING },
                  },
                  required: ["weather", "forecast", "pitchCondition"],
                },
                tactics: {
                  type: Type.OBJECT,
                  properties: {
                    homeFormation: { type: Type.STRING },
                    awayFormation: { type: Type.STRING },
                    tacticalBattle: { type: Type.STRING },
                  },
                  required: ["homeFormation", "awayFormation", "tacticalBattle"],
                },
                context: {
                  type: Type.OBJECT,
                  properties: {
                    schedules: { type: Type.STRING },
                    importance: { type: Type.STRING },
                    motivation: { type: Type.STRING },
                  },
                  required: ["schedules", "importance", "motivation"],
                },
                marketData: {
                  type: Type.OBJECT,
                  properties: {
                    betfairVolume: { type: Type.STRING },
                    europeanOdds: {
                      type: Type.OBJECT,
                      properties: {
                        williamHill: { type: Type.STRING },
                        ladbrokes: { type: Type.STRING },
                        bet365: { type: Type.STRING },
                      },
                      required: ["williamHill", "ladbrokes", "bet365"],
                    },
                    asianHandicap: { type: Type.STRING },
                    oddsMovement: { type: Type.STRING },
                    dataRefreshedAt: { type: Type.STRING, description: "博彩数据引用时间" },
                    verifiedSources: { type: Type.ARRAY, items: { type: Type.STRING }, description: "核实数据的来源列表" },
                    marketTrends: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          bookmaker: { type: Type.STRING },
                          type: { type: Type.STRING, enum: ["欧指", "亚盘"] },
                          initial: { type: Type.STRING },
                          current: { type: Type.STRING },
                          trend: { type: Type.STRING, enum: ["上升", "下降", "平稳"] },
                          history: {
                            type: Type.ARRAY,
                            items: {
                              type: Type.OBJECT,
                              properties: {
                                label: { type: Type.STRING, description: "时间点或阶段描述" },
                                value: { type: Type.NUMBER, description: "数值（赔率或盘口折算值）" },
                              },
                              required: ["label", "value"],
                            },
                          },
                        },
                        required: ["bookmaker", "type", "initial", "current", "trend", "history"],
                      },
                    },
                  },
                  required: ["betfairVolume", "europeanOdds", "asianHandicap", "oddsMovement", "dataRefreshedAt", "marketTrends", "verifiedSources"],
                },
                simulation: {
                  type: Type.OBJECT,
                  properties: {
                    expectedGoalsHome: { type: Type.NUMBER },
                    expectedGoalsAway: { type: Type.NUMBER },
                    xGSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
                    upsetProbability: { type: Type.NUMBER },
                    upsetLevel: { type: Type.STRING, enum: ["很低", "较低", "中等", "高", "极高"] },
                    upsetResult: { type: Type.STRING, description: "如果发生冷门，具体的赛果（如：'客胜'、'平局'、'0-1'等）" },
                    upsetReasoning: { type: Type.STRING, description: "详细分析冷门的可能性及具体诱因。" },
                    modelUsed: { type: Type.STRING, enum: ["赛季初期", "赛季中期", "赛季末期", "杯赛/淘汰赛"] },
                    weightedFactors: {
                      type: Type.OBJECT,
                      properties: {
                        xg: { type: Type.NUMBER },
                        injuries: { type: Type.NUMBER },
                        motivation: { type: Type.NUMBER },
                        h2h: { type: Type.NUMBER },
                        defensiveStability: { type: Type.NUMBER },
                      },
                      required: ["xg", "injuries", "motivation", "h2h", "defensiveStability"],
                    },
                    actualWeights: {
                      type: Type.OBJECT,
                      properties: {
                        xg: { type: Type.STRING },
                        injuries: { type: Type.STRING },
                        motivation: { type: Type.STRING },
                        h2h: { type: Type.STRING },
                        defensiveStability: { type: Type.STRING },
                      },
                      required: ["xg", "injuries", "motivation", "h2h", "defensiveStability"],
                    },
                    detailedMetrics: {
                      type: Type.OBJECT,
                      properties: {
                        rollingXGHome: { type: Type.NUMBER },
                        rollingXGAway: { type: Type.NUMBER },
                        actualGoalsRecentHome: { type: Type.NUMBER },
                        actualGoalsRecentAway: { type: Type.NUMBER },
                        injuryGoalAdjustmentHome: { type: Type.NUMBER },
                        injuryGoalAdjustmentAway: { type: Type.NUMBER },
                      },
                      required: ["rollingXGHome", "rollingXGAway", "actualGoalsRecentHome", "actualGoalsRecentAway", "injuryGoalAdjustmentHome", "injuryGoalAdjustmentAway"],
                    },
                  },
                  required: ["expectedGoalsHome", "expectedGoalsAway", "xGSteps", "upsetProbability", "upsetLevel", "upsetResult", "upsetReasoning", "modelUsed", "weightedFactors", "actualWeights", "detailedMetrics"],
                },
                prediction: {
                  type: Type.OBJECT,
                  properties: {
                    scores: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          score: { type: Type.STRING },
                          probability: { type: Type.STRING },
                        },
                        required: ["score", "probability"],
                      },
                    },
                    result: { type: Type.STRING, enum: ["主胜", "平局", "客胜"] },
                    confidence: { type: Type.NUMBER },
                    reasoning: { type: Type.STRING },
                    strategicInterpretation: {
                      type: Type.OBJECT,
                      properties: {
                        coreConclusion: { type: Type.STRING },
                        dataInterpretation: { type: Type.STRING },
                        practicalSuggestions: { type: Type.STRING },
                      },
                      required: ["coreConclusion", "dataInterpretation", "practicalSuggestions"],
                    },
                    recommendedPlay: {
                      type: Type.OBJECT,
                      properties: {
                        play: { type: Type.STRING, description: "如：主胜、让平、3球、1-1等" },
                        odds: { type: Type.STRING, description: "参考赔率，需 > 1.75" },
                        probability: { type: Type.STRING, description: "命中概率百分比" },
                        reason: { type: Type.STRING, description: "推荐该玩法的核心理由" },
                      },
                      required: ["play", "odds", "probability", "reason"],
                    },
                    exportContent: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING, description: "15字左右标题" },
                        preview: { type: Type.STRING, description: "60字左右前瞻" },
                        analysis: { type: Type.STRING, description: "200字以上深度分析" },
                      },
                      required: ["title", "preview", "analysis"],
                    },
                    analysisSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
                    totalGoalsProbabilities: {
                      type: Type.OBJECT,
                      properties: {
                        "0": { type: Type.NUMBER },
                        "1": { type: Type.NUMBER },
                        "2": { type: Type.NUMBER },
                        "3": { type: Type.NUMBER },
                        "4": { type: Type.NUMBER },
                        "5": { type: Type.NUMBER },
                        "6": { type: Type.NUMBER },
                        "7+": { type: Type.NUMBER },
                      },
                      required: ["0", "1", "2", "3", "4", "5", "6", "7+"],
                    },
                  },
                  required: ["scores", "result", "confidence", "reasoning", "strategicInterpretation", "analysisSteps", "totalGoalsProbabilities"],
                },
              },
              required: ["matchInfo", "injuries", "environment", "tactics", "context", "marketData", "simulation", "prediction"],
            },
          },
        },
        required: ["matches"],
      },
    },
  }));

  const result = JSON.parse(response.text || "{}");
  return result.matches || [];
}
