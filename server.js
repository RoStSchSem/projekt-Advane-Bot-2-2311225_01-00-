// server.js - Arena Alpha Trading Bot - Production Ready
require('dotenv').config();
const express = require('express');
const axios = require('axios');
const { getSpotPrice, getCandles } = require('./bitgetClient');

const app = express();
const PORT = process.env.PORT || 10000;

// Konfiguration
const CONFIG = {
  symbol: 'BTCUSDT',
  interval: '15min',
  cycleInterval: 2 * 60 * 1000, // 2 Minuten
  confidenceThreshold: 0.65
};

// Bot State
let botState = {
  cyclesCompleted: 0,
  totalSignals: 0,
  lastSignal: null,
  startTime: new Date(),
  isRunning: true
};

// Telegram Service
class TelegramService {
  constructor() {
    this.token = process.env.TELEGRAM_BOT_TOKEN;
    this.chatId = process.env.TELEGRAM_CHAT_ID;
    this.enabled = !!(this.token && this.chatId);
    
    if (this.enabled) {
      console.log('📱 Telegram Service: Aktiviert');
    } else {
      console.log('⚠️ Telegram Service: Deaktiviert - Setze TELEGRAM_BOT_TOKEN und TELEGRAM_CHAT_ID');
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

  async sendSignal(signal, price) {
    const emoji = {
      'LONG': '🟢',
      'SHORT': '🔴', 
      'HOLD': '⚪'
    }[signal.action] || '⚪';

    const message = `
${emoji} <b>ARENA ALPHA TRADING SIGNAL</b> ${emoji}

<b>Symbol:</b> ${CONFIG.symbol}
<b>Aktion:</b> ${signal.action}
<b>Confidence:</b> ${(signal.confidence * 100).toFixed(1)}%
<b>Preis:</b> $${price.toFixed(2)}

<b>Begründung:</b>
${signal.reason}

<code>Zeit: ${new Date().toLocaleString('de-DE')}</code>
    `.trim();

    return await this.sendMessage(message);
  }
}

// Trading Engine
class TradingEngine {
  constructor() {
    this.telegram = new TelegramService();
    this.isProcessing = false;
    this.consecutiveErrors = 0;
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
      
      // 1. Marktdaten abrufen
      const marketData = await this.collectMarketData();
      if (!marketData) {
        this.consecutiveErrors++;
        return;
      }

      // 2. AI-Entscheidung einholen
      const decision = await this.getAIDecision(marketData);
      if (!decision) {
        this.consecutiveErrors++;
        return;
      }

      // 3. Signal verarbeiten
      await this.processSignal(decision, marketData.price);

      // 4. Status aktualisieren
      this.consecutiveErrors = 0;
      botState.cyclesCompleted++;

      const duration = Date.now() - cycleStart;
      console.log(`✅ Cycle #${botState.cyclesCompleted} abgeschlossen (${duration}ms)`);

    } catch (error) {
      console.error('💥 Kritischer Fehler im Trading Cycle:', error.message);
      this.consecutiveErrors++;
      
      // Bei zu vielen Fehlern warnen
      if (this.consecutiveErrors >= 3) {
        await this.telegram.sendMessage(
          `⚠️ <b>Bot Warnung</b>\n` +
          `${this.consecutiveErrors} aufeinanderfolgende Fehler\n` +
          `Letzter Fehler: ${error.message}`
        );
      }
    } finally {
      this.isProcessing = false;
    }
  }

  async collectMarketData() {
    try {
      const [price, candles] = await Promise.all([
        getSpotPrice(CONFIG.symbol),
        getCandles(CONFIG.symbol, CONFIG.interval, 10)
      ]);

      if (price === null || candles.length === 0) {
        console.warn('⚠️ Keine Marktdaten verfügbar');
        return null;
      }

      console.log(`📊 Marktdaten: $${price.toFixed(2)} | ${candles.length} Candles`);
      return { price, candles };
    } catch (error) {
      console.error('❌ Fehler beim Sammeln der Marktdaten:', error.message);
      return null;
    }
  }

  async getAIDecision(marketData) {
    const { price, candles } = marketData;
    
    try {
      const candleSummary = candles.slice(-3).map(c => 
        `C:${c.close.toFixed(2)}`
      ).join(', ');

      // Arena Alpha optimierte Prompt
      const prompt = `
Du bist Arena Alpha - ein professioneller Krypto-Trading-Assistent.
Analysiere die Marktsituation und treffe eine fundierte Trading-Entscheidung.

MARKTDATEN:
• Symbol: ${CONFIG.symbol}
• Aktueller Preis: $${price.toFixed(2)}
• Letzte Candles (${CONFIG.interval}): ${candleSummary}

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
      console.error('❌ AI Decision Error:', error.message);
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
      
      // Validierung
      if (!['LONG', 'SHORT', 'HOLD'].includes(decision.action)) {
        throw new Error(`Ungültige Aktion: ${decision.action}`);
      }
      
      if (typeof decision.confidence !== 'number' || decision.confidence < 0 || decision.confidence > 1) {
        throw new Error(`Ungültige Confidence: ${decision.confidence}`);
      }

      console.log(`🤖 AI Decision: ${decision.action} (${(decision.confidence * 100).toFixed(1)}% Confidence)`);
      return decision;

    } catch (error) {
      console.error('❌ AI Response Parsing Error:', error.message);
      console.log('Raw AI Response:', aiResponse);
      return null;
    }
  }

  async processSignal(decision, price) {
    // Nur signifikante Signale senden
    if (decision.action !== 'HOLD' && decision.confidence >= CONFIG.confidenceThreshold) {
      botState.totalSignals++;
      botState.lastSignal = {
        action: decision.action,
        confidence: decision.confidence,
        price: price,
        timestamp: new Date().toISOString()
      };
      
      await this.telegram.sendSignal(decision, price);
      console.log(`🚨 Trading Signal gesendet: ${decision.action} (${(decision.confidence * 100).toFixed(1)}%)`);
    } else {
      console.log(`⚪ Hold Decision: ${(decision.confidence * 100).toFixed(1)}% Confidence`);
    }
  }
}

// Express Server Routes
app.use(express.json());

app.get('/', (req, res) => {
  res.json({
    name: 'Arena Alpha Trading Bot',
    version: '2.0.0',
    status: 'operational',
    uptime: process.uptime(),
    botState: botState,
    config: CONFIG
  });
});

app.get('/health', async (req, res) => {
  try {
    const price = await getSpotPrice(CONFIG.symbol);
    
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
      bot: botState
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
    config: CONFIG,
    nextCycle: new Date(Date.now() + CONFIG.cycleInterval).toISOString()
  });
});

// Bot Initialisierung
const tradingEngine = new TradingEngine();

async function initializeBot() {
  console.log('🚀 Initialisiere Arena Alpha Trading Bot...');
  console.log('==================================================');
  console.log(`📊 Symbol: ${CONFIG.symbol}`);
  console.log(`⏱️  Intervall: ${CONFIG.interval}`);
  console.log(`🔄 Cycle: ${CONFIG.cycleInterval / 1000} Sekunden`);
  console.log(`🎯 Confidence Threshold: ${CONFIG.confidenceThreshold * 100}%`);
  console.log('==================================================');

  // Startup Nachricht
  if (tradingEngine.telegram.enabled) {
    await tradingEngine.telegram.sendMessage(
      `🤖 <b>ARENA ALPHA BOT GESTARTET</b>\n\n` +
      `<b>Status:</b> System operational\n` +
      `<b>Symbol:</b> ${CONFIG.symbol}\n` +
      `<b>Intervall:</b> ${CONFIG.interval}\n` +
      `<b>Cycle:</b> ${CONFIG.cycleInterval / 1000}s\n` +
      `<b>Confidence:</b> ${CONFIG.confidenceThreshold * 100}%\n\n` +
      `<code>${new Date().toLocaleString('de-DE')}</code>`
    );
  }

  // Starte ersten Cycle sofort
  setTimeout(() => tradingEngine.executeTradingCycle(), 5000);

  // Haupt-Intervall
  setInterval(() => tradingEngine.executeTradingCycle(), CONFIG.cycleInterval);

  console.log(`✅ Arena Alpha Bot läuft (Cycle: ${CONFIG.cycleInterval / 1000}s)`);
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
  await telegram.sendMessage('🛑 <b>Bot wird heruntergefahren</b>');
  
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