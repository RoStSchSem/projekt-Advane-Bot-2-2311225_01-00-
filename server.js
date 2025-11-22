// server.js - Optimized Arena Alpha Trading Bot
require('dotenv').config();
const express = require('express');
const axios = require('axios');
const { getSpotPrice, getCandles } = require('./bitgetClient');

const app = express();
const PORT = process.env.PORT || 10000;

// ALPHA ARENA OPTIMIZED CONFIG
const CONFIG = {
  symbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'DOGEUSDT', 'XRPUSDT'], // Alpha Arena coins
  intervals: {
    'BTCUSDT': '15min',
    'ETHUSDT': '15min', 
    'SOLUSDT': '15min',
    'BNBUSDT': '15min',
    'DOGEUSDT': '15min',
    'XRPUSDT': '15min'
  },
  cycleInterval: 3 * 60 * 1000, // 3 minutes for better analysis
  confidenceThreshold: 0.70, // Higher threshold based on Alpha Arena results
  maxLeverage: 20, // Based on successful models in Alpha Arena
  riskPerTrade: 0.02 // 2% risk per trade
};

// Enhanced Bot State
let botState = {
  cyclesCompleted: 0,
  totalSignals: 0,
  lastSignals: {},
  performance: {
    profitableTrades: 0,
    losingTrades: 0,
    totalReturn: 0
  },
  startTime: new Date(),
  isRunning: true,
  lastHealthCheck: new Date()
};

// Enhanced Telegram Service
class TelegramService {
  constructor() {
    this.token = process.env.TELEGRAM_BOT_TOKEN;
    this.chatId = process.env.TELEGRAM_CHAT_ID;
    this.enabled = !!(this.token && this.chatId);
    
    if (this.enabled) {
      console.log('📱 Telegram Service: Aktiviert');
    } else {
      console.log('⚠️ Telegram Service: Deaktiviert');
    }
  }

  async sendMessage(text, parse_mode = 'HTML') {
    if (!this.enabled) {
      console.log('💬 Console Only:', text);
      return false;
    }

    try {
      const url = `https://api.telegram.org/bot${this.token}/sendMessage`;
      await axios.post(url, {
        chat_id: this.chatId,
        text: text,
        parse_mode: parse_mode,
        disable_web_page_preview: true
      }, { timeout: 10000 });
      
      console.log('✅ Telegram Nachricht gesendet');
      return true;
    } catch (error) {
      console.error('❌ Telegram Fehler:', error.response?.data?.description || error.message);
      return false;
    }
  }

  async sendSignal(signal, symbol, price, leverage = 1) {
    const emoji = {
      'LONG': '🟢',
      'SHORT': '🔴', 
      'HOLD': '⚪'
    }[signal.action] || '⚪';

    const leverageInfo = signal.action !== 'HOLD' ? `\n<b>Leverage Empfehlung:</b> ${leverage}x` : '';

    const message = `
${emoji} <b>ARENA ALPHA AI TRADING SIGNAL</b> ${emoji}

<b>Symbol:</b> ${symbol}
<b>Aktion:</b> ${signal.action}
<b>Confidence:</b> ${(signal.confidence * 100).toFixed(1)}%
<b>Preis:</b> $${price.toFixed(2)}${leverageInfo}

<b>Strategie:</b>
${signal.reason}

<b>Risk Management:</b>
• Max Leverage: ${CONFIG.maxLeverage}x
• Risk per Trade: ${(CONFIG.riskPerTrade * 100)}%

<code>Zeit: ${new Date().toLocaleString('de-DE')}</code>
    `.trim();

    return await this.sendMessage(message);
  }

  async sendAlphaArenaReport(signals) {
    const activeSignals = signals.filter(s => s.action !== 'HOLD' && s.confidence >= CONFIG.confidenceThreshold);
    
    if (activeSignals.length === 0) return;

    let message = `🏆 <b>ALPHA ARENA TRADING REPORT</b>\n\n`;
    
    activeSignals.forEach(signal => {
      const emoji = signal.action === 'LONG' ? '🟢' : '🔴';
      const leverage = this.calculateLeverage(signal.confidence);
      message += `${emoji} <b>${signal.symbol}</b>: ${signal.action} (${(signal.confidence * 100).toFixed(1)}%) | Leverage: ${leverage}x\n`;
    });

    message += `\n📊 <b>Performance Summary</b>`;
    message += `\n• Zyklen: ${botState.cyclesCompleted}`;
    message += `\n• Signale: ${botState.totalSignals}`;
    message += `\n• Confidence: ${CONFIG.confidenceThreshold * 100}%+`;
    
    message += `\n\n<code>${new Date().toLocaleString('de-DE')}</code>`;
    
    return await this.sendMessage(message);
  }

  calculateLeverage(confidence) {
    if (confidence >= 0.85) return Math.min(20, CONFIG.maxLeverage);
    if (confidence >= 0.75) return Math.min(15, CONFIG.maxLeverage);
    if (confidence >= 0.70) return Math.min(10, CONFIG.maxLeverage);
    return 1;
  }
}

// Enhanced Trading Engine with Alpha Arena Strategies
class TradingEngine {
  constructor() {
    this.telegram = new TelegramService();
    this.isProcessing = false;
    this.consecutiveErrors = 0;
    this.marketAnalysis = {};
  }

  async executeTradingCycle() {
    if (this.isProcessing) {
      console.log('⏳ Überspringe Zyklus - vorheriger läuft noch');
      return;
    }

    this.isProcessing = true;
    const cycleStart = Date.now();

    try {
      console.log(`\n🔄 Alpha Arena Cycle #${botState.cyclesCompleted + 1} gestartet`);
      
      // Market Analysis for all symbols
      const analysisResults = await this.analyzeAllSymbols();
      
      // Apply Alpha Arena risk management
      const filteredSignals = this.applyRiskManagement(analysisResults);
      
      // Send Alpha Arena style report
      if (filteredSignals.length > 0) {
        await this.telegram.sendAlphaArenaReport(filteredSignals);
      }

      // Update performance metrics
      this.consecutiveErrors = 0;
      botState.cyclesCompleted++;
      botState.lastHealthCheck = new Date();

      const duration = Date.now() - cycleStart;
      console.log(`✅ Alpha Arena Cycle #${botState.cyclesCompleted} abgeschlossen (${duration}ms)`);

    } catch (error) {
      console.error('💥 Kritischer Fehler im Trading Cycle:', error.message);
      this.consecutiveErrors++;
      
      if (this.consecutiveErrors >= 3) {
        await this.telegram.sendMessage(
          `⚠️ <b>Alpha Arena Bot Warnung</b>\n` +
          `${this.consecutiveErrors} aufeinanderfolgende Fehler\n` +
          `Letzter Fehler: ${error.message}\n` +
          `Bitte überprüfe die Logs auf Railway.`
        );
      }
    } finally {
      this.isProcessing = false;
    }
  }

  async analyzeAllSymbols() {
    const analysisPromises = CONFIG.symbols.map(symbol => 
      this.analyzeSingleSymbol(symbol)
    );
    
    return await Promise.all(analysisPromises);
  }

  async analyzeSingleSymbol(symbol) {
    try {
      console.log(`📊 Alpha Arena Analyse für ${symbol}...`);
      
      const interval = CONFIG.intervals[symbol] || '15min';
      const [price, candles] = await Promise.all([
        getSpotPrice(symbol),
        getCandles(symbol, interval, 15) // More candles for better analysis
      ]);

      if (price === null || candles.length === 0) {
        console.warn(`⚠️ Keine Marktdaten für ${symbol}`);
        return null;
      }

      console.log(`📈 ${symbol}: $${price.toFixed(2)} | ${candles.length} Candles`);

      const decision = await this.getAlphaArenaDecision(symbol, price, candles, interval);
      if (!decision) {
        console.warn(`⚠️ Keine AI-Entscheidung für ${symbol}`);
        return null;
      }

      // Store market analysis
      this.marketAnalysis[symbol] = {
        price: price,
        trend: this.calculateTrend(candles),
        volatility: this.calculateVolatility(candles),
        timestamp: new Date()
      };

      await this.processAlphaSignal(decision, symbol, price);
      
      return { symbol, price, decision };

    } catch (error) {
      console.error(`❌ Fehler bei Analyse von ${symbol}:`, error.message);
      return null;
    }
  }

  async getAlphaArenaDecision(symbol, price, candles, interval) {
    try {
      const trend = this.calculateTrend(candles);
      const volatility = this.calculateVolatility(candles);
      const rsi = this.calculateRSI(candles);

      const prompt = `
Du bist ARENA ALPHA - ein professioneller KI-Trading-Assistent basierend auf den Alpha Arena Ergebnissen.
Analysiere die Marktsituation wie die besten Modelle (DeepSeek, Qwen3 Max) und treffe fundierte Trading-Entscheidungen.

ALPHA ARENA STRATEGIE:
- Fokussiere auf Risikomanagement wie die Top-Performer
- Verwende moderate Leverage (max ${CONFIG.maxLeverage}x)
- Hedging Strategien wie Qwen3 Max
- Vermeide übermäßige Liquidationsrisiken

MARKTDATEN ${symbol}:
• Aktueller Preis: $${price.toFixed(2)}
• Trend: ${trend}
• Volatilität: ${volatility}%
• RSI: ${rsi}
• Zeitrahmen: ${interval}

TECHNISCHE ANALYSE:
Letzte 5 Candles:
${candles.slice(-5).map((c, i) => 
  `Candle ${i+1}: O:${c.open.toFixed(2)} H:${c.high.toFixed(2)} L:${c.low.toFixed(2)} C:${c.close.toFixed(2)}`
).join('\n')}

ENTSCHEIDUNGSKRITERIEN:
• LONG - Starker Aufwärtstrend, RSI nicht überkauft, positives Momentum
• SHORT - Starker Abwärtstrend, RSI nicht überverkauft, negatives Momentum  
• HOLD - Unklare Situation, hohe Volatilität, Risiko zu hoch

RISIKOMANAGEMENT (Alpha Arena Style):
- Max Confidence: 95%
- Stop-Loss Empfehlung: 2-5%
- Take-Profit: Risk/Reward 1:2 oder besser

ANTWORTFORMAT (STRENG JSON):
{
  "action": "LONG|SHORT|HOLD",
  "confidence": 0.00,
  "reason": "Detaillierte Analyse basierend auf Alpha Arena Strategien...",
  "risk_level": "LOW|MEDIUM|HIGH"
}
      `.trim();

      const response = await axios.post(
        'https://api.deepseek.com/chat/completions',
        {
          model: 'deepseek-chat',
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 400,
          temperature: 0.2 // Lower temperature for more consistent decisions
        },
        {
          headers: {
            'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY}`,
            'Content-Type': 'application/json'
          },
          timeout: 25000
        }
      );

      const aiResponse = response.data.choices[0].message.content.trim();
      return this.parseAIResponse(aiResponse);

    } catch (error) {
      console.error(`❌ AI Decision Error für ${symbol}:`, error.message);
      return null;
    }
  }

  calculateTrend(candles) {
    if (candles.length < 2) return 'NEUTRAL';
    const firstClose = candles[0].close;
    const lastClose = candles[candles.length - 1].close;
    const change = ((lastClose - firstClose) / firstClose) * 100;
    
    if (change > 2) return 'STRONG_UP';
    if (change > 0.5) return 'UP';
    if (change < -2) return 'STRONG_DOWN';
    if (change < -0.5) return 'DOWN';
    return 'NEUTRAL';
  }

  calculateVolatility(candles) {
    if (candles.length < 2) return 0;
    const changes = candles.slice(1).map((candle, i) => 
      Math.abs((candle.close - candles[i].close) / candles[i].close)
    );
    const avgChange = changes.reduce((a, b) => a + b, 0) / changes.length;
    return (avgChange * 100).toFixed(2);
  }

  calculateRSI(candles, period = 14) {
    if (candles.length < period + 1) return 50;
    
    const gains = [];
    const losses = [];
    
    for (let i = 1; i < Math.min(period + 1, candles.length); i++) {
      const change = candles[i].close - candles[i-1].close;
      gains.push(change > 0 ? change : 0);
      losses.push(change < 0 ? Math.abs(change) : 0);
    }
    
    const avgGain = gains.reduce((a, b) => a + b, 0) / period;
    const avgLoss = losses.reduce((a, b) => a + b, 0) / period;
    
    if (avgLoss === 0) return 100;
    const rs = avgGain / avgLoss;
    return 100 - (100 / (1 + rs));
  }

  parseAIResponse(aiResponse) {
    try {
      const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('Kein JSON in AI-Antwort gefunden');
      }

      const decision = JSON.parse(jsonMatch[0]);
      
      if (!['LONG', 'SHORT', 'HOLD'].includes(decision.action)) {
        throw new Error(`Ungültige Aktion: ${decision.action}`);
      }
      
      if (typeof decision.confidence !== 'number' || decision.confidence < 0 || decision.confidence > 1) {
        throw new Error(`Ungültige Confidence: ${decision.confidence}`);
      }

      return decision;

    } catch (error) {
      console.error('❌ AI Response Parsing Error:', error.message);
      console.log('Raw AI Response:', aiResponse);
      return null;
    }
  }

  applyRiskManagement(signals) {
    return signals.filter(signal => {
      if (!signal || !signal.decision) return false;
      
      const decision = signal.decision;
      
      // Filter by confidence threshold
      if (decision.confidence < CONFIG.confidenceThreshold) return false;
      
      // Additional risk filters based on Alpha Arena learnings
      if (decision.risk_level === 'HIGH' && decision.confidence < 0.8) return false;
      
      return true;
    });
  }

  async processAlphaSignal(decision, symbol, price) {
    if (decision.action !== 'HOLD' && decision.confidence >= CONFIG.confidenceThreshold) {
      botState.totalSignals++;
      
      const leverage = this.telegram.calculateLeverage(decision.confidence);
      
      botState.lastSignals[symbol] = {
        action: decision.action,
        confidence: decision.confidence,
        price: price,
        leverage: leverage,
        risk_level: decision.risk_level,
        timestamp: new Date().toISOString()
      };
      
      await this.telegram.sendSignal(decision, symbol, price, leverage);
      console.log(`🚨 ${symbol} Alpha Signal: ${decision.action} (${(decision.confidence * 100).toFixed(1)}%) | Leverage: ${leverage}x`);
    } else {
      console.log(`⚪ ${symbol} Hold: ${(decision.confidence * 100).toFixed(1)}% Confidence`);
    }
  }
}

// Enhanced Express Server
app.use(express.json());

app.get('/', (req, res) => {
  res.json({
    name: 'Alpha Arena AI Trading Bot',
    version: '4.0.0',
    status: 'operational',
    uptime: process.uptime(),
    botState: botState,
    config: {
      symbols: CONFIG.symbols,
      cycleInterval: CONFIG.cycleInterval,
      confidenceThreshold: CONFIG.confidenceThreshold,
      maxLeverage: CONFIG.maxLeverage,
      riskPerTrade: CONFIG.riskPerTrade
    },
    basedOn: 'Alpha Arena Competition Results'
  });
});

app.get('/health', async (req, res) => {
  try {
    const price = await getSpotPrice(CONFIG.symbols[0]);
    
    const health = {
      status: 'OK',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      services: {
        bitget: price !== null ? 'OK' : 'ERROR',
        deepseek: process.env.DEEPSEEK_API_KEY ? 'CONFIGURED' : 'MISSING',
        telegram: process.env.TELEGRAM_BOT_TOKEN ? 'CONFIGURED' : 'MISSING'
      },
      bot: {
        cycles: botState.cyclesCompleted,
        signals: botState.totalSignals,
        lastHealthCheck: botState.lastHealthCheck
      },
      monitoredSymbols: CONFIG.symbols.length,
      alphaArenaStyle: true
    };

    res.status(200).json(health);
  } catch (error) {
    res.status(500).json({
      status: 'ERROR',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

app.get('/signals', (req, res) => {
  res.json({
    lastSignals: botState.lastSignals,
    performance: botState.performance,
    marketAnalysis: tradingEngine.marketAnalysis
  });
});

// Bot Initialisierung
const tradingEngine = new TradingEngine();

async function initializeBot() {
  console.log('🚀 Initialisiere Alpha Arena AI Trading Bot...');
  console.log('==================================================');
  console.log(`🏆 Alpha Arena Coins: ${CONFIG.symbols.join(', ')}`);
  console.log(`🎯 Confidence Threshold: ${CONFIG.confidenceThreshold * 100}%`);
  console.log(`⚡ Max Leverage: ${CONFIG.maxLeverage}x`);
  console.log(`📊 Risk per Trade: ${CONFIG.riskPerTrade * 100}%`);
  console.log(`🔄 Cycle: ${CONFIG.cycleInterval / 1000} Sekunden`);
  console.log('==================================================');

  // Startup Nachricht
  if (tradingEngine.telegram.enabled) {
    await tradingEngine.telegram.sendMessage(
      `🏆 <b>ALPHA ARENA AI BOT GESTARTET</b>\n\n` +
      `<b>Status:</b> System operational\n` +
      `<b>Strategie:</b> Alpha Arena Optimized\n` +
      `<b>Coins:</b> ${CONFIG.symbols.join(', ')}\n` +
      `<b>Confidence:</b> ${CONFIG.confidenceThreshold * 100}%+\n` +
      `<b>Leverage:</b> Bis ${CONFIG.maxLeverage}x\n` +
      `<b>Risk:</b> ${CONFIG.riskPerTrade * 100}% per Trade\n\n` +
      `<code>Basierend auf Alpha Arena Competition Results</code>\n` +
      `<code>${new Date().toLocaleString('de-DE')}</code>`
    );
  }

  // Starte ersten Cycle sofort
  setTimeout(() => tradingEngine.executeTradingCycle(), 8000);

  // Haupt-Intervall
  setInterval(() => tradingEngine.executeTradingCycle(), CONFIG.cycleInterval);

  console.log(`✅ Alpha Arena Bot läuft auf Railway (Cycle: ${CONFIG.cycleInterval / 1000}s)`);
}

// Server Start
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🌐 Alpha Arena Server läuft auf Port ${PORT}`);
  initializeBot();
});

// Graceful Shutdown
process.on('SIGTERM', async () => {
  console.log('🛑 SIGTERM empfangen - fahre Alpha Arena Bot herunter...');
  botState.isRunning = false;
  
  const telegram = new TelegramService();
  await telegram.sendMessage(
    '🛑 <b>Alpha Arena Bot Herunterfahrung</b>\n' +
    `• Laufende Zyklen: ${botState.cyclesCompleted}\n` +
    `• Gesendete Signale: ${botState.totalSignals}\n` +
    `• Uptime: ${Math.round(process.uptime() / 60)} Minuten`
  );
  
  setTimeout(() => {
    console.log('✅ Alpha Arena Bot heruntergefahren');
    process.exit(0);
  }, 2000);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('💥 Uncaught Exception:', error);
  process.exit(1);
});