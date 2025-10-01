import { useState, useEffect, useRef, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import { 
  MousePointer, 
  RotateCcw, 
  Trophy, 
  Zap,
  Star,
  ShoppingBag,
  Coins,
  Crown,
  Target,
  Flame,
  Sparkles
} from "lucide-react";

interface EnhancedGameStats {
  score: number;
  totalClicks: number;
  startTime: number;
  bestScore: number;
  multiplier: number;
  currency: number;
  upgrades: {
    clickPower: number;
    autoClicker: number;
    luckyChance: number;
    multiplier: number;
  };
  achievements: string[];
}

interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: any;
  requirement: (stats: EnhancedGameStats) => boolean;
  reward: number;
}

const STORAGE_KEY = "enhanced-clicker-stats";

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-click',
    name: 'First Click',
    description: 'Click for the first time',
    icon: MousePointer,
    requirement: (stats) => stats.totalClicks >= 1,
    reward: 10
  },
  {
    id: 'hundred-club',
    name: 'Hundred Club',
    description: 'Reach 100 total clicks',
    icon: Target,
    requirement: (stats) => stats.totalClicks >= 100,
    reward: 50
  },
  {
    id: 'thousandaire',
    name: 'Thousandaire',
    description: 'Reach 1,000 points',
    icon: Coins,
    requirement: (stats) => stats.score >= 1000,
    reward: 100
  },
  {
    id: 'speed-demon',
    name: 'Speed Demon',
    description: 'Achieve 10+ clicks per second',
    icon: Zap,
    requirement: (stats) => stats.totalClicks >= 10, // Will be checked with actual CPS
    reward: 200
  },
  {
    id: 'millionaire',
    name: 'Millionaire',
    description: 'Reach 1,000,000 points',
    icon: Crown,
    requirement: (stats) => stats.score >= 1000000,
    reward: 1000
  }
];

export function EnhancedClickerGame() {
  const [gameStats, setGameStats] = useState<EnhancedGameStats>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          score: parsed.score || 0,
          totalClicks: parsed.totalClicks || 0,
          startTime: parsed.startTime || Date.now(),
          bestScore: parsed.bestScore || 0,
          multiplier: parsed.multiplier || 1,
          currency: parsed.currency || 0,
          upgrades: {
            clickPower: parsed.upgrades?.clickPower || 1,
            autoClicker: parsed.upgrades?.autoClicker || 0,
            luckyChance: parsed.upgrades?.luckyChance || 0,
            multiplier: parsed.upgrades?.multiplier || 0,
            ...parsed.upgrades
          },
          achievements: parsed.achievements || []
        };
      } catch {
        // Fall through to default
      }
    }
    return {
      score: 0,
      totalClicks: 0,
      startTime: Date.now(),
      bestScore: 0,
      multiplier: 1,
      currency: 0,
      upgrades: {
        clickPower: 1,
        autoClicker: 0,
        luckyChance: 0,
        multiplier: 0
      },
      achievements: []
    };
  });

  const [clicksPerSecond, setClicksPerSecond] = useState(0);
  const [maxCPS, setMaxCPS] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [showFloatingScore, setShowFloatingScore] = useState(false);
  const [floatingScoreText, setFloatingScoreText] = useState('+1');
  const [newAchievements, setNewAchievements] = useState<string[]>([]);
  const [showUpgrades, setShowUpgrades] = useState(false);
  
  const clickTimestamps = useRef<number[]>([]);
  const lastClickTime = useRef<number>(0);
  const animationTimeoutRef = useRef<ReturnType<typeof setTimeout>>();
  const floatingScoreTimeoutRef = useRef<ReturnType<typeof setTimeout>>();
  const achievementTimeoutRef = useRef<ReturnType<typeof setTimeout>>();

  // Calculate clicks per second and track max
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      const oneSecondAgo = now - 1000;
      clickTimestamps.current = clickTimestamps.current.filter(timestamp => timestamp > oneSecondAgo);
      const currentCPS = clickTimestamps.current.length;
      setClicksPerSecond(currentCPS);
      setMaxCPS(prev => Math.max(prev, currentCPS));
    }, 100);

    return () => clearInterval(interval);
  }, []);

  // Auto-clicker functionality
  useEffect(() => {
    if (gameStats.upgrades.autoClicker > 0) {
      const interval = setInterval(() => {
        setGameStats(prev => {
          const autoValue = prev.upgrades.autoClicker * prev.multiplier;
          const newScore = prev.score + autoValue;
          
          // Award coins based on score thresholds crossed (same logic as manual clicks)
          const coinsBefore = Math.floor(prev.score / 5);
          const coinsAfter = Math.floor(newScore / 5);
          const newCoins = coinsAfter - coinsBefore;
          
          return {
            ...prev,
            score: newScore,
            bestScore: Math.max(prev.bestScore, newScore),
            currency: prev.currency + newCoins
          };
        });
      }, 1000);
      
      return () => clearInterval(interval);
    }
  }, [gameStats.upgrades.autoClicker, gameStats.multiplier]);

  // Save to localStorage with debouncing to avoid jank
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(gameStats));
    }, 300);
    
    return () => clearTimeout(timeoutId);
  }, [gameStats]);

  // Check for new achievements
  useEffect(() => {
    const newlyUnlocked = ACHIEVEMENTS.filter(achievement => 
      !gameStats.achievements.includes(achievement.id) && 
      (achievement.id === 'speed-demon' ? maxCPS >= 10 : achievement.requirement(gameStats))
    );
    
    if (newlyUnlocked.length > 0) {
      setGameStats(prev => ({
        ...prev,
        achievements: [...prev.achievements, ...newlyUnlocked.map(a => a.id)],
        currency: prev.currency + newlyUnlocked.reduce((sum, a) => sum + a.reward, 0)
      }));
      
      setNewAchievements(newlyUnlocked.map(a => a.id));
      
      // Clear existing achievement timeout and set new one
      if (achievementTimeoutRef.current) {
        clearTimeout(achievementTimeoutRef.current);
      }
      achievementTimeoutRef.current = setTimeout(() => setNewAchievements([]), 3000);
    }
  }, [gameStats.score, gameStats.totalClicks, maxCPS]);

  // Cleanup all timeouts on unmount
  useEffect(() => {
    return () => {
      if (animationTimeoutRef.current) {
        clearTimeout(animationTimeoutRef.current);
      }
      if (floatingScoreTimeoutRef.current) {
        clearTimeout(floatingScoreTimeoutRef.current);
      }
      if (achievementTimeoutRef.current) {
        clearTimeout(achievementTimeoutRef.current);
      }
    };
  }, []);

  const handleClick = useCallback(() => {
    const now = Date.now();
    clickTimestamps.current.push(now);
    
    // Detect rapid clicking (if clicking faster than 10 CPS / 100ms between clicks)
    const timeSinceLastClick = now - lastClickTime.current;
    const isRapidClick = timeSinceLastClick < 100;
    lastClickTime.current = now;
    
    // Calculate click value with upgrades
    const baseValue = gameStats.upgrades.clickPower;
    const isLucky = Math.random() < (gameStats.upgrades.luckyChance * 0.01);
    const luckyMultiplier = isLucky ? 3 : 1;
    const clickValue = Math.floor(baseValue * gameStats.multiplier * luckyMultiplier);
    
    setGameStats(prev => {
      const newScore = prev.score + clickValue;
      const newBestScore = Math.max(prev.bestScore, newScore);
      
      // Fix currency accrual - award coins based on score thresholds crossed
      const coinsBefore = Math.floor(prev.score / 5);
      const coinsAfter = Math.floor(newScore / 5);
      const newCoins = coinsAfter - coinsBefore;
      
      return {
        ...prev,
        score: newScore,
        totalClicks: prev.totalClicks + 1,
        bestScore: newBestScore,
        currency: prev.currency + newCoins
      };
    });

    // Skip animations during rapid clicking for better performance
    if (!isRapidClick) {
      // Set floating score text
      setFloatingScoreText(isLucky ? `LUCKY! +${clickValue}` : `+${clickValue}`);
      
      // Trigger animations
      setIsAnimating(true);
      setShowFloatingScore(true);

      // Clear existing timeouts
      if (animationTimeoutRef.current) {
        clearTimeout(animationTimeoutRef.current);
      }
      if (floatingScoreTimeoutRef.current) {
        clearTimeout(floatingScoreTimeoutRef.current);
      }

      // Reset animations
      animationTimeoutRef.current = setTimeout(() => {
        setIsAnimating(false);
      }, 200);

      floatingScoreTimeoutRef.current = setTimeout(() => {
        setShowFloatingScore(false);
      }, 800);
    }
  }, [gameStats.upgrades, gameStats.multiplier]);

  const handleReset = () => {
    // Recalculate multiplier from upgrades instead of resetting to 1
    const recalculatedMultiplier = 1 + (gameStats.upgrades.multiplier * 0.5);
    
    const newStats: EnhancedGameStats = {
      score: 0,
      totalClicks: 0,
      startTime: Date.now(),
      bestScore: gameStats.bestScore, // Keep best score
      multiplier: recalculatedMultiplier, // Preserve multiplier from upgrades
      currency: gameStats.currency, // Keep currency
      upgrades: gameStats.upgrades, // Keep upgrades
      achievements: gameStats.achievements // Keep achievements
    };
    setGameStats(newStats);
    clickTimestamps.current = [];
    setClicksPerSecond(0);
  };

  const buyUpgrade = (upgradeType: keyof EnhancedGameStats['upgrades']) => {
    const costs = {
      clickPower: gameStats.upgrades.clickPower * 100,
      autoClicker: (gameStats.upgrades.autoClicker + 1) * 200,
      luckyChance: (gameStats.upgrades.luckyChance + 1) * 300,
      multiplier: (gameStats.upgrades.multiplier + 1) * 500
    };
    
    const cost = costs[upgradeType];
    
    if (gameStats.currency >= cost) {
      setGameStats(prev => ({
        ...prev,
        currency: prev.currency - cost,
        multiplier: upgradeType === 'multiplier' ? prev.multiplier + 0.5 : prev.multiplier,
        upgrades: {
          ...prev.upgrades,
          [upgradeType]: prev.upgrades[upgradeType] + 1
        }
      }));
    }
  };

  const formatTime = (ms: number) => {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    
    if (hours > 0) {
      return `${hours}h ${minutes % 60}m`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds % 60}s`;
    } else {
      return `${seconds}s`;
    }
  };

  const sessionTime = Date.now() - gameStats.startTime;
  const achievementProgress = (gameStats.achievements.length / ACHIEVEMENTS.length) * 100;

  return (
    <div className="space-y-6" data-testid="enhanced-clicker-game">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-foreground flex items-center space-x-2">
            <Sparkles className="h-6 w-6 text-yellow-500" />
            <span>Enhanced Clicker Game</span>
          </h2>
          <p className="text-muted-foreground">Click, upgrade, achieve!</p>
          <div className="flex items-center space-x-4 mt-2">
            <div className="flex items-center space-x-1">
              <Coins className="h-4 w-4 text-yellow-500" />
              <span className="text-sm font-medium">{gameStats.currency.toLocaleString()} coins</span>
            </div>
            <div className="flex items-center space-x-1">
              <Zap className="h-4 w-4 text-blue-500" />
              <span className="text-sm font-medium">{gameStats.multiplier}x multiplier</span>
            </div>
            <div className="flex items-center space-x-1">
              <Trophy className="h-4 w-4 text-purple-500" />
              <span className="text-sm font-medium">{gameStats.achievements.length}/{ACHIEVEMENTS.length} achievements</span>
            </div>
          </div>
        </div>
        <div className="flex space-x-2">
          <Button 
            variant="outline" 
            onClick={() => setShowUpgrades(!showUpgrades)}
            data-testid="button-toggle-upgrades"
          >
            <ShoppingBag className="h-4 w-4 mr-2" />
            {showUpgrades ? 'Hide' : 'Show'} Upgrades
          </Button>
          <Button 
            variant="outline" 
            onClick={handleReset}
            data-testid="button-reset-session"
          >
            <RotateCcw className="h-4 w-4 mr-2" />
            Reset Session
          </Button>
        </div>
      </div>
      
      {/* New Achievement Notifications */}
      {newAchievements.length > 0 && (
        <Card className="border-green-200 bg-green-50/50 dark:bg-green-900/20 dark:border-green-800">
          <CardContent className="pt-4">
            <div className="flex items-center space-x-2">
              <Trophy className="h-5 w-5 text-green-600" />
              <span className="font-medium text-green-800 dark:text-green-200">Achievement Unlocked!</span>
              <div className="flex space-x-2">
                {newAchievements.map(achievementId => {
                  const achievement = ACHIEVEMENTS.find(a => a.id === achievementId);
                  return achievement ? (
                    <Badge key={achievement.id} variant="secondary" className="bg-green-100 text-green-800">
                      {achievement.name} (+{achievement.reward} coins)
                    </Badge>
                  ) : null;
                })}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {/* Stats Cards */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Current Score</CardTitle>
            <Star className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="current-score">{gameStats.score.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">
              {gameStats.totalClicks.toLocaleString()} total clicks
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Click Power</CardTitle>
            <MousePointer className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="click-power">
              {Math.floor(gameStats.upgrades.clickPower * gameStats.multiplier)}
            </div>
            <p className="text-xs text-muted-foreground">
              per click
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Speed Stats</CardTitle>
            <Zap className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="clicks-per-second">{clicksPerSecond}</div>
            <p className="text-xs text-muted-foreground">
              CPS (max: {maxCPS})
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Best Score</CardTitle>
            <Trophy className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="best-score">{gameStats.bestScore.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">
              Personal record
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Upgrades Section */}
      {showUpgrades && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <ShoppingBag className="h-5 w-5" />
              <span>Upgrades</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Click Power Upgrade */}
              <Card>
                <CardContent className="pt-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">Click Power</span>
                      <Badge variant="outline">Level {gameStats.upgrades.clickPower}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Increase points per click
                    </p>
                    <div className="flex justify-between items-center">
                      <span className="text-sm">{(gameStats.upgrades.clickPower * 100).toLocaleString()} coins</span>
                      <Button
                        onClick={() => buyUpgrade('clickPower')}
                        disabled={gameStats.currency < gameStats.upgrades.clickPower * 100}
                        size="sm"
                      >
                        Upgrade
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
              
              {/* Auto Clicker */}
              <Card>
                <CardContent className="pt-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">Auto Clicker</span>
                      <Badge variant="outline">Level {gameStats.upgrades.autoClicker}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {gameStats.upgrades.autoClicker > 0 ? 
                        `Generates ${gameStats.upgrades.autoClicker * gameStats.multiplier} points/sec` :
                        'Auto-generate points over time'
                      }
                    </p>
                    <div className="flex justify-between items-center">
                      <span className="text-sm">{((gameStats.upgrades.autoClicker + 1) * 200).toLocaleString()} coins</span>
                      <Button
                        onClick={() => buyUpgrade('autoClicker')}
                        disabled={gameStats.currency < (gameStats.upgrades.autoClicker + 1) * 200}
                        size="sm"
                      >
                        Upgrade
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
              
              {/* Lucky Chance */}
              <Card>
                <CardContent className="pt-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">Lucky Clicks</span>
                      <Badge variant="outline">{gameStats.upgrades.luckyChance}%</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Chance for 3x click value
                    </p>
                    <div className="flex justify-between items-center">
                      <span className="text-sm">{((gameStats.upgrades.luckyChance + 1) * 300).toLocaleString()} coins</span>
                      <Button
                        onClick={() => buyUpgrade('luckyChance')}
                        disabled={gameStats.currency < (gameStats.upgrades.luckyChance + 1) * 300 || gameStats.upgrades.luckyChance >= 25}
                        size="sm"
                      >
                        {gameStats.upgrades.luckyChance >= 25 ? 'Maxed' : 'Upgrade'}
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Click Button */}
      <Card className="flex items-center justify-center p-8 relative overflow-hidden">
        <div className="relative">
          <Button
            onClick={handleClick}
            size="lg"
            className={`w-40 h-40 rounded-full text-xl font-bold transition-all duration-200 relative ${
              isAnimating 
                ? 'scale-110 shadow-2xl bg-gradient-to-br from-primary via-primary/90 to-primary/80' 
                : 'scale-100 hover:scale-105 bg-gradient-to-br from-primary/90 to-primary'
            }`}
            data-testid="enhanced-click-button"
          >
            <div className="flex flex-col items-center">
              <MousePointer className="h-10 w-10 mb-1" />
              <span>CLICK!</span>
              <span className="text-xs font-normal opacity-80">
                +{Math.floor(gameStats.upgrades.clickPower * gameStats.multiplier)}
              </span>
            </div>
          </Button>
          
          {/* Floating score animation */}
          {showFloatingScore && (
            <div 
              className="absolute -top-6 left-1/2 transform -translate-x-1/2 pointer-events-none z-10"
              style={{
                animation: 'floatUp 0.8s ease-out forwards'
              }}
            >
              <Badge 
                variant="secondary" 
                className={`text-sm font-bold ${
                  floatingScoreText.includes('LUCKY') 
                    ? 'bg-yellow-100 text-yellow-800 border-yellow-300' 
                    : 'bg-green-100 text-green-800 border-green-300'
                }`}
              >
                {floatingScoreText}
              </Badge>
            </div>
          )}
        </div>
        
        {/* Background pulse effect */}
        {isAnimating && (
          <div className="absolute inset-0 rounded-lg bg-primary/10 animate-pulse" />
        )}
      </Card>

      {/* Achievements Progress */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Trophy className="h-5 w-5" />
              <span>Achievements ({gameStats.achievements.length}/{ACHIEVEMENTS.length})</span>
            </div>
            <Badge variant="outline">{Math.round(achievementProgress)}% Complete</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Progress value={achievementProgress} className="h-2" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {ACHIEVEMENTS.map(achievement => {
              const Icon = achievement.icon;
              const isUnlocked = gameStats.achievements.includes(achievement.id);
              
              return (
                <div 
                  key={achievement.id} 
                  className={`flex items-center space-x-3 p-3 rounded-lg border ${
                    isUnlocked 
                      ? 'border-green-200 bg-green-50/50 dark:bg-green-900/20' 
                      : 'border-gray-200 bg-gray-50/50 dark:bg-gray-800/20 opacity-60'
                  }`}
                >
                  <div className={`p-2 rounded-md ${
                    isUnlocked 
                      ? 'bg-green-100 text-green-600 dark:bg-green-900/50 dark:text-green-400' 
                      : 'bg-gray-100 text-gray-400 dark:bg-gray-700 dark:text-gray-500'
                  }`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-medium truncate">{achievement.name}</h4>
                      {isUnlocked && <Badge variant="secondary" className="ml-2 bg-green-100 text-green-800">✓</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">{achievement.description}</p>
                    <p className="text-xs text-muted-foreground">Reward: +{achievement.reward} coins</p>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Game Info */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Flame className="h-5 w-5" />
            <span>Session Statistics</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <span className="text-muted-foreground">Session Time:</span>
              <span className="ml-2 font-medium">{formatTime(sessionTime)}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Average CPS:</span>
              <span className="ml-2 font-medium">
                {sessionTime > 1000 ? (gameStats.totalClicks / (sessionTime / 1000)).toFixed(1) : '0.0'}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Total Earned:</span>
              <span className="ml-2 font-medium">{gameStats.currency.toLocaleString()} coins</span>
            </div>
            <div>
              <span className="text-muted-foreground">Auto Income:</span>
              <span className="ml-2 font-medium">
                {(gameStats.upgrades.autoClicker * gameStats.multiplier).toLocaleString()}/sec
              </span>
            </div>
          </div>
          
          <Separator />
          
          <div className="text-xs text-muted-foreground">
            <p><strong>Tips:</strong> Earn coins to buy upgrades! Lucky clicks give 3x points. Auto clickers work even when you're away!</p>
          </div>
        </CardContent>
      </Card>

      <style>{`
        @keyframes floatUp {
          0% {
            opacity: 1;
            transform: translateX(-50%) translateY(0px) scale(1);
          }
          50% {
            transform: translateX(-50%) translateY(-20px) scale(1.1);
          }
          100% {
            opacity: 0;
            transform: translateX(-50%) translateY(-50px) scale(0.8);
          }
        }
      `}</style>
    </div>
  );
}