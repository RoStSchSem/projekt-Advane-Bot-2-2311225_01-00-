// server.js - Mit verbesserter Telegram-Konfiguration
require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cron = require('node-cron');
const { getSpotPrice, getCandles, getMarketStatus } = require('./bitgetClient');

const app = express();
const PORT = process.env.PORT || 10000;

// Konfiguration
const CONFIG = {
  symbol: 'BTCUSDT',
  interval: '15min',
  cycleInterval: 2 * 60 * 1000, // 2 Minuten
  confidenceThreshold: 0.65,
  maxConsecutiveErrors: 5
};

// Bot Status
let botState = {
  isRunning: true,
  cyclesCompleted: 0,
  consecutiveErrors: 0,
  lastSignal: null,
  startTime: new Date(),
  totalSignals: 0
};

// ==================== VERBESSERTER TELEGRAM SERVICE ====================
class TelegramService {
  constructor() {
    this.token = process.env.TELEGRAM_BOT_TOKEN;
    this.chatId = process.env.TELEGRAM_CHAT_ID;
    this.enabled = !!(this.token && this.chatId);
    
    if (this.enabled) {
      console.log('📱 Telegram Service: Konfiguriert');
      this.testConnection();
    } else {
      console.log('⚠️ Telegram Service: Nicht konfiguriert');
      console.log('   Setze TELEGRAM_BOT_TOKEN und TELEGRAM_CHAT_ID Environment Variables');
    }
  }

  async testConnection() {
    if (!this.enabled) return false;
    
    try {
      const url = `https://api.telegram.org/bot${this.token}/getMe`;
      const response = await axios.get(url, { timeout: 10000 });
      console.log('✅ Telegram Bot Verbindung: OK');
      console.log(`   Bot Name: ${response.data.result.username}`);
      return true;
    } catch (error) {
      console.error('❌ Telegram Bot Verbindung: FEHLER');
      console.error(`   Stelle sicher dass TELEGRAM_BOT_TOKEN korrekt ist`);
      this.enabled = false;
      return false;
    }
  }

  async sendMessage(text, parse_mode = 'HTML') {
    if (!this.enabled) {
      console.log('📱 Telegram nicht verfügbar:', text.substring(0, 50) + '...');
      return false;
    }

    try {
      const url = `https://api.telegram.org/bot${this.token}/sendMessage`;
      await axios.post(url, {
        chat_id: this.chatId,
        text: text,
        parse_mode: parse_mode,
        disable_web_page_preview: true
      }, { 
        timeout: 10000,
        headers: {
          'Content-Type': 'application/json'
        }
      });
      
      console.log('✅ Telegram Nachricht gesendet');
      return true;
    } catch (error) {
      console.error('❌ Telegram Fehler:', error.response?.data?.description || error.message);
      
      // Deaktiviere Telegram bei dauerhaften Fehlern
      if (error.response?.status === 401) {
        console.error('❌ Ungültiger Telegram Token - deaktiviere Telegram');
        this.enabled = false;
      } else if (error.response?.status === 400) {
        console.error('❌ Ungültige Chat ID - deaktiviere Telegram');
        this.enabled = false;
      }
      return false;
    }
  }

  async sendSignal(signal) {
    const emoji = {
      'LONG': '🟢',
      'SHORT': '🔴', 
      'HOLD': '⚪'
    }[signal.action] || '⚪';

    const message = `
${emoji} <b>ARENA ALPHA SIGNAL</b> ${emoji}

<b>Symbol:</b> ${signal.symbol}
<b>Aktion:</b> ${signal.action}
<b>Confidence:</b> ${(signal.confidence * 100).toFixed(1)}%
<b>Preis:</b> $${signal.price.toFixed(2)}

<b>Begründung:</b>
${signal.reason}

<code>Zeit: ${new Date().toLocaleString('de-DE')}</code>
    `.trim();

    return await this.sendMessage(message);
  }
}

// ==================== TRADING ENGINE ====================
class TradingEngine {
  constructor() {
    this.telegram = new TelegramService();
    this.isProcessing = false;
  }

  async executeTradingCycle() {
    if (this.isProcessing) {
      console.log('⏳ Überspringe Zyklus - vorheriger läuft noch');
      return;
    }

    this.isProcessing = true;
    const cycleStart = Date.now();

    try {
      console.log(`\n🔄 Arena Alpha Cycle #${botState.cyclesCompleted + 1}`);
      
      // 1. Marktdaten sammeln
      const marketData = await this.collectMarketData();
      if (!marketData) {
        console.warn('⚠️ Keine Marktdaten - überspringe Zyklus');
        botState.consecutiveErrors++;
        return;
      }

      // 2. AI-Entscheidung einholen
      const decision = await this.getAIDecision(marketData);
      if (!decision) {
        console.warn('⚠️ Keine AI-Entscheidung - überspringe Zyklus');
        botState.consecutiveErrors++;
        return;
      }

      // 3. Signal verarbeiten
      await this.processSignal(decision, marketData);

      // 4. Erfolg tracken
      botState.consecutiveErrors = 0;
      botState.cyclesCompleted++;

      const duration = Date.now() - cycleStart;
      console.log(`✅ Cycle #${botState.cyclesCompleted} abgeschlossen (${duration}ms)`);

    } catch (error) {
      console.error('💥 Kritischer Fehler im Trading-Zyklus:', error.message);
      botState.consecutiveErrors++;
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

      return {
        symbol: CONFIG.symbol,
        price: price,
        candles: candles,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      console.error('❌ Market Data Error:', error.message);
      return null;
    }
  }

  async getAIDecision(marketData) {
    try {
      const { symbol, price, candles } = marketData;
      
      const candleSummary = candles.slice(-3).map(c => 
        `C:${c.close.toFixed(2)}`
      ).join(', ');

      const prompt = `
Du bist ein professioneller Krypto-Trader.
Symbol: ${symbol}
Aktueller Preis: ${price.toFixed(2)} USDT
Letzte Candles (15min): ${candleSummary}
Entscheide: LONG, SHORT oder HOLD.
Antworte NUR im folgenden JSON-Format:
{"action":"...","confidence":0.0,"reason":"..."}
Kein Text davor oder danach.
      `.trim();

      const response = await axios.post(
        'https://api.deepseek.com/chat/completions',
        {
          model: 'deepseek-chat',
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 200
        },
        {
          headers: {
            'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY}`,
            'Content-Type': 'application/json'
          },
          timeout: 15000
        }
      );

      const aiResponse = response.data.choices[0].message.content.trim();
      return this.parseAIResponse(aiResponse, marketData);

    } catch (error) {
      console.error('❌ AI Decision Error:', error.message);
      return null;
    }
  }

  parseAIResponse(aiResponse, marketData) {
    try {
      const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('Kein JSON in AI-Antwort');

      const decision = JSON.parse(jsonMatch[0]);
      
      // Validation
      if (!['LONG', 'SHORT', 'HOLD'].includes(decision.action)) {
        throw new Error('Ungültige Aktion');
      }
      if (typeof decision.confidence !== 'number' || decision.confidence < 0 || decision.confidence > 1) {
        throw new Error('Ungültige Confidence');
      }

      return {
        ...decision,
        symbol: marketData.symbol,
        price: marketData.price,
        timestamp: new Date().toISOString()
      };

    } catch (error) {
      console.error('❌ AI Response Parsing Error:', error.message);
      console.log('Raw AI Response:', aiResponse);
      return null;
    }
  }

  async processSignal(decision, marketData) {
    // Nur signifikante Signale senden
    if (decision.action !== 'HOLD' && decision.confidence >= CONFIG.confidenceThreshold) {
      botState.totalSignals++;
      botState.lastSignal = decision;
      
      await this.telegram.sendSignal(decision);
      console.log(`🚨 Signal gesendet: ${decision.action} (${(decision.confidence * 100).toFixed(1)}%)`);
    } else {
      console.log(`⚪ Hold decision: ${(decision.confidence * 100).toFixed(1)}% confidence`);
    }
  }
}

// ==================== EXPRESS SERVER ====================
app.use(express.json());

app.get('/', (req, res) => {
  res.json({
    name: 'Arena Alpha Trading Bot',
    version: '2.0.0',
    status: 'operational',
    uptime: process.uptime(),
    cycles: botState.cyclesCompleted,
    signals: botState.totalSignals
  });
});

app.get('/health', async (req, res) => {
  const health = {
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    bot: botState
  };

  try {
    const price = await getSpotPrice(CONFIG.symbol);
    health.services = {
      bitget: price !== null ? 'OK' : 'ERROR',
      deepseek: process.env.DEEPSEEK_API_KEY ? 'CONFIGURED' : 'MISSING',
      telegram: process.env.TELEGRAM_BOT_TOKEN ? 'CONFIGURED' : 'MISSING'
    };
  } catch (error) {
    health.services = { error: error.message };
  }

  res.status(200).json(health);
});

// ==================== BOT INITIALISIERUNG ====================
const tradingEngine = new TradingEngine();

async function initializeBot() {
  console.log('🚀 Initialisiere Arena Alpha Trading Bot...');
  console.log('📊 Konfiguration:');
  console.log(`   Symbol: ${CONFIG.symbol}`);
  console.log(`   Intervall: ${CONFIG.interval}`);
  console.log(`   Cycle: ${CONFIG.cycleInterval / 1000}s`);
  console.log(`   Confidence: ${CONFIG.confidenceThreshold * 100}%`);
  
  // Startup Nachricht nur wenn Telegram verfügbar
  if (tradingEngine.telegram.enabled) {
    await tradingEngine.telegram.sendMessage(
      `🤖 <b>ARENA ALPHA BOT GESTARTET</b>\n\n` +
      `<b>Status:</b> System initialisiert\n` +
      `<b>Symbol:</b> ${CONFIG.symbol}\n` +
      `<b>Intervall:</b> ${CONFIG.interval}\n` +
      `<b>Confidence:</b> ${CONFIG.confidenceThreshold * 100}%\n\n` +
      `<code>${new Date().toLocaleString('de-DE')}</code>`
    );
  }

  // Sofortiger erster Cycle
  setTimeout(() => tradingEngine.executeTradingCycle(), 3000);

  // Haupt-Intervall
  setInterval(() => tradingEngine.executeTradingCycle(), CONFIG.cycleInterval);

  console.log(`✅ Arena Alpha Bot läuft (Cycle: ${CONFIG.cycleInterval / 1000}s)`);
}

// ==================== SERVER START ====================
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🌐 Server läuft auf Port ${PORT}`);
  initializeBot();
});

// Graceful Shutdown
process.on('SIGTERM', async () => {
  console.log('🛑 SIGTERM empfangen - fahre Bot herunter...');
  const telegram = new TelegramService();
  if (telegram.enabled) {
    await telegram.sendMessage('🛑 <b>Bot wird heruntergefahren</b>');
  }
  process.exit(0);
});