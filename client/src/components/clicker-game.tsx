import { useState, useEffect, useRef, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { 
  MousePointer, 
  RotateCcw, 
  Trophy, 
  Zap,
  Star,
  ShoppingBag,
  Gift,
  Target,
  Crown,
  Sparkles,
  Timer,
  Flame,
  Rocket,
  Coins
} from "lucide-react";

interface GameStats {
  score: number;
  totalClicks: number;
  startTime: number;
  bestScore: number;
  multiplier: number;
  currency: number; // In-game currency for upgrades
  prestigeLevel: number;
  achievements: string[];
  upgrades: {
    clickPower: number;
    autoCursor: number;
    criticalChance: number;
    clickMagnet: number;
  };
}

interface PowerUp {
  id: string;
  name: string;
  description: string;
  icon: any;
  duration: number;
  cost: number;
  effect: () => void;
  cleanup?: () => void;
}

interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: any;
  requirement: (stats: GameStats) => boolean;
  reward: number;
  unlocked?: boolean;
}

interface ActivePowerUp {
  id: string;
  name: string;
  endTime: number;
  icon: any;
}

const STORAGE_KEY = "clicker-game-stats";
const LEADERBOARD_KEY = "clicker-game-leaderboard";

// Define achievements
const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-click',
    name: 'First Steps',
    description: 'Make your first click',
    icon: MousePointer,
    requirement: (stats) => stats.totalClicks >= 1,
    reward: 10
  },
  {
    id: 'century',
    name: 'Century Club',
    description: 'Reach 100 clicks',
    icon: Target,
    requirement: (stats) => stats.totalClicks >= 100,
    reward: 50
  },
  {
    id: 'speed-demon',
    name: 'Speed Demon',
    description: 'Achieve 10 clicks per second',
    icon: Zap,
    requirement: (stats) => stats.totalClicks >= 10, // Will be checked with CPS later
    reward: 100
  },
  {
    id: 'thousandaire',
    name: 'Thousandaire',
    description: 'Reach 1,000 points',
    icon: Coins,
    requirement: (stats) => stats.score >= 1000,
    reward: 200
  },
  {
    id: 'marathon',
    name: 'Marathon Clicker',
    description: 'Play for 10 minutes straight',
    icon: Timer,
    requirement: (stats) => (Date.now() - stats.startTime) >= 600000,
    reward: 150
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

export function ClickerGame() {
  const [gameStats, setGameStats] = useState<GameStats>(() => {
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
          prestigeLevel: parsed.prestigeLevel || 0,
          achievements: parsed.achievements || [],
          upgrades: {
            clickPower: parsed.upgrades?.clickPower || 1,
            autoCursor: parsed.upgrades?.autoCursor || 0,
            criticalChance: parsed.upgrades?.criticalChance || 0,
            clickMagnet: parsed.upgrades?.clickMagnet || 0,
            ...parsed.upgrades
          }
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
      prestigeLevel: 0,
      achievements: [],
      upgrades: {
        clickPower: 1,
        autoCursor: 0,
        criticalChance: 0,
        clickMagnet: 0
      }
    };
  });

  const [clicksPerSecond, setClicksPerSecond] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [showFloatingScore, setShowFloatingScore] = useState(false);
  const clickTimestamps = useRef<number[]>([]);
  const animationTimeoutRef = useRef<NodeJS.Timeout>();
  const floatingScoreTimeoutRef = useRef<NodeJS.Timeout>();

  // Calculate clicks per second
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      const oneSecondAgo = now - 1000;
      clickTimestamps.current = clickTimestamps.current.filter(timestamp => timestamp > oneSecondAgo);
      setClicksPerSecond(clickTimestamps.current.length);
    }, 100);

    return () => clearInterval(interval);
  }, []);

  // Save to localStorage whenever gameStats change
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(gameStats));
  }, [gameStats]);

  const handleClick = () => {
    const now = Date.now();
    clickTimestamps.current.push(now);
    
    setGameStats(prev => {
      const newScore = prev.score + 1;
      const newBestScore = Math.max(prev.bestScore, newScore);
      
      return {
        ...prev,
        score: newScore,
        totalClicks: prev.totalClicks + 1,
        bestScore: newBestScore
      };
    });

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
    }, 600);
  };

  const handleReset = () => {
    const newStats: GameStats = {
      score: 0,
      totalClicks: 0,
      startTime: Date.now(),
      bestScore: gameStats.bestScore, // Keep best score
      multiplier: 1,
      currency: gameStats.currency, // Keep currency
      prestigeLevel: gameStats.prestigeLevel, // Keep prestige
      achievements: gameStats.achievements, // Keep achievements
      upgrades: gameStats.upgrades // Keep upgrades
    };
    setGameStats(newStats);
    clickTimestamps.current = [];
    setClicksPerSecond(0);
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

  return (
    <div className="space-y-6" data-testid="clicker-game">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Clicker Game</h2>
          <p className="text-muted-foreground">Click the button to increase your score!</p>
        </div>
        <Button 
          variant="outline" 
          onClick={handleReset}
          data-testid="button-reset-game"
        >
          <RotateCcw className="h-4 w-4 mr-2" />
          Reset Game
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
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
            <CardTitle className="text-sm font-medium">Clicks per Second</CardTitle>
            <Zap className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="clicks-per-second">{clicksPerSecond}</div>
            <p className="text-xs text-muted-foreground">
              Session: {formatTime(sessionTime)}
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

      {/* Click Button */}
      <Card className="flex items-center justify-center p-8">
        <div className="relative">
          <Button
            onClick={handleClick}
            size="lg"
            className={`w-32 h-32 rounded-full text-lg font-bold transition-all duration-200 ${
              isAnimating 
                ? 'scale-110 shadow-2xl bg-primary/90' 
                : 'scale-100 hover:scale-105'
            }`}
            data-testid="click-button"
          >
            <MousePointer className="h-8 w-8 mr-2" />
            CLICK!
          </Button>
          
          {/* Floating score animation */}
          {showFloatingScore && (
            <div 
              className="absolute -top-4 left-1/2 transform -translate-x-1/2 pointer-events-none"
              style={{
                animation: 'floatUp 0.6s ease-out forwards'
              }}
            >
              <Badge variant="secondary" className="text-sm font-bold">
                +1
              </Badge>
            </div>
          )}
        </div>
      </Card>

      {/* Game Info */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <MousePointer className="h-5 w-5" />
            <span>Game Information</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4 text-sm">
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
          </div>
          
          <Separator />
          
          <div className="text-xs text-muted-foreground">
            <p><strong>Tip:</strong> Try to achieve the highest clicks per second! Your progress is automatically saved.</p>
          </div>
        </CardContent>
      </Card>

      <style>{`
        @keyframes floatUp {
          0% {
            opacity: 1;
            transform: translateX(-50%) translateY(0px);
          }
          100% {
            opacity: 0;
            transform: translateX(-50%) translateY(-40px);
          }
        }
      `}</style>
    </div>
  );
}