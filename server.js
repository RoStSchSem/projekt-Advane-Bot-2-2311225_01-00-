// server.js - Arena Alpha Trading Bot - Multi-Coin Version
require('dotenv').config();
const express = require('express');
const axios = require('axios');
const { getSpotPrice, getCandles } = require('./bitgetClient');

const app = express();
const PORT = process.env.PORT || 10000;

// ERWEITERTE Konfiguration für mehrere Coins
const CONFIG = {
  symbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'ADAUSDT'], // 👈 Mehrere Coins
  intervals: {
    'BTCUSDT': '15min',
    'ETHUSDT': '15min', 
    'SOLUSDT': '15min',
    'ADAUSDT': '15min'
  },
  cycleInterval: 2 * 60 * 1000, // 2 Minuten
  confidenceThreshold: 0.65
};

// Bot State für alle Coins
let botState = {
  cyclesCompleted: 0,
  totalSignals: 0,
  lastSignals: {}, // 👈 Speichert letzte Signale pro Coin
  startTime: new Date(),
  isRunning: true
};

// Telegram Service (unverändert)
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

  async sendSignal(signal, symbol, price) {
    const emoji = {
      'LONG': '🟢',
      'SHORT': '🔴', 
      'HOLD': '⚪'
    }[signal.action] || '⚪';

    const message = `
${emoji} <b>ARENA ALPHA TRADING SIGNAL</b> ${emoji}

<b>Symbol:</b> ${symbol}
<b>Aktion:</b> ${signal.action}
<b>Confidence:</b> ${(signal.confidence * 100).toFixed(1)}%
<b>Preis:</b> $${price.toFixed(2)}

<b>Begründung:</b>
${signal.reason}

<code>Zeit: ${new Date().toLocaleString('de-DE')}</code>
    `.trim();

    return await this.sendMessage(message);
  }

  async sendMultiSignalReport(signals) {
    const activeSignals = signals.filter(s => s.action !== 'HOLD' && s.confidence >= 0.6);
    
    if (activeSignals.length === 0) return;

    let message = `📊 <b>MARKTÜBERSICHT - ${activeSignals.length} Signale</b>\n\n`;
    
    activeSignals.forEach(signal => {
      const emoji = signal.action === 'LONG' ? '🟢' : '🔴';
      message += `${emoji} <b>${signal.symbol}</b>: ${signal.action} (${(signal.confidence * 100).toFixed(1)}%)\n`;
    });

    message += `\n<code>${new Date().toLocaleString('de-DE')}</code>`;
    
    return await this.sendMessage(message);
  }
}

// Trading Engine für mehrere Coins
class TradingEngine {
  constructor() {
    this.telegram = new TelegramService();
    this.isProcessing = false;
    this.consecutiveErrors = 0;
    this.currentSymbolIndex = 0; // 👈 Rotiert durch die Coins
  }

  async executeTradingCycle() {
    if (this.isProcessing) {
      console.log('⏳ Überspringe Zyklus - vorheriger läuft noch');
      return;
    }

    this.isProcessing = true;
    const cycleStart = Date.now();

    try {
      console.log(`\n🔄 Trading Cycle #${botState.cyclesCompleted + 1} gestartet`);
      
      // 👈 Analysiere alle Coins parallel
      const analysisResults = await this.analyzeAllSymbols();
      
      // Sende Zusammenfassung wenn es Signale gibt
      const activeSignals = analysisResults.filter(result => 
        result && result.decision && 
        result.decision.action !== 'HOLD' && 
        result.decision.confidence >= CONFIG.confidenceThreshold
      );

      if (activeSignals.length > 0) {
        await this.telegram.sendMultiSignalReport(activeSignals.map(s => ({
          symbol: s.symbol,
          action: s.decision.action,
          confidence: s.decision.confidence,
          price: s.price
        })));
      }

      // Status aktualisieren
      this.consecutiveErrors = 0;
      botState.cyclesCompleted++;

      const duration = Date.now() - cycleStart;
      console.log(`✅ Cycle #${botState.cyclesCompleted} abgeschlossen (${duration}ms)`);

    } catch (error) {
      console.error('💥 Kritischer Fehler im Trading Cycle:', error.message);
      this.consecutiveErrors++;
      
      if (this.consecutiveErrors >= 3) {
        await this.telegram.sendMessage(
          `⚠️ <b>Bot Warnung</b>\n${this.consecutiveErrors} aufeinanderfolgende Fehler\nLetzter Fehler: ${error.message}`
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
      console.log(`📊 Analysiere ${symbol}...`);
      
      const interval = CONFIG.intervals[symbol] || '15min';
      const [price, candles] = await Promise.all([
        getSpotPrice(symbol),
        getCandles(symbol, interval, 10)
      ]);

      if (price === null || candles.length === 0) {
        console.warn(`⚠️ Keine Marktdaten für ${symbol}`);
        return null;
      }

      console.log(`📈 ${symbol}: $${price.toFixed(2)} | ${candles.length} Candles`);

      const decision = await this.getAIDecision(symbol, price, candles, interval);
      if (!decision) {
        console.warn(`⚠️ Keine AI-Entscheidung für ${symbol}`);
        return null;
      }

      await this.processSignal(decision, symbol, price);
      
      return { symbol, price, decision };

    } catch (error) {
      console.error(`❌ Fehler bei Analyse von ${symbol}:`, error.message);
      return null;
    }
  }

  async getAIDecision(symbol, price, candles, interval) {
    try {
      const candleSummary = candles.slice(-3).map(c => 
        `C:${c.close.toFixed(2)}`
      ).join(', ');

      const prompt = `
Du bist Arena Alpha - ein professioneller Krypto-Trading-Assistent.
Analysiere die Marktsituation und treffe eine fundierte Trading-Entscheidung.

MARKTDATEN:
• Symbol: ${symbol}
• Aktueller Preis: $${price.toFixed(2)}
• Letzte Candles (${interval}): ${candleSummary}

ENTSCHEIDUNGSOPTIONEN:
• LONG - Bei starkem Aufwärtstrend, positiven Indikatoren und gutem Risk/Reward
• SHORT - Bei starkem Abwärtstrend, negativen Indikatoren und gutem Risk/Reward  
• HOLD - Bei unklarer Situation, geringem Confidence oder hohem Risiko

ANTWORTFORMAT (STRENG JSON):
{
  "action": "LONG|SHORT|HOLD",
  "confidence": 0.00,
  "reason": "Detaillierte Begründung basierend auf technischer Analyse..."
}
      `.trim();

      const response = await axios.post(
        'https://api.deepseek.com/chat/completions',
        {
          model: 'deepseek-chat',
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 300,
          temperature: 0.3
        },
        {
          headers: {
            'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY}`,
            'Content-Type': 'application/json'
          },
          timeout: 20000
        }
      );

      const aiResponse = response.data.choices[0].message.content.trim();
      return this.parseAIResponse(aiResponse);

    } catch (error) {
      console.error(`❌ AI Decision Error für ${symbol}:`, error.message);
      return null;
    }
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

  async processSignal(decision, symbol, price) {
    // Nur signifikante Signale senden
    if (decision.action !== 'HOLD' && decision.confidence >= CONFIG.confidenceThreshold) {
      botState.totalSignals++;
      botState.lastSignals[symbol] = {
        action: decision.action,
        confidence: decision.confidence,
        price: price,
        timestamp: new Date().toISOString()
      };
      
      await this.telegram.sendSignal(decision, symbol, price);
      console.log(`🚨 ${symbol} Signal: ${decision.action} (${(decision.confidence * 100).toFixed(1)}%)`);
    } else {
      console.log(`⚪ ${symbol} Hold: ${(decision.confidence * 100).toFixed(1)}% Confidence`);
    }
  }
}

// Express Server Routes
app.use(express.json());

app.get('/', (req, res) => {
  res.json({
    name: 'Arena Alpha Multi-Coin Trading Bot',
    version: '3.0.0',
    status: 'operational',
    uptime: process.uptime(),
    botState: botState,
    config: {
      symbols: CONFIG.symbols,
      cycleInterval: CONFIG.cycleInterval,
      confidenceThreshold: CONFIG.confidenceThreshold
    }
  });
});

app.get('/health', async (req, res) => {
  try {
    // Teste ersten Symbol für Health Check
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
      bot: botState,
      monitoredSymbols: CONFIG.symbols.length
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

app.get('/status', (req, res) => {
  res.json({
    bot: botState,
    config: {
      symbols: CONFIG.symbols,
      cycleInterval: CONFIG.cycleInterval,
      confidenceThreshold: CONFIG.confidenceThreshold
    },
    nextCycle: new Date(Date.now() + CONFIG.cycleInterval).toISOString()
  });
});

// Symbol-spezifische Endpoints
app.get('/symbol/:symbol', async (req, res) => {
  const symbol = req.params.symbol.toUpperCase();
  
  try {
    const price = await getSpotPrice(symbol);
    const candles = await getCandles(symbol, '15min', 5);
    
    res.json({
      symbol: symbol,
      price: price,
      candles: candles.length,
      lastSignal: botState.lastSignals[symbol] || 'No signal yet'
    });
  } catch (error) {
    res.status(500).json({
      error: error.message,
      symbol: symbol
    });
  }
});

// Bot Initialisierung
const tradingEngine = new TradingEngine();

async function initializeBot() {
  console.log('🚀 Initialisiere Arena Alpha Multi-Coin Trading Bot...');
  console.log('==================================================');
  console.log(`📊 Überwachte Coins: ${CONFIG.symbols.join(', ')}`);
  console.log(`⏱️  Intervall: 15min`);
  console.log(`🔄 Cycle: ${CONFIG.cycleInterval / 1000} Sekunden`);
  console.log(`🎯 Confidence Threshold: ${CONFIG.confidenceThreshold * 100}%`);
  console.log(`🔢 Anzahl Coins: ${CONFIG.symbols.length}`);
  console.log('==================================================');

  // Startup Nachricht
  if (tradingEngine.telegram.enabled) {
    await tradingEngine.telegram.sendMessage(
      `🤖 <b>ARENA ALPHA MULTI-COIN BOT GESTARTET</b>\n\n` +
      `<b>Status:</b> System operational\n` +
      `<b>Coins:</b> ${CONFIG.symbols.join(', ')}\n` +
      `<b>Anzahl:</b> ${CONFIG.symbols.length} Coins\n` +
      `<b>Cycle:</b> ${CONFIG.cycleInterval / 1000}s\n` +
      `<b>Confidence:</b> ${CONFIG.confidenceThreshold * 100}%\n\n` +
      `<code>${new Date().toLocaleString('de-DE')}</code>`
    );
  }

  // Starte ersten Cycle sofort
  setTimeout(() => tradingEngine.executeTradingCycle(), 5000);

  // Haupt-Intervall
  setInterval(() => tradingEngine.executeTradingCycle(), CONFIG.cycleInterval);

  console.log(`✅ Arena Alpha Multi-Coin Bot läuft (Cycle: ${CONFIG.cycleInterval / 1000}s)`);
}

// Server Start
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🌐 Server läuft auf Port ${PORT}`);
  initializeBot();
});

// Graceful Shutdown
process.on('SIGTERM', async () => {
  console.log('🛑 SIGTERM empfangen - fahre Bot herunter...');
  botState.isRunning = false;
  
  const telegram = new TelegramService();
  await telegram.sendMessage('🛑 <b>Multi-Coin Bot wird heruntergefahren</b>');
  
  setTimeout(() => {
    console.log('✅ Bot heruntergefahren');
    process.exit(0);
  }, 1000);
});

// Error Handling
process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('💥 Uncaught Exception:', error);
  process.exit(1);
});