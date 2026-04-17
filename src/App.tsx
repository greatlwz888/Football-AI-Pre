/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from "react";
import { Search, Trophy, Thermometer, ShieldAlert, TrendingUp, Target, Info, Loader2, AlertTriangle, ChevronRight, Calendar, Clock, Image as ImageIcon, ListOrdered, Activity, Download, Share2, History, Trash2, ExternalLink, XCircle, FileText } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import html2canvas from "html2canvas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { analyzeMatches, analyzeFourMatchGoals } from "./lib/gemini";
import { MatchAnalysis, FourMatchGoalsAnalysis, BettingPlan, TotalGoalsPlan } from "./types";
import { generateOptimalBettingPlan } from "./lib/betting.ts";
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';

export default function App() {
  const [homeTeam, setHomeTeam] = useState("");
  const [awayTeam, setAwayTeam] = useState("");
  const [bulkInput, setBulkInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [analyses, setAnalyses] = useState<MatchAnalysis[]>([]);
  const [fourMatchAnalysis, setFourMatchAnalysis] = useState<FourMatchGoalsAnalysis | null>(null);
  const [bettingPlan, setBettingPlan] = useState<BettingPlan | null>(null);
  const [totalGoalsPlan, setTotalGoalsPlan] = useState<TotalGoalsPlan | null>(null);
  const [activeTab, setActiveTab] = useState<'standard' | 'fourMatch'>('standard');
  const [recentTeams, setRecentTeams] = useState<string[]>(() => {
    const saved = localStorage.getItem('vantage_recent_teams');
    return saved ? JSON.parse(saved) : [];
  });
  const [currentInputs, setCurrentInputs] = useState<{ homeTeam?: string, awayTeam?: string, bulkInput?: string, images?: { data: string, mimeType: string }[] } | null>(null);
  const [history, setHistory] = useState<{
    id: string, 
    date: string, 
    matches: MatchAnalysis[],
    inputs: { homeTeam?: string, awayTeam?: string, bulkInput?: string, images?: { data: string, mimeType: string }[] }
  }[]>(() => {
    const saved = localStorage.getItem('vantage_history');
    return saved ? JSON.parse(saved) : [];
  });
  const [showExportModal, setShowExportModal] = useState<{ type: 'wechat' | 'xiaohongshu' | 'text', content: string } | null>(null);
  const [abortController, setAbortController] = useState<AbortController | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingImages, setPendingImages] = useState<{ data: string, mimeType: string }[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const analysisRef = useRef<HTMLDivElement>(null);

  const safeSetItem = (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      console.error(`Failed to save to localStorage for key: ${key}`, e);
      if (e instanceof DOMException && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
        // If quota exceeded, clear some old cache or just ignore
        if (key === 'vantage_history') {
          // Try to save a smaller version if history is the problem
          try {
            const history = JSON.parse(value);
            if (Array.isArray(history) && history.length > 5) {
              localStorage.setItem(key, JSON.stringify(history.slice(0, 5)));
            }
          } catch (innerE) {
            localStorage.removeItem(key);
          }
        }
      }
    }
  };

  const formatForWeChat = (data: MatchAnalysis[]) => {
    let output = "";
    data.forEach((analysis, index) => {
      output += `## 【${analysis.matchInfo.competition}】${analysis.matchInfo.homeTeam} vs ${analysis.matchInfo.awayTeam}\n`;
      output += `> 开赛时间：${analysis.matchInfo.dateTime}\n\n`;

      output += `### 🚀 AI核心预测\n`;
      output += `> **预测结果：${analysis.prediction.result}**\n`;
      output += `> **信心指数：${analysis.prediction.confidence}%**\n\n`;
      
      output += `### 🎯 战略解读\n`;
      output += `> **核心结论**: ${analysis.prediction.strategicInterpretation?.coreConclusion || '暂无结论'}\n`;
      output += `> **实战建议**: ${analysis.prediction.strategicInterpretation?.practicalSuggestions || '暂无建议'}\n\n`;
      
      output += `### ⚠️ 冷门深度预警\n`;
      output += `> **预警等级：${analysis.simulation?.upsetLevel || '暂无'}**\n`;
      output += `> **冷门概率：${analysis.simulation?.upsetProbability || 0}%**\n`;
      output += `> **冷门赛果：${analysis.simulation?.upsetResult || '暂无'}**\n`;
      output += `> **详细分析**：${analysis.simulation?.upsetReasoning || '暂无异常数据支持'}\n\n`;

      output += `### 📈 市场走势深度监控\n`;
      output += `* **必发交易**: ${analysis.marketData?.betfairVolume || '暂无实时数据'}\n`;
      output += `* **欧赔动态**: WH:${analysis.marketData?.europeanOdds?.williamHill || '-'} / Lad:${analysis.marketData?.europeanOdds?.ladbrokes || '-'} / B365:${analysis.marketData?.europeanOdds?.bet365 || '-'}\n`;
      output += `* **亚盘走势**: ${analysis.marketData?.asianHandicap || '暂无实时数据'}\n\n`;
      
      output += `### 🚑 伤停报告与战术影响\n`;
      output += `* **伤停情况**: 主队(${analysis.injuries?.home?.length || 0}人) / 客队(${analysis.injuries?.away?.length || 0}人)\n`;
      output += `* **影响分析**: ${analysis.injuries?.impactAnalysis || '暂无分析'}\n`;
      output += `* **战术博弈**: ${analysis.tactics?.tacticalBattle || '暂无分析'}\n\n`;

      output += `### 🧠 综合推理总结\n`;
      output += `${analysis.prediction.reasoning}\n\n`;
      
      output += `### 🎯 比分预测\n`;
      analysis.prediction.scores.forEach(s => {
        output += `  - **${s.score}** (概率: ${s.probability})\n`;
      });
      output += `\n`;
      
      if (index < data.length - 1) {
        output += `---\n\n`;
      }
    });
    return output;
  };

  const formatForXiaohongshu = (data: MatchAnalysis[]) => {
    let output = "";
    data.forEach((analysis, index) => {
      output += `—— ✨ ${analysis.matchInfo.homeTeam} VS ${analysis.matchInfo.awayTeam} ✨ ——\n\n`;
      
      output += `🚀 核心预测：${analysis.prediction.result}\n\n`;
      output += `📈 信心指数：${analysis.prediction.confidence}%\n\n`;
      output += `⚠️ 冷门预警：${analysis.simulation.upsetLevel} (${analysis.simulation.upsetProbability}%)\n`;
      output += `🎯 冷门赛果：${analysis.simulation.upsetResult}\n\n`;
      
      output += `🎯 核心结论：${analysis.prediction.strategicInterpretation?.coreConclusion || '暂无结论'}\n\n`;
      output += `💡 实战建议：${analysis.prediction.strategicInterpretation?.practicalSuggestions || '暂无建议'}\n\n`;
      
      output += `🔍 战术博弈：\n\n`;
      output += analysis.tactics.tacticalBattle.split(/[。！]/).map(s => s.trim()).filter(s => s).join('。\n\n') + '。\n\n';
      
      output += `🔍 综合分析：\n\n`;
      output += analysis.prediction.reasoning.split(/[。！]/).map(s => s.trim()).filter(s => s).join('。\n\n') + '。\n\n';
      
      output += `🎯 预测比分：\n\n`;
      analysis.prediction.scores.forEach(s => {
        output += `✦ ${s.score} (${s.probability})\n\n`;
      });
      
      output += `--------------------\n\n`;
    });
    
    output += `#足球预测 #足球分析 #英超 #欧冠 #竞彩 #足彩 #体育资讯 #懂球帝\n`;
    return output;
  };

  const formatForText = (data: MatchAnalysis[]) => {
    let output = "";
    data.forEach((analysis, index) => {
      output += `【${analysis.prediction.exportContent?.title || analysis.matchInfo.homeTeam + ' VS ' + analysis.matchInfo.awayTeam}】\n\n`;
      output += `【前瞻】\n${analysis.prediction.exportContent?.preview || '暂无前瞻'}\n\n`;
      output += `【分析】\n${analysis.prediction.exportContent?.analysis || '暂无深度分析'}\n\n`;
      
      output += `--- 详细数据参考 ---\n`;
      output += `对阵：${analysis.matchInfo.homeTeam} VS ${analysis.matchInfo.awayTeam}\n`;
      output += `赛事：${analysis.matchInfo.competition}\n`;
      output += `时间：${analysis.matchInfo.dateTime}\n\n`;
      output += `1. 核心预测：${analysis.prediction.result}\n`;
      output += `2. 信心指数：${analysis.prediction.confidence}%\n`;
      output += `3. 冷门预警：${analysis.simulation.upsetLevel} (${analysis.simulation.upsetProbability}%)\n`;
      output += `4. 冷门赛果：${analysis.simulation.upsetResult}\n\n`;
      output += `【战略解读】\n`;
      output += `核心结论：${analysis.prediction.strategicInterpretation?.coreConclusion || '暂无结论'}\n`;
      output += `实战建议：${analysis.prediction.strategicInterpretation?.practicalSuggestions || '暂无建议'}\n\n`;
      output += `预测比分：\n`;
      analysis.prediction.scores.forEach(s => {
        output += `   - ${s.score} (${s.probability})\n`;
      });
      output += `\n------------------------------------------------\n\n`;
    });
    return output;
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    alert("已复制到剪贴板");
  };

  const upsetLevelDescriptions: Record<string, string> = {
    '很低': '强弱悬殊，热门方状态极佳且阵容完整，冷门概率极小。',
    '较低': '热门方占据明显优势，虽有微小变数但不足以颠覆大局。',
    '中等': '双方实力或状态存在博弈点，存在一定的平局或小冷门风险。',
    '高': '热门方存在重大隐患（如核心伤停、多线作战疲劳），冷门迹象明显。',
    '极高': '极端战意或严重失衡，各项指标均指向冷门，建议高度警惕。'
  };

  const [inputTab, setInputTab] = useState<string>("single");

  const saveToHistory = (newAnalyses: MatchAnalysis[], inputs: { homeTeam?: string, awayTeam?: string, bulkInput?: string, images?: { data: string, mimeType: string }[] }) => {
    const newEntry = {
      id: Math.random().toString(36).substr(2, 9),
      date: new Date().toLocaleString('zh-CN'),
      matches: newAnalyses,
      inputs: { ...inputs, images: undefined } // Strip images to save space in localStorage
    };
    const updatedHistory = [newEntry, ...history].slice(0, 30);
    setHistory(updatedHistory);
    safeSetItem('vantage_history', JSON.stringify(updatedHistory));
  };

  const deleteHistoryItem = (id: string) => {
    const updatedHistory = history.filter(item => item.id !== id);
    setHistory(updatedHistory);
    safeSetItem('vantage_history', JSON.stringify(updatedHistory));
  };

  const clearAllHistory = () => {
    if (confirm("确定要清空所有分析记录吗？")) {
      setHistory([]);
      localStorage.removeItem('vantage_history');
    }
  };

  const deleteRecentTeam = (team: string) => {
    const updatedTeams = recentTeams.filter(t => t !== team);
    setRecentTeams(updatedTeams);
    safeSetItem('vantage_recent_teams', JSON.stringify(updatedTeams));
  };

  const clearAllRecentTeams = () => {
    if (confirm("确定要清空所有最近输入的球队吗？")) {
      setRecentTeams([]);
      localStorage.removeItem('vantage_recent_teams');
    }
  };

  const exportAsImage = async () => {
    if (!analysisRef.current) return;
    setLoading(true);
    try {
      // Create a temporary container to avoid scroll issues
      const element = analysisRef.current;
      
      const canvas = await html2canvas(element, {
        backgroundColor: '#171717', // Darker background for export
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        scrollX: 0,
        scrollY: -window.scrollY,
        onclone: (clonedDoc) => {
          const clonedElement = clonedDoc.querySelector('[data-analysis-container]');
          if (clonedElement instanceof HTMLElement) {
            clonedElement.style.padding = '24px';
            clonedElement.style.width = '1000px'; // Fixed width for better layout in image
          }
        }
      });
      
      const link = document.createElement('a');
      link.download = `VantageAI_分析报告_${new Date().getTime()}.png`;
      link.href = canvas.toDataURL('image/png', 0.9);
      link.click();
    } catch (err) {
      console.error('Export failed:', err);
      setError('导出图片失败：' + (err instanceof Error ? err.message : '未知错误'));
    } finally {
      setLoading(false);
    }
  };

  const scrollToMatch = (index: number) => {
    const element = document.getElementById(`match-analysis-${index}`);
    if (element) {
      const offset = 80; // Header offset
      const bodyRect = document.body.getBoundingClientRect().top;
      const elementRect = element.getBoundingClientRect().top;
      const elementPosition = elementRect - bodyRect;
      const offsetPosition = elementPosition - offset;

      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth'
      });
    }
  };

  const handleAnalyze = async (params?: { 
    homeTeam?: string, 
    awayTeam?: string, 
    bulkInput?: string, 
    images?: { data: string, mimeType: string }[],
    forceRefresh?: boolean
  }) => {
    const h = params?.homeTeam !== undefined ? params.homeTeam : (inputTab === 'single' ? homeTeam : undefined);
    const a = params?.awayTeam !== undefined ? params.awayTeam : (inputTab === 'single' ? awayTeam : undefined);
    const b = params?.bulkInput !== undefined ? params.bulkInput : (inputTab === 'bulk' ? bulkInput : undefined);
    const imgs = params?.images || (inputTab === 'image' ? (pendingImages.length > 0 ? pendingImages : undefined) : undefined);
    const force = params?.forceRefresh || false;

    // Abort previous analysis if any
    if (abortController) {
      abortController.abort();
    }

    if (!imgs && !b && (!h || !a)) return;

    // Clear previous results and errors immediately to give visual feedback
    setAnalyses([]);
    setError(null);
    setLoading(true);
    
    // If we are in fourMatch tab but doing a single/bulk/image search that should be standard
    if (activeTab === 'fourMatch' && !params?.bulkInput && !imgs) {
      setActiveTab('standard');
    }

    // 缓存检查：30分钟内相同对阵直接返回缓存结果，避免结果跳动
    if (!force && h && a && !imgs && !b) {
      const cacheKey = `vantage_cache_${h}_${a}`;
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        try {
          const { data, timestamp } = JSON.parse(cached);
          if (Date.now() - timestamp < 30 * 60 * 1000) {
            setAnalyses(data);
            setLoading(false); // Make sure to turn off loading if cache hits
            return;
          }
        } catch (e) {
          localStorage.removeItem(cacheKey);
        }
      }
    }
    
    const controller = new AbortController();
    setAbortController(controller);
    // setLoading(true); // Already set above
    // setError(null); // Already set above
    try {
      const results = await analyzeMatches(
        h, 
        a, 
        imgs ? imgs.map(img => ({ inlineData: img })) : undefined,
        b,
        controller.signal
      );
      // Sort by confidence descending
      const sortedResults = [...results].sort((a, b) => b.prediction.confidence - a.prediction.confidence);
      setAnalyses(sortedResults);
      setCurrentInputs({ homeTeam: h, awayTeam: a, bulkInput: b, images: imgs });
      
      // Update recent teams
      if (h || a) {
        const teams = new Set([...recentTeams]);
        if (h) teams.add(h);
        if (a) teams.add(a);
        const updatedTeams = Array.from(teams).slice(-20);
        setRecentTeams(updatedTeams);
        safeSetItem('vantage_recent_teams', JSON.stringify(updatedTeams));
      }

      if (sortedResults.length > 0) {
        saveToHistory(sortedResults, { homeTeam: h, awayTeam: a, bulkInput: b, images: imgs });
        
        // 保存到缓存
        if (h && a && !imgs && !b) {
          const cacheKey = `vantage_cache_${h}_${a}`;
          safeSetItem(cacheKey, JSON.stringify({
            data: sortedResults,
            timestamp: Date.now()
          }));
        }
      }
      
      // Clear pending images after success
      setPendingImages([]);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      console.error(err);
      const errorMessage = err instanceof Error ? err.message : String(err);
      if (errorMessage.includes("xhr error") || errorMessage.includes("fetch failed")) {
        setError("网络连接异常（RPC 错误），正在尝试自动重试或请稍后刷新页面重试。");
      } else {
        setError("分析失败：模型响应异常或输入内容过于复杂。请检查网络或重试。");
      }
    } finally {
      setLoading(false);
      setAbortController(null);
    }
  };

  const handleFourMatchAnalyze = async (params?: { 
    bulkInput?: string, 
    images?: { data: string, mimeType: string }[] 
  }) => {
    const b = params?.bulkInput !== undefined ? params.bulkInput : bulkInput;
    const imgs = params?.images || (pendingImages.length > 0 ? pendingImages : undefined);

    // Abort previous analysis if any
    if (abortController) {
      abortController.abort();
    }

    if (!imgs && !b) return;

    // Clear previous results and errors
    setFourMatchAnalysis(null);
    setError(null);
    setLoading(true);
    
    const controller = new AbortController();
    setAbortController(controller);
    setLoading(true);
    setError(null);
    try {
      const result = await analyzeFourMatchGoals(
        b || "从图片识别 4 场进球彩比赛", 
        imgs ? imgs.map(img => ({ inlineData: img })) : undefined,
        controller.signal
      );
      setFourMatchAnalysis(result);
      // Default to 128 RMB plan
      setBettingPlan(generateOptimalBettingPlan(result.matches, 128));
      
      // Clear pending images after success
      setPendingImages([]);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        // No action needed
      } else {
        console.error('Analysis failed:', err);
        setError('分析失败：' + (err instanceof Error ? err.message : '未知错误'));
      }
    } finally {
      setLoading(false);
      setAbortController(null);
    }
  };

  const handleStopAnalysis = () => {
    if (abortController) {
      abortController.abort();
      setAbortController(null);
      setLoading(false);
      setError("分析已由用户停止。");
    }
  };

  const generateTotalGoalsPlan = () => {
    if (analyses.length < 3) return;

    const matchOptions = analyses.map(analysis => {
      const probs = analysis.prediction.totalGoalsProbabilities;
      const sorted = Object.entries(probs)
        .sort(([, a], [, b]) => (b as number) - (a as number))
        .slice(0, 2);
      
      return {
        homeTeam: analysis.matchInfo.homeTeam,
        awayTeam: analysis.matchInfo.awayTeam,
        selections: sorted.map(([goals]) => goals),
        probability: ((sorted[0][1] as number) + (sorted[1][1] as number)) / 100,
      };
    });

    let bestPlan: TotalGoalsPlan | null = null;
    let maxProb = -1;

    for (let i = 0; i < matchOptions.length; i++) {
      for (let j = i + 1; j < matchOptions.length; j++) {
        const combinedProb = matchOptions[i].probability * matchOptions[j].probability;
        if (combinedProb > maxProb) {
          maxProb = combinedProb;
          bestPlan = {
            matches: [matchOptions[i], matchOptions[j]],
            combinedProbability: combinedProb,
          };
        }
      }
    }

    setTotalGoalsPlan(bestPlan);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach(file => processImage(file as File));
  };

  const processImage = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = (reader.result as string).split(',')[1];
      setPendingImages(prev => [...prev, { data: base64, mimeType: file.type }]);
    };
    reader.readAsDataURL(file);
  };

  React.useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf("image") !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            setInputTab("image"); // 自动切换到图片选项卡
            processImage(file);
            break;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [activeTab, homeTeam, awayTeam, bulkInput]);

  const scrollToSummary = () => {
    const element = document.querySelector('[data-summary-table]');
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !loading) {
      handleAnalyze();
    }
  };

  return (
    <div className="dark min-h-screen tech-grid p-4 md:p-8">
      <datalist id="recent-teams">
        {recentTeams.map((team, i) => (
          <option key={i} value={team} />
        ))}
      </datalist>
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="flex justify-center">
          <Tabs value={activeTab} onValueChange={(v: any) => setActiveTab(v)} className="w-full max-w-md">
            <TabsList className="grid w-full grid-cols-2 bg-neutral-900 border border-neutral-800">
              <TabsTrigger value="standard" className="data-[state=active]:bg-green-600 data-[state=active]:text-white">常规分析</TabsTrigger>
              <TabsTrigger value="fourMatch" className="data-[state=active]:bg-green-600 data-[state=active]:text-white">进球彩 (4场)</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        {/* Header */}
        <header className="flex flex-col items-center gap-4 border-b border-neutral-800 pb-6">
          <div className="flex flex-col gap-2 w-full max-w-2xl">
            <div className="flex items-start gap-2 bg-neutral-900/50 p-3 rounded-lg border border-neutral-800">
              <Button 
                variant="ghost" 
                size="icon"
                onClick={() => setShowHistory(!showHistory)}
                className="text-neutral-400 hover:text-green-500 mt-1"
              >
                <History size={20} />
              </Button>
              <Tabs value={inputTab} onValueChange={setInputTab} className="w-full">
                <TabsList className="bg-neutral-800/50 border border-neutral-700 h-8 p-0.5">
                  <TabsTrigger value="single" className="text-[10px] px-2 py-1">单场</TabsTrigger>
                  <TabsTrigger value="bulk" className="text-[10px] px-2 py-1">批量文本</TabsTrigger>
                  <TabsTrigger value="image" className="text-[10px] px-2 py-1">图片</TabsTrigger>
                </TabsList>
                <TabsContent value="single" className="mt-2">
                  <div className="flex items-center gap-1">
                    <Input 
                      placeholder="主队" 
                      value={homeTeam}
                      onChange={(e) => setHomeTeam(e.target.value)}
                      onKeyDown={handleKeyDown}
                      list="recent-teams"
                      className="bg-neutral-800 border-neutral-700 h-8 text-xs flex-1 min-w-[120px]"
                    />
                    <span className="text-neutral-600 font-bold text-[10px]">VS</span>
                    <Input 
                      placeholder="客队" 
                      value={awayTeam}
                      onChange={(e) => setAwayTeam(e.target.value)}
                      onKeyDown={handleKeyDown}
                      list="recent-teams"
                      className="bg-neutral-800 border-neutral-700 h-8 text-xs flex-1 min-w-[120px]"
                    />
                    <Button 
                      onClick={() => {
                        setActiveTab('standard');
                        handleAnalyze({ forceRefresh: true });
                      }} 
                      disabled={loading || !homeTeam || !awayTeam}
                      size="sm"
                      className="bg-green-600 hover:bg-green-500 text-white h-8 px-2"
                    >
                      {loading ? <Loader2 className="animate-spin h-4 w-4" /> : <Search size={14} />}
                    </Button>
                  </div>
                </TabsContent>
                <TabsContent value="bulk" className="mt-2">
                  <div className="flex flex-col gap-2">
                    <Textarea 
                      placeholder="输入比赛列表，例如：曼联 vs 曼城" 
                      value={bulkInput}
                      onChange={(e) => setBulkInput(e.target.value)}
                      className="bg-neutral-800 border-neutral-700 min-h-[60px] text-xs py-1 px-2"
                    />
                    <Button 
                      onClick={() => activeTab === 'standard' ? handleAnalyze() : handleFourMatchAnalyze()} 
                      disabled={loading || !bulkInput}
                      size="sm"
                      className="bg-green-600 hover:bg-green-500 text-white h-8 font-bold"
                    >
                      {loading ? <Loader2 className="animate-spin h-4 w-4" /> : "开始批量分析"}
                    </Button>
                  </div>
                </TabsContent>
                <TabsContent value="image" className="mt-2">
                  <div className="space-y-3">
                    <input 
                      type="file" 
                      accept="image/*" 
                      className="hidden" 
                      ref={fileInputRef} 
                      onChange={handleImageUpload}
                      multiple
                    />
                    <Button 
                      variant="outline" 
                      size="sm"
                      className="w-full border-neutral-700 text-neutral-400 hover:text-white h-8 text-xs"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={loading}
                    >
                      <ImageIcon size={14} className="mr-2" /> 上传赔率/盘口截图
                    </Button>
                    
                    {pendingImages.length > 0 && (
                      <div className="bg-neutral-900/80 p-2 rounded border border-neutral-800 space-y-2">
                        <div className="flex justify-between items-center">
                          <span className="text-[10px] text-neutral-500 font-mono">已就绪图片: {pendingImages.length} 张</span>
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => setPendingImages([])}
                            className="h-5 text-[10px] text-red-500 hover:bg-red-500/10"
                          >
                            清空
                          </Button>
                        </div>
                        <div className="flex gap-2 overflow-x-auto pb-1">
                          {pendingImages.map((img, i) => (
                            <div key={i} className="relative group flex-shrink-0">
                              <img 
                                src={`data:${img.mimeType};base64,${img.data}`} 
                                className="h-12 w-12 object-cover rounded border border-neutral-700" 
                                alt={`Pending ${i}`}
                              />
                              <button 
                                onClick={() => setPendingImages(prev => prev.filter((_, idx) => idx !== i))}
                                className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                              >
                                <XCircle size={10} />
                              </button>
                            </div>
                          ))}
                        </div>
                        <Button 
                          onClick={() => activeTab === 'standard' ? handleAnalyze() : handleFourMatchAnalyze()}
                          disabled={loading}
                          className="w-full bg-green-600 hover:bg-green-500 text-white h-7 text-xs font-bold"
                        >
                          {loading ? <Loader2 className="animate-spin h-3 w-3 mr-2" /> : <Activity size={12} className="mr-2" />}
                          开始深度分析 ({pendingImages.length} 图)
                        </Button>
                      </div>
                    )}
                    
                    <p className="text-[10px] text-neutral-500 text-center italic">
                      提示：支持粘贴 (Ctrl+V) 多张截图。建议同时提供欧赔和亚盘截图。
                    </p>
                  </div>
                </TabsContent>
              </Tabs>
            </div>
          </div>
        </header>

        {showHistory && (
          <Card className="glass-card border-blue-500/30">
            <CardHeader className="flex flex-row items-center justify-between">
              <div className="flex items-center gap-4">
                <CardTitle className="text-sm font-mono text-blue-500 uppercase flex items-center gap-2">
                  <History size={16} /> 最近分析记录 (最多30场)
                </CardTitle>
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={clearAllHistory}
                  className="text-[10px] text-red-500 hover:bg-red-500/10 h-7"
                >
                  一键清空
                </Button>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setShowHistory(false)}>关闭</Button>
            </CardHeader>
            <CardContent className="space-y-6">
              <ScrollArea className="h-[250px] pr-4">
                <div className="space-y-2">
                  {history.length === 0 ? (
                    <p className="text-center py-10 text-neutral-500 text-sm">暂无历史记录</p>
                  ) : (
                    history.map((item) => (
                      <div key={item.id} className="flex items-center justify-between p-3 bg-neutral-900/50 rounded border border-neutral-800 hover:border-blue-500/50 transition-colors group">
                        <div className="flex flex-col cursor-pointer flex-1" onClick={() => { setAnalyses(item.matches); setShowHistory(false); }}>
                          <span className="text-xs text-white font-bold">
                            {item.matches.length} 场比赛 - {item.matches[0].matchInfo.homeTeam} vs {item.matches[0].matchInfo.awayTeam} {item.matches.length > 1 ? '等' : ''}
                          </span>
                          <span className="text-[10px] text-neutral-500">{item.date}</span>
                        </div>
                        <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:bg-red-500/10" onClick={(e) => { e.stopPropagation(); deleteHistoryItem(item.id); }}>
                            <Trash2 size={14} />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-blue-500 hover:bg-blue-500/10" onClick={() => { setAnalyses(item.matches); setCurrentInputs(item.inputs); setShowHistory(false); }}>
                            <ExternalLink size={14} />
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </ScrollArea>

              <div className="pt-4 border-t border-neutral-800">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-mono text-neutral-500 uppercase flex items-center gap-2">
                    <Target size={14} /> 既往输入的球队
                  </h4>
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    onClick={clearAllRecentTeams}
                    className="text-[10px] text-red-500 hover:bg-red-500/10 h-7"
                  >
                    清空常用球队
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentTeams.length === 0 ? (
                    <p className="text-[10px] text-neutral-600 italic">暂无常用球队</p>
                  ) : (
                    recentTeams.map((team, i) => (
                      <Badge key={i} variant="outline" className="bg-neutral-900 border-neutral-800 text-neutral-400 flex items-center gap-1 pr-1">
                        {team}
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-4 w-4 text-neutral-600 hover:text-red-500 p-0"
                          onClick={() => deleteRecentTeam(team)}
                        >
                          <Trash2 size={10} />
                        </Button>
                      </Badge>
                    ))
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {error && (
          <div className="bg-red-900/20 border border-red-500/50 p-4 rounded-lg flex items-center gap-3 text-red-400">
            <AlertTriangle size={20} />
            <p>{error}</p>
          </div>
        )}

        {analyses.length === 0 && !fourMatchAnalysis && !loading && (
          <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
            <div className="w-20 h-20 bg-neutral-900 rounded-full flex items-center justify-center border border-neutral-800">
              <Trophy className="text-neutral-700" size={40} />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-white">准备分析</h2>
              <p className="text-neutral-500 max-w-md">
                {activeTab === 'standard' 
                  ? "输入球队名称或上传比赛清单图片，利用 AI 进行深度预测。" 
                  : "输入 4 场比赛或上传进球彩截图，AI 将为您生成最优投注方案。"}
              </p>
            </div>
          </div>
        )}

        {loading && (
          <div className="flex flex-col items-center justify-center py-20 space-y-6">
            <div className="relative">
              <Loader2 className="w-16 h-16 text-green-500 animate-spin" />
              <div className="absolute inset-0 flex items-center justify-center">
                <Activity className="w-6 h-6 text-green-500/50" />
              </div>
            </div>
            <div className="text-center space-y-2">
              <h3 className="text-xl font-bold text-white animate-pulse">正在深度分析比赛结果...</h3>
              <p className="text-neutral-500 text-sm">AI 正在调取实时数据、伤停信息及市场走势，请稍候</p>
            </div>
            <div className="flex flex-col items-center gap-4">
              <div className="w-64 h-1.5 bg-neutral-900 rounded-full overflow-hidden border border-neutral-800">
                <motion.div 
                  initial={{ x: "-100%" }}
                  animate={{ x: "100%" }}
                  transition={{ repeat: Infinity, duration: 1.5, ease: "linear" }}
                  className="w-full h-full bg-green-500"
                />
              </div>
              <Button 
                variant="destructive" 
                size="sm" 
                onClick={handleStopAnalysis}
                className="bg-red-500/10 text-red-500 border border-red-500/20 hover:bg-red-500 hover:text-white transition-all font-mono text-xs"
              >
                <XCircle size={14} className="mr-2" /> 停止分析
              </Button>
            </div>
          </div>
        )}

        {fourMatchAnalysis && !loading && activeTab === 'fourMatch' && (
          <div className="space-y-8">
            <div className="flex justify-between items-end">
              <div>
                <h2 className="text-2xl font-bold text-white">进球彩 (4场) 智能方案</h2>
                <p className="text-neutral-500 text-sm">基于泊松分布模型与贪心算法的最优概率组合</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-neutral-500 font-mono mr-2">预算档位:</span>
                {[2, 32, 128, 256].map(b => (
                  <Button 
                    key={b}
                    variant={bettingPlan?.budget === b ? "default" : "outline"}
                    size="sm"
                    onClick={() => setBettingPlan(generateOptimalBettingPlan(fourMatchAnalysis.matches, b))}
                    className={bettingPlan?.budget === b ? "bg-green-600" : "border-neutral-800 text-neutral-400 h-8"}
                  >
                    {b}元
                  </Button>
                ))}
                <div className="flex items-center gap-1 ml-2 border border-neutral-800 rounded px-2 h-8 bg-neutral-900/50">
                  <Input 
                    type="number" 
                    placeholder="自定义" 
                    className="w-16 h-6 border-0 bg-transparent text-xs p-0 focus-visible:ring-0"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const val = parseInt((e.target as HTMLInputElement).value);
                        if (val >= 2) {
                          setBettingPlan(generateOptimalBettingPlan(fourMatchAnalysis.matches, val));
                        }
                      }
                    }}
                  />
                  <span className="text-[10px] text-neutral-600 font-mono">元</span>
                </div>
              </div>
            </div>

            {bettingPlan && (
              <Card className="glass-card border-green-500/30 overflow-hidden">
                <CardHeader className="bg-green-500/5 border-b border-green-500/10">
                  <div className="flex justify-between items-center">
                    <div>
                      <CardTitle className="text-green-500 flex items-center gap-2">
                        <Target size={20} /> {bettingPlan.budget}元 推荐方案
                      </CardTitle>
                      <CardDescription>
                        共 {bettingPlan.totalBets} 注 • 总计 {bettingPlan.totalCost} 元
                      </CardDescription>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-black text-green-500">{(bettingPlan.coverageProbability * 100).toFixed(1)}%</div>
                      <div className="text-[10px] text-neutral-500 uppercase font-mono">理论覆盖概率</div>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-x divide-y divide-neutral-800">
                    {fourMatchAnalysis.matches.map((match, mIdx) => (
                      <div key={mIdx} className="p-4 space-y-4">
                        <div className="text-center pb-2 border-b border-neutral-800">
                          <div className="text-[10px] text-neutral-500 font-mono mb-1">{match.competition}</div>
                          <div className="text-xs font-bold text-white truncate">{match.homeTeam} VS {match.awayTeam}</div>
                        </div>
                        
                        {['home', 'away'].map((side) => {
                          const selection = bettingPlan.selections.find(s => s.matchIndex === mIdx && s.team === side);
                          const probs = side === 'home' ? match.homeGoals : match.awayGoals;
                          
                          return (
                            <div key={side} className="space-y-2">
                              <div className="flex justify-between items-center">
                                <span className="text-[10px] text-neutral-400 font-bold">{side === 'home' ? '主队' : '客队'}进球</span>
                              </div>
                              <div className="grid grid-cols-4 gap-1">
                                {["0", "1", "2", "3+"].map(goal => {
                                  const isSelected = selection?.goals.includes(goal);
                                  const prob = (probs as any)[goal];
                                  return (
                                    <div 
                                      key={goal}
                                      className={`
                                        flex flex-col items-center justify-center py-2 rounded border transition-all
                                        ${isSelected 
                                          ? 'bg-green-600 border-green-500 text-white' 
                                          : 'bg-neutral-900 border-neutral-800 text-neutral-500'}
                                      `}
                                    >
                                      <span className="text-xs font-bold">{goal}</span>
                                      <span className="text-[8px] opacity-60">{(prob * 100).toFixed(0)}%</span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <Card className="glass-card border-blue-500/20">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-mono text-blue-400 flex items-center gap-2">
                    <Activity size={14} /> 泊松分布模型 (Poisson)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-[10px] text-neutral-500 leading-relaxed">
                    利用历史进球期望 (xG) 与近期攻防效率，通过泊松公式计算每场比赛 0, 1, 2, 3+ 进球的精确概率分布。
                  </p>
                </CardContent>
              </Card>
              <Card className="glass-card border-purple-500/20">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-mono text-purple-400 flex items-center gap-2">
                    <Target size={14} /> 贪心算法优化 (Greedy)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-[10px] text-neutral-500 leading-relaxed">
                    在限定预算内，优先将“概率提升/成本增加”比值最高的选项加入复式单，确保在相同金额下获得最高的理论覆盖率。
                  </p>
                </CardContent>
              </Card>
              <Card className="glass-card border-green-500/20">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-mono text-green-400 flex items-center gap-2">
                    <ShieldAlert size={14} /> 理论覆盖概率
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-[10px] text-neutral-500 leading-relaxed">
                    表示该方案所选选项组合在所有可能结果中所占的概率权重总和。数值越高，中奖机会越大。
                  </p>
                </CardContent>
              </Card>
            </div>

            <Card className="glass-card border-neutral-800">
              <CardHeader>
                <CardTitle className="text-sm text-neutral-400 uppercase font-mono">分析总结</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-neutral-300 leading-relaxed">{fourMatchAnalysis.summary}</p>
                <div className="mt-6 p-4 bg-orange-500/5 border border-orange-500/20 rounded-lg">
                  <p className="text-[10px] text-orange-500/70 flex items-center gap-2 italic">
                    <AlertTriangle size={12} /> 数据仅供参考，不构成购彩建议。足球是圆的，概率最高不代表必中。
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {analyses.length > 0 && !loading && activeTab === 'standard' && (
          <div className="space-y-12">
            <div className="flex justify-end gap-3 flex-wrap">
              <Button 
                variant="outline" 
                onClick={() => setShowExportModal({ type: 'wechat', content: formatForWeChat(analyses) })}
                className="border-blue-500/50 text-blue-500 hover:bg-blue-500/10 font-mono text-xs"
              >
                <Share2 size={16} className="mr-2" /> 导出微信公众号
              </Button>
              <Button 
                variant="outline" 
                onClick={() => setShowExportModal({ type: 'xiaohongshu', content: formatForXiaohongshu(analyses) })}
                className="border-orange-500/50 text-orange-500 hover:bg-orange-500/10 font-mono text-xs"
              >
                <Target size={16} className="mr-2" /> 导出小红书格式
              </Button>
              <Button 
                variant="outline" 
                onClick={() => setShowExportModal({ type: 'text', content: formatForText(analyses) })}
                className="border-neutral-500/50 text-neutral-400 hover:bg-neutral-500/10 font-mono text-xs"
              >
                <FileText size={16} className="mr-2" /> 导出纯文本
              </Button>
              {analyses.length >= 3 && (
                <Button 
                  className="bg-purple-600 hover:bg-purple-500 text-white font-bold font-mono text-xs"
                  onClick={generateTotalGoalsPlan}
                >
                  <Trophy size={16} className="mr-2" /> 总进球 2串1 方案
                </Button>
              )}
            </div>

            {totalGoalsPlan && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="mb-8"
              >
                <Card className="glass-card border-purple-500/30 bg-purple-500/5">
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-lg text-purple-400 flex items-center gap-2">
                        <Trophy size={20} /> 总进球 2串1 智能推荐方案
                      </CardTitle>
                      <CardDescription className="text-xs text-neutral-500">
                        基于 AI 概率模型筛选出的最优 2 场总进球组合（每场 2 个选项）
                      </CardDescription>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setTotalGoalsPlan(null)} className="text-neutral-500">
                      <Trash2 size={16} />
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {totalGoalsPlan.matches.map((match, i) => (
                        <div key={i} className="bg-neutral-900/50 p-4 rounded-lg border border-neutral-800">
                          <div className="flex justify-between items-center mb-3">
                            <span className="text-sm font-bold text-white">{match.homeTeam} vs {match.awayTeam}</span>
                            <Badge className="bg-purple-900/30 text-purple-400 border-purple-500/30">
                              单场概率: {(match.probability * 100).toFixed(1)}%
                            </Badge>
                          </div>
                          <div className="flex gap-2">
                            {match.selections.map((sel, si) => (
                              <div key={si} className="flex-1 bg-neutral-800 p-2 rounded text-center border border-neutral-700">
                                <p className="text-[10px] text-neutral-500 uppercase">总进球</p>
                                <p className="text-lg font-black text-white">{sel}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center justify-between p-4 bg-purple-500/10 rounded-lg border border-purple-500/20">
                      <div className="flex items-center gap-3">
                        <div className="bg-purple-500/20 p-2 rounded-full">
                          <TrendingUp size={20} className="text-purple-400" />
                        </div>
                        <div>
                          <p className="text-xs text-neutral-400 uppercase font-mono">组合理论中奖率</p>
                          <p className="text-2xl font-black text-purple-400">{(totalGoalsPlan.combinedProbability * 100).toFixed(2)}%</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] text-neutral-500 uppercase font-mono">投注建议</p>
                        <p className="text-sm text-white font-bold">建议小额博弈</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            )}

            <div ref={analysisRef} data-analysis-container className="space-y-12 p-1">
              {analyses.length > 1 && (
              <Card data-summary-table className="glass-card border-green-500/20">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-mono text-green-500 uppercase tracking-widest flex items-center gap-2">
                    <ListOrdered size={14} /> 预测信心指数排名汇总 (共 {analyses.length} 场)
                  </CardTitle>
                  <CardDescription className="text-[10px] text-neutral-500">
                    已根据 AI 综合评估的信心指数由高到低自动排序
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-hidden rounded border border-neutral-800">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-neutral-900 text-neutral-500 uppercase font-mono">
                        <tr>
                          <th className="px-3 py-3">对阵双方</th>
                          <th className="px-3 py-3 text-center">信心指数</th>
                          <th className="px-3 py-3 text-center">冷门预警</th>
                          <th className="px-3 py-3 text-center">冷门赛果</th>
                          <th className="px-3 py-3 text-center">预测赛果</th>
                          <th className="px-3 py-3">预测比分</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-800 bg-neutral-900/20">
                        {analyses.map((analysis, i) => (
                          <tr 
                            key={i} 
                            className="hover:bg-neutral-900/30 transition-colors cursor-pointer group"
                            onClick={() => scrollToMatch(i)}
                          >
                            <td className="px-3 py-3">
                              <div className="flex flex-col">
                                <span className="text-white font-bold group-hover:text-green-500 transition-colors">{analysis.matchInfo.homeTeam} vs {analysis.matchInfo.awayTeam}</span>
                                <span className="text-[10px] text-neutral-500">{analysis.matchInfo.competition}</span>
                              </div>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <Badge variant="outline" className="border-green-500/50 text-green-500 font-mono">
                                {analysis.prediction.confidence}%
                              </Badge>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <Badge className={`
                                ${analysis.simulation.upsetLevel === '极高' ? 'bg-red-600' : 
                                  analysis.simulation.upsetLevel === '高' ? 'bg-orange-600' : 
                                  analysis.simulation.upsetLevel === '中等' ? 'bg-yellow-600' : 
                                  analysis.simulation.upsetLevel === '较低' ? 'bg-blue-600' : 'bg-emerald-600'}
                                text-white text-[10px] px-2 py-0 h-5
                              `}>
                                {analysis.simulation.upsetLevel}
                              </Badge>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <span className="text-[10px] font-mono text-red-400">{analysis.simulation.upsetResult}</span>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <span className="text-white font-bold">{analysis.prediction.result}</span>
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex flex-col gap-1">
                                {analysis.prediction.scores.slice(0, 2).map((s, si) => (
                                  <span key={si} className="text-[10px] font-mono text-neutral-300">
                                    {s.score} ({s.probability})
                                  </span>
                                ))}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}
            
            {analyses.map((analysis, index) => (
              <motion.div 
                key={`${analysis.matchInfo.homeTeam}-${analysis.matchInfo.awayTeam}-${index}`}
                id={`match-analysis-${index}`}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.1 }}
                className="flex flex-col gap-8 border-t border-neutral-800 pt-8 first:border-0 first:pt-0"
              >
                {/* Match Info Header */}
                <div className="flex justify-between items-center mb-2">
                </div>
                <Card className="glass-card border-neutral-800">
                  <CardContent className="p-4 flex flex-wrap items-center gap-4 text-sm font-mono text-neutral-400">
                    <div className="flex items-center gap-2 bg-neutral-900 px-3 py-1 rounded border border-neutral-800">
                      <Trophy size={14} className="text-yellow-500" />
                      <span className="text-white font-bold">{analysis.matchInfo.homeTeam} VS {analysis.matchInfo.awayTeam}</span>
                    </div>
                    <Separator orientation="vertical" className="h-4 bg-neutral-800 hidden md:block" />
                    <div className="flex items-center gap-2">
                      <Calendar size={14} className="text-green-500" />
                      <span>{analysis.matchInfo.competition}</span>
                    </div>
                    <Separator orientation="vertical" className="h-4 bg-neutral-800 hidden md:block" />
                    <div className="flex items-center gap-2">
                      <Clock size={14} className="text-green-500" />
                      <span className="text-white">北京时间: {analysis.matchInfo.dateTime}</span>
                    </div>
                    <Separator orientation="vertical" className="h-4 bg-neutral-800 hidden md:block" />
                    <div className="flex items-center gap-2">
                      <Info size={14} className="text-neutral-400" />
                      <span>场馆: {analysis.matchInfo.venue}</span>
                    </div>
                    <Separator orientation="vertical" className="h-4 bg-neutral-800 hidden md:block" />
                    <div className="flex items-center gap-2">
                      <TrendingUp size={14} className="text-blue-500" />
                      <span className="text-[10px] text-neutral-500">市场数据参考: {analysis.marketData.dataRefreshedAt}</span>
                    </div>
                  </CardContent>
                </Card>

                {/* Strategic Interpretation - MOVED UP */}
                <Card className="glass-card border-green-500/30 glow-accent">
                  <CardHeader>
                    <CardTitle className="text-lg text-green-500 flex items-center gap-2">
                      <TrendingUp size={20} /> 战略解读模块
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="p-4 bg-green-500/5 rounded-lg border border-green-500/10">
                      <h4 className="text-sm font-bold text-green-500 mb-2 flex items-center gap-2">
                        <Target size={16} /> 核心结论
                      </h4>
                      <p className="text-white text-sm leading-relaxed">
                        {analysis.prediction.strategicInterpretation?.coreConclusion || '暂无结论'}
                      </p>
                    </div>
                    
                    <div className="space-y-4">
                      <div>
                        <h4 className="text-xs font-mono text-neutral-500 uppercase mb-2">数据维度的具体解读</h4>
                        <p className="text-neutral-300 text-sm leading-relaxed">
                          {analysis.prediction.strategicInterpretation?.dataInterpretation || '暂无解读'}
                        </p>
                      </div>
                      
                      <div className="pt-4 border-t border-neutral-800">
                        <h4 className="text-sm font-bold text-orange-500 mb-2 flex items-center gap-2">
                          <ShieldAlert size={16} /> 实战建议
                        </h4>
                        <p className="text-neutral-300 text-sm leading-relaxed italic">
                          {analysis.prediction.strategicInterpretation?.practicalSuggestions || '暂无建议'}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Prediction Summary */}
                <Card className="glass-card border-neutral-800">
                  <CardHeader>
                    <CardTitle className="text-xs font-mono text-neutral-500 uppercase tracking-widest flex items-center gap-2">
                      <Target size={14} /> AI 核心预测 (信心指数: {analysis.prediction.confidence}%)
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="flex items-end justify-between">
                      <span className="text-5xl font-black text-white">{analysis.prediction.result}</span>
                      <Badge variant="outline" className="border-green-500 text-green-500 font-mono px-3 py-1">
                        {analysis.prediction.confidence}% 信心度
                      </Badge>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {analysis.prediction.scores.slice(0, 2).map((s, i) => {
                        const probValue = parseInt(s.probability.replace('%', '')) || 0;
                        return (
                          <div key={i} className="bg-neutral-900 p-4 rounded border border-neutral-800">
                            <div className="flex justify-between items-start mb-3">
                              <div>
                                <p className="text-[10px] text-neutral-500 uppercase font-bold mb-1">预测比分 {i + 1}</p>
                                <p className="text-3xl font-black text-white">{s.score}</p>
                              </div>
                              <div className="text-right">
                                <p className="text-xs text-green-500 font-mono font-bold">{s.probability}</p>
                                <p className="text-[9px] text-neutral-600 uppercase">可能性</p>
                              </div>
                            </div>
                            <div className="h-1.5 w-full bg-neutral-800 rounded-full overflow-hidden border border-neutral-800">
                              <motion.div 
                                initial={{ width: 0 }}
                                animate={{ width: `${probValue}%` }}
                                className="h-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>

                {/* Upset Alert - Detailed */}
                <Card className="glass-card border-orange-500/30">
                  <CardHeader>
                    <CardTitle className="text-xs font-mono text-orange-500 uppercase tracking-widest flex items-center gap-2">
                      <AlertTriangle size={14} /> 冷门深度预警 (Upset Alert)
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-neutral-400">冷门可能性等级:</span>
                      <div className="flex flex-col items-end gap-1">
                        <Badge className={`
                          ${analysis.simulation.upsetLevel === '极高' ? 'bg-red-600' : 
                            analysis.simulation.upsetLevel === '高' ? 'bg-orange-600' : 
                            analysis.simulation.upsetLevel === '中等' ? 'bg-yellow-600' : 
                            analysis.simulation.upsetLevel === '较低' ? 'bg-blue-600' : 'bg-emerald-600'}
                          text-white px-3
                        `}>
                          {analysis.simulation.upsetLevel}
                        </Badge>
                        <span className="text-[10px] text-neutral-500 max-w-[200px] text-right leading-tight">
                          {upsetLevelDescriptions[analysis.simulation.upsetLevel] || '暂无等级说明'}
                        </span>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs font-mono mb-1">
                        <span className="text-neutral-500">概率计算值</span>
                        <span className="text-white">{analysis.simulation.upsetProbability}%</span>
                      </div>
                      <div className="h-3 w-full bg-neutral-900 rounded-full overflow-hidden border border-neutral-800">
                        <motion.div 
                          initial={{ width: 0 }}
                          animate={{ width: `${analysis.simulation.upsetProbability}%` }}
                          className={`h-full ${
                            analysis.simulation.upsetProbability > 60 ? 'bg-red-500' : 
                            analysis.simulation.upsetProbability > 35 ? 'bg-orange-500' : 'bg-blue-500'
                          }`}
                        />
                      </div>
                    </div>
                    <div className="bg-neutral-900/50 p-4 rounded border border-neutral-800">
                      <div className="flex items-center gap-2 mb-2">
                        <h4 className="text-xs font-bold text-white uppercase">冷门赛果预估:</h4>
                        <Badge variant="outline" className="border-red-500/50 text-red-500 bg-red-500/5 px-2 py-0 text-[10px]">
                          {analysis.simulation.upsetResult}
                        </Badge>
                      </div>
                      <h4 className="text-xs font-bold text-white uppercase mb-2">冷门发生理由详细分析:</h4>
                      <p className="text-sm text-neutral-300 leading-relaxed">
                        {analysis.simulation.upsetReasoning}
                      </p>
                    </div>
                  </CardContent>
                </Card>

                {/* Weighted Analysis Breakdown */}
                <Card className="glass-card border-blue-500/20">
                  <CardHeader className="flex flex-row items-center justify-between">
                    <CardTitle className="text-xs font-mono text-blue-500 uppercase tracking-widest flex items-center gap-2">
                      <TrendingUp size={14} /> 综合权重分析 (Weighted Analysis)
                    </CardTitle>
                    <Badge className="bg-blue-500/10 text-blue-500 border-blue-500/20 text-[10px]">
                      模型: {analysis.simulation.modelUsed}
                    </Badge>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                      {[
                        { label: '进球效率 (xG)', weight: analysis.simulation.actualWeights.xg, value: analysis.simulation.weightedFactors.xg, color: 'bg-green-500' },
                        { label: '伤停情况', weight: analysis.simulation.actualWeights.injuries, value: analysis.simulation.weightedFactors.injuries, color: 'bg-red-500' },
                        { label: '战意分析', weight: analysis.simulation.actualWeights.motivation, value: analysis.simulation.weightedFactors.motivation, color: 'bg-orange-500' },
                        { label: '历史交锋', weight: analysis.simulation.actualWeights.h2h, value: analysis.simulation.weightedFactors.h2h, color: 'bg-blue-500' },
                        { label: '防守稳固度', weight: analysis.simulation.actualWeights.defensiveStability, value: analysis.simulation.weightedFactors.defensiveStability, color: 'bg-purple-500' },
                      ].map((factor, i) => (
                        <div key={i} className="bg-neutral-900/50 p-4 rounded border border-neutral-800 space-y-3">
                          <div className="flex justify-between items-center">
                            <span className="text-xs font-bold text-white">{factor.label}</span>
                            <Badge variant="outline" className="text-[9px] border-neutral-700 text-neutral-500">{factor.weight}</Badge>
                          </div>
                          <div className="flex items-end justify-between">
                            <span className="text-2xl font-black text-white">{factor.value}</span>
                            <span className="text-[10px] text-neutral-500 uppercase font-mono">Score</span>
                          </div>
                          <div className="h-1 w-full bg-neutral-800 rounded-full overflow-hidden">
                            <motion.div 
                              initial={{ width: 0 }}
                              animate={{ width: `${factor.value}%` }}
                              className={`h-full ${factor.color}`}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Advanced Metrics Detail */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-neutral-800">
                      <div className="space-y-4">
                        <h4 className="text-[10px] font-bold text-neutral-500 uppercase flex items-center gap-2">
                          <Target size={12} /> 滚动 xG vs 实际进球 (Rolling xG Efficiency)
                        </h4>
                        <div className="space-y-3">
                          {[
                            { team: analysis.matchInfo.homeTeam, xg: analysis.simulation.detailedMetrics.rollingXGHome, actual: analysis.simulation.detailedMetrics.actualGoalsRecentHome },
                            { team: analysis.matchInfo.awayTeam, xg: analysis.simulation.detailedMetrics.rollingXGAway, actual: analysis.simulation.detailedMetrics.actualGoalsRecentAway },
                          ].map((item, i) => (
                            <div key={i} className="space-y-1">
                              <div className="flex justify-between text-xs">
                                <span className="text-neutral-400">{item.team}</span>
                                <span className="text-neutral-500">xG: {item.xg} | 实际: {item.actual}</span>
                              </div>
                              <div className="flex h-1.5 gap-1">
                                <div className="bg-blue-500/20 flex-1 rounded-full overflow-hidden">
                                  <div className="bg-blue-500 h-full" style={{ width: `${(item.actual / Math.max(item.xg, item.actual, 1)) * 100}%` }} />
                                </div>
                                <div className="bg-green-500/20 flex-1 rounded-full overflow-hidden">
                                  <div className="bg-green-500 h-full" style={{ width: `${(item.xg / Math.max(item.xg, item.actual, 1)) * 100}%` }} />
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-4">
                        <h4 className="text-[10px] font-bold text-neutral-500 uppercase flex items-center gap-2">
                          <Activity size={12} /> 伤停实力修正 (Injury Strength Adjustment)
                        </h4>
                        <div className="grid grid-cols-2 gap-4">
                          {[
                            { team: '主队', adj: analysis.simulation.detailedMetrics.injuryGoalAdjustmentHome },
                            { team: '客队', adj: analysis.simulation.detailedMetrics.injuryGoalAdjustmentAway },
                          ].map((item, i) => (
                            <div key={i} className="bg-neutral-800/40 p-3 rounded border border-neutral-800 flex flex-col items-center justify-center">
                              <span className="text-[10px] text-neutral-500 mb-1">{item.team}修正</span>
                              <span className={`text-lg font-mono font-bold ${item.adj < 0 ? 'text-red-500' : 'text-neutral-400'}`}>
                                {item.adj > 0 ? '+' : ''}{item.adj} <span className="text-[10px]">球</span>
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* xG Chart & Steps */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <Card className="glass-card">
                    <CardHeader>
                      <CardTitle className="text-xs font-mono text-neutral-500 uppercase tracking-widest">预期进球数 (xG) 模拟</CardTitle>
                    </CardHeader>
                    <CardContent className="h-[250px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={[
                          { name: analysis.matchInfo.homeTeam, xG: analysis.simulation.expectedGoalsHome, color: '#00ff00' },
                          { name: analysis.matchInfo.awayTeam, xG: analysis.simulation.expectedGoalsAway, color: '#3b82f6' }
                        ]} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" stroke="#262626" horizontal={false} />
                          <XAxis type="number" stroke="#525252" fontSize={12} />
                          <YAxis dataKey="name" type="category" stroke="#525252" fontSize={12} width={100} />
                          <Tooltip 
                            contentStyle={{ backgroundColor: '#141414', border: '1px solid #262626' }}
                            itemStyle={{ color: '#fff' }}
                          />
                          <Bar dataKey="xG" radius={[0, 4, 4, 0]}>
                            <Cell fill="#00ff00" />
                            <Cell fill="#3b82f6" />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </CardContent>
                  </Card>
                </div>

                {/* Market Trends - Structured */}
                <Card className="glass-card border-blue-500/20">
                  <CardHeader>
                    <CardTitle className="text-xs font-mono text-blue-500 uppercase tracking-widest flex items-center gap-2">
                      <TrendingUp size={14} /> 必发、威廉希尔、立博市场走势深度监控
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-bold text-white border-l-2 border-blue-500 pl-2">必发交易量与核心欧赔</h4>
                          <Badge variant="outline" className="text-[10px] border-neutral-800 text-neutral-500">
                            数据参考时间: {analysis.marketData.dataRefreshedAt}
                          </Badge>
                        </div>
                        <div className="bg-neutral-900/50 p-4 rounded border border-neutral-800 space-y-3">
                          <div className="flex justify-between text-sm">
                            <span className="text-neutral-500">必发交易量 (Betfair):</span>
                            <span className="text-white font-mono">{analysis.marketData.betfairVolume}</span>
                          </div>
                          <Separator className="bg-neutral-800" />
                          <div className="grid grid-cols-3 gap-2">
                            <div className="text-center">
                              <p className="text-[10px] text-neutral-500 uppercase">威廉希尔 (WH)</p>
                              <p className="text-xs font-mono text-white">{analysis.marketData.europeanOdds.williamHill}</p>
                            </div>
                            <div className="text-center">
                              <p className="text-[10px] text-neutral-500 uppercase">立博 (Ladbrokes)</p>
                              <p className="text-xs font-mono text-white">{analysis.marketData.europeanOdds.ladbrokes}</p>
                            </div>
                            <div className="text-center">
                              <p className="text-[10px] text-neutral-500 uppercase">Bet365</p>
                              <p className="text-xs font-mono text-white">{analysis.marketData.europeanOdds.bet365}</p>
                            </div>
                          </div>
                          {analysis.marketData.verifiedSources && analysis.marketData.verifiedSources.length > 0 && (
                            <div className="pt-2 border-t border-neutral-800">
                              <p className="text-[9px] text-neutral-600 uppercase mb-1">数据核实来源:</p>
                              <div className="flex flex-wrap gap-1">
                                {analysis.marketData.verifiedSources.map((source, idx) => (
                                  <Badge key={idx} variant="secondary" className="text-[8px] bg-neutral-800 text-neutral-400 border-none h-4">
                                    {source}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-4">
                        <h4 className="text-sm font-bold text-white border-l-2 border-orange-500 pl-2">即时走势监控</h4>
                        <div className="overflow-hidden rounded border border-neutral-800">
                          <table className="w-full text-xs text-left">
                            <thead className="bg-neutral-900 text-neutral-500 uppercase font-mono">
                              <tr>
                                <th className="px-3 py-2">机构</th>
                                <th className="px-3 py-2">类型</th>
                                <th className="px-3 py-2">初盘</th>
                                <th className="px-3 py-2">即时</th>
                                <th className="px-3 py-2">走势</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-800 bg-neutral-900/20">
                              {analysis.marketData.marketTrends.map((trend, i) => (
                                <tr key={i} className="hover:bg-neutral-900/30 transition-colors">
                                  <td className="px-3 py-2 text-white font-medium">{trend.bookmaker}</td>
                                  <td className="px-3 py-2 text-neutral-400">{trend.type}</td>
                                  <td className="px-3 py-2 font-mono text-neutral-500">{trend.initial}</td>
                                  <td className="px-3 py-2 font-mono text-white">{trend.current}</td>
                                  <td className="px-3 py-2">
                                    <Badge className={`
                                      ${trend.trend === '上升' ? 'bg-red-900/30 text-red-500 border-red-500/50' : 
                                        trend.trend === '下降' ? 'bg-green-900/30 text-green-500 border-green-500/50' : 
                                        'bg-neutral-800 text-neutral-400 border-neutral-700'}
                                      text-[10px] px-1.5 py-0 border
                                    `}>
                                      {trend.trend === '上升' ? '↑' : trend.trend === '下降' ? '↓' : '→'} {trend.trend}
                                    </Badge>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <h4 className="text-sm font-bold text-white border-l-2 border-green-500 pl-2">赔率与盘口趋势图</h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {analysis.marketData.marketTrends.map((trend, i) => (
                          <div key={i} className="bg-neutral-900/50 p-4 rounded-lg border border-neutral-800 h-[200px] flex flex-col">
                            <div className="flex justify-between items-center mb-3">
                              <div className="flex flex-col">
                                <span className="text-[10px] font-bold text-white uppercase tracking-wider">{trend.bookmaker}</span>
                                <span className="text-[9px] text-neutral-500 font-mono">{trend.type}</span>
                              </div>
                              <Badge className={`text-[9px] px-1.5 py-0 border ${
                                trend.trend === '上升' ? 'bg-red-900/20 text-red-500 border-red-500/30' : 
                                trend.trend === '下降' ? 'bg-green-900/20 text-green-500 border-green-500/30' : 
                                'bg-neutral-800 text-neutral-400 border-neutral-700'
                              }`}>
                                {trend.trend === '上升' ? '↑' : trend.trend === '下降' ? '↓' : '→'} {trend.trend}
                              </Badge>
                            </div>
                            <div className="flex-1 min-h-0">
                              <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={trend.history}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                                  <XAxis dataKey="label" hide />
                                  <YAxis hide domain={['auto', 'auto']} />
                                  <Tooltip 
                                    contentStyle={{ backgroundColor: '#141414', border: '1px solid #262626', borderRadius: '4px', fontSize: '10px' }}
                                    itemStyle={{ color: '#fff' }}
                                    labelStyle={{ color: '#525252', marginBottom: '4px' }}
                                  />
                                  <Line 
                                    type="monotone" 
                                    dataKey="value" 
                                    stroke={trend.type === '欧指' ? '#3b82f6' : '#10b981'} 
                                    strokeWidth={2} 
                                    dot={{ r: 3, fill: trend.type === '欧指' ? '#3b82f6' : '#10b981', strokeWidth: 0 }}
                                    activeDot={{ r: 5, strokeWidth: 0 }}
                                    animationDuration={1500}
                                  />
                                </LineChart>
                              </ResponsiveContainer>
                            </div>
                            <div className="mt-2 flex justify-between text-[9px] font-mono text-neutral-500">
                              <span>初盘: {trend.initial}</span>
                              <span className="text-white">即时: {trend.current}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    
                    <div className="p-4 bg-neutral-900/30 rounded border border-neutral-800">
                      <h4 className="text-xs font-bold text-white uppercase mb-2">综合盘口总结:</h4>
                      <p className="text-sm text-neutral-400 leading-relaxed italic">
                        {analysis.marketData.oddsMovement}
                      </p>
                    </div>
                  </CardContent>
                </Card>

                {/* Detailed Info - Vertical Flow */}
                <div className="space-y-6">
                  <Card className="glass-card border-red-500/20">
                    <CardHeader>
                      <CardTitle className="text-lg text-white flex items-center gap-2">
                        <ShieldAlert className="text-red-500" size={20} /> 伤停深度报告与战术影响分析
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-6">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <InjuryList team={analysis.matchInfo.homeTeam} injuries={analysis.injuries.home} />
                        <InjuryList team={analysis.matchInfo.awayTeam} injuries={analysis.injuries.away} />
                      </div>
                      <div className="p-4 bg-red-500/5 rounded border border-red-500/20">
                        <h4 className="text-xs font-bold text-red-500 uppercase mb-2 flex items-center gap-2">
                          <Activity size={14} /> 核心球员缺阵对攻防及战术的具体影响:
                        </h4>
                        <p className="text-sm text-neutral-300 leading-relaxed">
                          {analysis.injuries.impactAnalysis}
                        </p>
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="glass-card">
                    <CardHeader><CardTitle className="text-lg text-white">战术阵型与环境</CardTitle></CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div className="space-y-4">
                        <h4 className="text-xs font-mono text-neutral-500 uppercase">首发阵型</h4>
                        <div className="flex justify-between items-center bg-neutral-900 p-2 rounded">
                          <span className="text-sm text-white">{analysis.matchInfo.homeTeam}</span>
                          <Badge variant="outline" className="text-white border-neutral-700">{analysis.tactics.homeFormation}</Badge>
                        </div>
                        <div className="flex justify-between items-center bg-neutral-900 p-2 rounded">
                          <span className="text-sm text-white">{analysis.matchInfo.awayTeam}</span>
                          <Badge variant="outline" className="text-white border-neutral-700">{analysis.tactics.awayFormation}</Badge>
                        </div>
                      </div>
                      <div className="space-y-4">
                        <h4 className="text-xs font-mono text-neutral-500 uppercase">环境因素</h4>
                        <div className="flex items-center gap-2 text-white">
                          <Thermometer size={16} className="text-orange-500" />
                          <span className="text-sm">{analysis.environment.weather}</span>
                        </div>
                        <p className="text-xs text-neutral-400">{analysis.environment.forecast}</p>
                        <p className="text-xs text-neutral-400 border-t border-neutral-800 pt-2">场地: {analysis.environment.pitchCondition}</p>
                      </div>
                      <div className="space-y-4">
                        <h4 className="text-xs font-mono text-neutral-500 uppercase">战术博弈</h4>
                        <p className="text-xs text-neutral-300 leading-relaxed">{analysis.tactics.tacticalBattle}</p>
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="glass-card">
                  <CardHeader><CardTitle className="text-lg text-white">综合推理总结</CardTitle></CardHeader>
                  <CardContent>
                    <p className="text-neutral-300 leading-relaxed text-sm">
                      {analysis.prediction.reasoning}
                    </p>
                    <div className="mt-6 flex justify-center">
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={scrollToSummary}
                        className="text-xs border-neutral-700 text-neutral-400 hover:bg-neutral-800 hover:text-white flex items-center gap-2 px-6"
                      >
                        <ChevronRight size={14} className="rotate-180" /> 返回首页
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    )}

      {showExportModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <Card className="w-full max-w-2xl bg-neutral-900 border-neutral-800 shadow-2xl my-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-neutral-800 pb-4">
              <CardTitle className="text-lg text-white flex items-center gap-2">
                {showExportModal.type === 'wechat' ? <Share2 size={20} className="text-blue-500" /> : 
                 showExportModal.type === 'xiaohongshu' ? <Target size={20} className="text-orange-500" /> : 
                 <FileText size={20} className="text-neutral-400" />}
                {showExportModal.type === 'wechat' ? '微信公众号导出预览 (Markdown)' : 
                 showExportModal.type === 'xiaohongshu' ? '小红书导出预览 (纯文本)' : 
                 '纯文本分析报告导出'}
              </CardTitle>
              <Button variant="ghost" size="icon" onClick={() => setShowExportModal(null)} className="text-neutral-500 hover:text-white">
                <Trash2 size={20} />
              </Button>
            </CardHeader>
            <CardContent className="pt-6 flex flex-col gap-6">
              <ScrollArea className="h-[50vh] min-h-[200px] w-full rounded-md border border-neutral-800 bg-neutral-950 p-4">
                <pre className="text-sm text-neutral-300 whitespace-pre-wrap font-sans leading-relaxed">
                  {showExportModal.content}
                </pre>
              </ScrollArea>
              <div className="flex gap-3">
                <Button 
                  className="flex-1 bg-green-600 hover:bg-green-500 text-white font-bold"
                  onClick={() => {
                    copyToClipboard(showExportModal.content);
                    setShowExportModal(null);
                  }}
                >
                  复制全部内容
                </Button>
                <Button 
                  variant="outline" 
                  className="flex-1 border-neutral-700 text-neutral-400 hover:bg-neutral-800"
                  onClick={() => setShowExportModal(null)}
                >
                  取消
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  </div>
);
}

function InjuryList({ team, injuries }: { team: string, injuries: any[] }) {
  return (
    <div className="space-y-3">
      <h4 className="text-xs font-bold text-white flex items-center justify-between border-b border-neutral-800 pb-2">
        {team} <Badge variant="outline" className="text-[10px] border-neutral-700 text-white">{injuries.length} 缺阵</Badge>
      </h4>
      <div className="space-y-3">
        {injuries.length === 0 ? (
          <p className="text-neutral-500 text-xs italic">无重大伤停报告。</p>
        ) : (
          injuries.map((injury, i) => (
            <div key={i} className="flex items-center justify-between group">
              <div className="flex items-center gap-3">
                <div className={`w-1 h-8 rounded-full ${
                  injury.impact === 'High' ? 'bg-red-500' : 
                  injury.impact === 'Medium' ? 'bg-orange-500' : 'bg-yellow-500'
                }`} />
                <div>
                  <p className="text-xs font-bold text-white flex items-center gap-2">
                    {injury.player}
                    <Badge className={`text-[8px] h-4 px-1 ${
                      injury.impact === 'High' ? 'bg-red-500/20 text-red-500 border-red-500/30' : 
                      injury.impact === 'Medium' ? 'bg-orange-500/20 text-orange-500 border-orange-500/30' : 
                      'bg-yellow-500/20 text-yellow-500 border-yellow-500/30'
                    } border`}>
                      {injury.impact === 'High' ? '核心' : injury.impact === 'Medium' ? '主力' : '轮换'}
                    </Badge>
                  </p>
                  <p className="text-[9px] text-neutral-500 uppercase">{injury.position} • {injury.status}</p>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

